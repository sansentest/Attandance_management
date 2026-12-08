// ─────────────────────────────────────────────
// Firebase Authentication & account linking
//
// How accounts work:
//   • Each person signs in with Firebase Authentication. The app turns a
//     username into a hidden Auth email through /login_names/{username}.
//   • /auth_links/{uid} maps the Auth account to the profile in /users/{userId}.
//   • users/{userId}.authUid names the one Auth account that is currently valid.
//     Setting a new password creates a fresh Auth account and repoints authUid,
//     which revokes the old one (a browser can't change someone else's
//     Firebase password without a server).
//   • Firestore security rules (firestore.rules) use these documents to decide
//     who may read and write what. Passwords are never stored in Firestore.
// ─────────────────────────────────────────────

import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword
} from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { app, db, invalidateFirebaseCache } from './firebase';
import { verifyPassword } from '../utils/password';

const COL_USERS = 'users';
const COL_AUTH_LINKS = 'auth_links';
const COL_LOGIN_NAMES = 'login_names';

export const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
export const MIN_PASSWORD_LENGTH = 6;

// Fields a non-admin may change on their own profile (mirrors firestore.rules).
const SELF_EDITABLE_FIELDS = ['id', 'name', 'username', 'phone', 'email', 'avatar', 'lastLogin', 'lastModified'];
// Fields the UI may never write directly.
const PROTECTED_FIELDS = ['password', 'authUid', 'authEmail', 'updatedAt'];

export function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

function codedError(reason) {
  const err = new Error(reason);
  err.reason = reason;
  return err;
}

export function stripSecrets(user) {
  if (!user || typeof user !== 'object') return user;
  const { password: _password, ...rest } = user;
  return rest;
}

// ── Auth instances ───────────────────────────

let primaryAuth = null;

export function getPrimaryAuth() {
  if (!app) return null;
  if (!primaryAuth) primaryAuth = getAuth(app);
  return primaryAuth;
}

// A second, in-memory Auth instance used to create accounts for other people
// without signing the current admin out.
const PROVISIONER_APP_NAME = 'account-provisioner';
let provisionerAuth = null;

function getProvisionerAuth() {
  if (provisionerAuth) return provisionerAuth;
  const secondary = getApps().find((a) => a.name === PROVISIONER_APP_NAME)
    || initializeApp(app.options, PROVISIONER_APP_NAME);
  try {
    provisionerAuth = initializeAuth(secondary, { persistence: inMemoryPersistence });
  } catch {
    provisionerAuth = getAuth(secondary);
  }
  return provisionerAuth;
}

/** Resolves once Firebase has restored any saved sign-in; returns the user or null. */
export async function waitForAuthUser() {
  const auth = getPrimaryAuth();
  if (!auth) return null;
  await auth.authStateReady();
  return auth.currentUser;
}

export function hasSignedInUser() {
  return Boolean(getPrimaryAuth()?.currentUser);
}

export async function signOutAuth() {
  const auth = getPrimaryAuth();
  if (auth?.currentUser) await signOut(auth);
}

// ── Error handling ───────────────────────────

export function getFailureReason(err) {
  if (err?.reason) return err.reason;
  switch (err?.code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'invalid-credential';
    case 'auth/too-many-requests':
      return 'too-many-requests';
    case 'auth/network-request-failed':
    case 'unavailable':
      return 'network';
    case 'auth/user-disabled':
      return 'inactive';
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
    case 'auth/configuration-not-found':
      return 'auth-disabled';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'weak-password';
    case 'auth/requires-recent-login':
      return 'requires-recent-login';
    case 'permission-denied':
      return 'forbidden';
    default:
      return 'unknown';
  }
}

const FAILURE_MESSAGES = {
  'invalid-credential': 'ឈ្មោះអ្នកប្រើប្រាស់ ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ។',
  'too-many-requests': 'មានការព្យាយាមចូលច្រើនដងពេក។ សូមរង់ចាំបន្តិច រួចព្យាយាមម្តងទៀត។',
  network: 'មិនអាចភ្ជាប់ទៅ Server បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត រួចព្យាយាមម្តងទៀត។',
  unavailable: 'មិនអាចភ្ជាប់ទៅ Server បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត រួចព្យាយាមម្តងទៀត។',
  inactive: 'គណនីនេះត្រូវបានផ្អាកដំណើរការ (Inactive)។ សូមទាក់ទងអ្នកគ្រប់គ្រង។',
  revoked: 'គណនីនេះមិនមានសិទ្ធិចូលប្រើទៀតទេ (ត្រូវបានលុប ផ្អាក ឬប្តូរពាក្យសម្ងាត់)។ សូមទាក់ទងអ្នកគ្រប់គ្រង។',
  deleted: 'គណនីនេះត្រូវបានលុបចេញពីប្រព័ន្ធ។ សូមទាក់ទងអ្នកគ្រប់គ្រង។',
  unlinked: 'គណនីនេះមិនទាន់ភ្ជាប់ជាមួយប្រព័ន្ធទេ។ សូមទាក់ទងអ្នកគ្រប់គ្រង។',
  'not-activated': 'គណនីនេះមិនទាន់បានធ្វើបច្ចុប្បន្នភាពសុវត្ថិភាពទេ។ សូមស្នើឱ្យអ្នកគ្រប់គ្រងកំណត់ពាក្យសម្ងាត់ថ្មីឱ្យអ្នក។',
  'auth-disabled': 'Firebase Authentication (Email/Password) មិនទាន់បានបើកទេ។ សូមអ្នកគ្រប់គ្រងបើកវានៅក្នុង Firebase Console។',
  'weak-password': `ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ${MIN_PASSWORD_LENGTH} តួអក្សរ។`,
  'username-taken': 'ឈ្មោះគណនីនេះមានអ្នកប្រើរួចហើយ! សូមប្តូរឈ្មោះថ្មី។',
  'invalid-username': 'ឈ្មោះគណនី (Username) ត្រូវមាន ៣-៣០ តួ ហើយប្រើតែអក្សរអង់គ្លេស (a-z) លេខ (0-9) និង _ ប៉ុណ្ណោះ។',
  'password-required': 'សូមកំណត់ពាក្យសម្ងាត់សម្រាប់គណនីថ្មី។',
  'requires-recent-login': 'សូមចាកចេញ ហើយចូលប្រព័ន្ធម្តងទៀត មុនពេលប្តូរពាក្យសម្ងាត់។',
  'wrong-current-password': 'ពាក្យសម្ងាត់បច្ចុប្បន្នមិនត្រឹមត្រូវទេ។',
  'not-signed-in': 'សូមចូលប្រព័ន្ធម្តងទៀត។',
  forbidden: 'អ្នកមិនមានសិទ្ធិធ្វើសកម្មភាពនេះទេ។',
  'rules-outdated': 'Firestore rules មិនទាន់បានធ្វើបច្ចុប្បន្នភាពសម្រាប់ការ login ថ្មីទេ។ សូមអ្នកគ្រប់គ្រង Publish rules ក្នុង Firebase Console (មើល SECURITY_MIGRATION.md ជំហានទី ២)។',
  'last-admin': 'មិនអាចលុប ផ្អាក ឬដក Admin សកម្មចុងក្រោយបានទេ។ សូមបង្កើត Admin ម្នាក់ទៀតជាមុនសិន។',
  'self-delete': 'មិនអាចលុបគណនីដែលអ្នកកំពុងប្រើបានទេ។',
  'not-configured': 'Firebase មិនទាន់បានកំណត់រចនាសម្ព័ន្ធទេ។'
};

export function describeAuthFailure(reasonOrError) {
  const reason = typeof reasonOrError === 'string' ? reasonOrError : getFailureReason(reasonOrError);
  return FAILURE_MESSAGES[reason] || 'មានបញ្ហាក្នុងការផ្ទៀងផ្ទាត់គណនី។ សូមព្យាយាមម្តងទៀត។';
}

// ── Lookups ──────────────────────────────────

function randomSuffix(length = 10) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function buildAuthEmail(userId) {
  const slug = String(userId || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'user';
  const domain = app?.options?.authDomain || 'school-attendance.firebaseapp.com';
  return `${slug}.${randomSuffix()}@${domain}`;
}

async function getLoginEntry(key) {
  if (!db || !USERNAME_PATTERN.test(key)) return null;
  const snap = await getDoc(doc(db, COL_LOGIN_NAMES, key));
  return snap.exists() ? snap.data() : null;
}

/** Loads the profile linked to a Firebase Auth uid and checks it is still valid. */
export async function loadLinkedUser(uid) {
  if (!db || !uid) return { ok: false, reason: 'unlinked' };
  try {
    const linkSnap = await getDoc(doc(db, COL_AUTH_LINKS, uid));
    const userId = linkSnap.exists() ? linkSnap.data()?.userId : '';
    if (!userId) return { ok: false, reason: 'unlinked' };

    const userSnap = await getDoc(doc(db, COL_USERS, userId));
    if (!userSnap.exists()) return { ok: false, reason: 'deleted' };

    const user = { ...userSnap.data(), id: userSnap.id };
    if (user.authUid !== uid) return { ok: false, reason: 'revoked' };
    if (user.status === 'inactive') return { ok: false, reason: 'inactive' };
    return { ok: true, user: stripSecrets(user) };
  } catch (err) {
    // The rules deny reads once an account is revoked or deactivated.
    if (err?.code === 'permission-denied') return { ok: false, reason: 'revoked' };
    return { ok: false, reason: 'network', error: err };
  }
}

/** The profile of whoever is signed in on this device, re-checked against Firestore. */
export async function getSignedInUser() {
  const fbUser = await waitForAuthUser();
  if (!fbUser) return { ok: false, reason: 'not-signed-in' };
  return loadLinkedUser(fbUser.uid);
}

// ── Credentials ──────────────────────────────

/**
 * Creates a Firebase Auth account for a profile and makes it the only valid one.
 * With usePrimaryAuth the new account is also signed in on this device
 * (first-login migration); otherwise a separate in-memory Auth instance is used
 * so the current user stays signed in.
 */
async function provisionCredential({
  userId,
  usernameKey,
  password,
  previousAuthUid = '',
  staleLoginKeys = [],
  usePrimaryAuth = false,
  profileUpdate = {}
}) {
  if (!USERNAME_PATTERN.test(usernameKey)) throw codedError('invalid-username');
  if (!password || password.length < MIN_PASSWORD_LENGTH) throw codedError('weak-password');

  const targetAuth = usePrimaryAuth ? getPrimaryAuth() : getProvisionerAuth();
  const email = buildAuthEmail(userId);
  const cred = await createUserWithEmailAndPassword(targetAuth, email, password);
  const uid = cred.user.uid;

  try {
    // Profile changes go in the same batch, so they only land if the new
    // credential does (a half-saved username with the old password locks people out).
    const batch = writeBatch(db);
    batch.set(doc(db, COL_USERS, userId), {
      ...profileUpdate,
      authUid: uid,
      authEmail: email,
      password: deleteField(),
      updatedAt: serverTimestamp()
    }, { merge: true });
    batch.set(doc(db, COL_AUTH_LINKS, uid), { userId, createdAt: serverTimestamp() });
    batch.set(doc(db, COL_LOGIN_NAMES, usernameKey), { userId, email, updatedAt: serverTimestamp() });
    staleLoginKeys
      .filter((key) => key && key !== usernameKey)
      .forEach((key) => batch.delete(doc(db, COL_LOGIN_NAMES, key)));
    if (previousAuthUid && previousAuthUid !== uid) {
      batch.delete(doc(db, COL_AUTH_LINKS, previousAuthUid));
    }
    await batch.commit();
  } catch (err) {
    // Don't leave an orphan Auth account behind.
    await deleteUser(cred.user).catch(() => {});
    throw err;
  } finally {
    if (!usePrimaryAuth) await signOut(targetAuth).catch(() => {});
  }

  invalidateFirebaseCache('users');
  return { uid, email };
}

// ── Login ────────────────────────────────────

async function finishLogin(uid) {
  const linked = await loadLinkedUser(uid);
  if (!linked.ok) {
    await signOutAuth().catch(() => {});
  }
  return linked;
}

/**
 * First sign-in of an account created before Firebase Auth: check the old
 * stored password once, then move the account to Firebase Auth and delete the
 * old password from Firestore. Only possible while the Firestore rules still
 * allow reading /users without signing in; after the rules are locked, the
 * admin sets a new password for any account that was never migrated.
 */
async function migrateLegacyAccount(usernameKey, password) {
  let legacy = null;
  try {
    const snap = await getDocs(collection(db, COL_USERS));
    snap.forEach((d) => {
      const data = d.data();
      if (!legacy && normalizeUsername(data?.username) === usernameKey) {
        legacy = { ...data, id: d.id };
      }
    });
  } catch (err) {
    if (err?.code === 'permission-denied') return { ok: false, reason: 'not-activated' };
    return { ok: false, reason: 'network', error: err };
  }

  if (!legacy?.password) return { ok: false, reason: 'invalid-credential' };
  if (!(await verifyPassword(password, legacy.password))) return { ok: false, reason: 'invalid-credential' };
  if (legacy.status === 'inactive') return { ok: false, reason: 'inactive' };

  try {
    const { uid } = await provisionCredential({
      userId: legacy.id,
      usernameKey,
      password,
      previousAuthUid: legacy.authUid || '',
      usePrimaryAuth: true
    });
    return finishLogin(uid);
  } catch (err) {
    await signOutAuth().catch(() => {});
    return { ok: false, reason: getFailureReason(err), error: err };
  }
}

/** Signs in with a username and password. Returns { ok, user } or { ok: false, reason }. */
export async function loginWithUsername(username, password) {
  if (!getPrimaryAuth() || !db) return { ok: false, reason: 'not-configured' };
  const key = normalizeUsername(username);
  if (!USERNAME_PATTERN.test(key) || !password) return { ok: false, reason: 'invalid-credential' };

  let entry = null;
  try {
    entry = await getLoginEntry(key);
  } catch (err) {
    // /login_names is readable under the new rules, so a denial means the old rules are still published.
    if (err?.code === 'permission-denied') return { ok: false, reason: 'rules-outdated', error: err };
    return { ok: false, reason: getFailureReason(err), error: err };
  }

  if (!entry?.email) {
    return migrateLegacyAccount(key, password);
  }

  try {
    const cred = await signInWithEmailAndPassword(getPrimaryAuth(), entry.email, password);
    return finishLogin(cred.user.uid);
  } catch (err) {
    return { ok: false, reason: getFailureReason(err), error: err };
  }
}

export async function recordLastLogin(userId) {
  if (!db || !userId) return;
  await setDoc(doc(db, COL_USERS, userId), {
    lastLogin: new Date().toISOString().slice(0, 10),
    updatedAt: serverTimestamp()
  }, { merge: true });
}

/** Changes the signed-in user's own password after confirming the current one. */
export async function changeOwnPassword(currentPassword, newPassword) {
  const user = getPrimaryAuth()?.currentUser;
  if (!user?.email) throw codedError('not-signed-in');
  if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) throw codedError('weak-password');
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword || ''));
  } catch (err) {
    if (getFailureReason(err) === 'invalid-credential') throw codedError('wrong-current-password');
    throw err;
  }
  await updatePassword(user, newPassword);
}

// ── Account management ───────────────────────

export function isActiveAdmin(user) {
  return user?.role === 'admin' && user?.status !== 'inactive';
}

// No default admin is ever recreated, so the last active admin must not be
// removed, demoted or deactivated: that would lock everyone out of the app.
async function assertAnotherActiveAdmin(userId) {
  const snap = await getDocs(query(collection(db, COL_USERS), where('role', '==', 'admin')));
  const others = snap.docs.filter((d) => d.id !== userId && d.data()?.status !== 'inactive');
  if (others.length === 0) throw codedError('last-admin');
}

async function assertUsernameAvailable(usernameKey, userId, actorIsAdmin) {
  const entry = await getDoc(doc(db, COL_LOGIN_NAMES, usernameKey));
  if (entry.exists() && entry.data()?.userId !== userId) throw codedError('username-taken');

  if (actorIsAdmin) {
    const snap = await getDocs(collection(db, COL_USERS));
    const clash = snap.docs.some((d) => d.id !== userId && normalizeUsername(d.data()?.username) === usernameKey);
    if (clash) throw codedError('username-taken');
  }
}

/**
 * Creates or updates a user profile, keeping the login name and Firebase Auth
 * credential in step. Admins may edit anyone; other users only their own
 * name, username, contact details and photo.
 */
export async function saveUserAccount({ user, newPassword = '', actorIsAdmin = false, actorUserId = '' }) {
  if (!db) throw codedError('not-configured');
  const userId = String(user?.id || '').trim();
  if (!userId) throw codedError('forbidden');
  const isSelf = Boolean(actorUserId) && actorUserId === userId;
  if (!actorIsAdmin && !isSelf) throw codedError('forbidden');

  const userRef = doc(db, COL_USERS, userId);
  const existingSnap = await getDoc(userRef);
  const existing = existingSnap.exists() ? existingSnap.data() : null;
  if (!existing && !actorIsAdmin) throw codedError('forbidden');

  let payload = { ...user, id: userId };
  PROTECTED_FIELDS.forEach((key) => delete payload[key]);
  if (!actorIsAdmin) {
    payload = Object.fromEntries(Object.entries(payload).filter(([key]) => SELF_EDITABLE_FIELDS.includes(key)));
  }
  Object.keys(payload).forEach((key) => payload[key] === undefined && delete payload[key]);
  if (typeof payload.username === 'string') payload.username = payload.username.trim();

  const newKey = normalizeUsername(payload.username ?? existing?.username);
  const oldKey = normalizeUsername(existing?.username);
  const usernameChanged = !existing || newKey !== oldKey;

  if (usernameChanged) {
    if (!USERNAME_PATTERN.test(newKey)) throw codedError('invalid-username');
    await assertUsernameAvailable(newKey, userId, actorIsAdmin);
  }
  if (newPassword && newPassword.length < MIN_PASSWORD_LENGTH) throw codedError('weak-password');
  if (!existing && !newPassword) throw codedError('password-required');
  if (isActiveAdmin(existing) && !isActiveAdmin({ ...existing, ...payload })) {
    await assertAnotherActiveAdmin(userId);
  }

  // The old login name is only removed if it really belongs to this account.
  let staleLoginKeys = [];
  if (usernameChanged && oldKey && USERNAME_PATTERN.test(oldKey)) {
    const oldEntry = await getDoc(doc(db, COL_LOGIN_NAMES, oldKey));
    if (oldEntry.exists() && oldEntry.data()?.userId === userId) staleLoginKeys = [oldKey];
  }

  const saved = { ...stripSecrets(existing || {}), ...payload, id: userId };

  if (!newPassword) {
    const batch = writeBatch(db);
    batch.set(userRef, { ...payload, updatedAt: serverTimestamp() }, { merge: true });
    if (usernameChanged && existing?.authEmail) {
      batch.set(doc(db, COL_LOGIN_NAMES, newKey), { userId, email: existing.authEmail, updatedAt: serverTimestamp() });
      staleLoginKeys.forEach((key) => batch.delete(doc(db, COL_LOGIN_NAMES, key)));
    }
    await batch.commit();
  } else {
    const credential = await provisionCredential({
      userId,
      usernameKey: newKey,
      password: newPassword,
      previousAuthUid: existing?.authUid || '',
      staleLoginKeys,
      profileUpdate: payload
    });
    saved.authUid = credential.uid;
    saved.authEmail = credential.email;
    // Our own old Auth account was just revoked: continue on the new one.
    if (isSelf) {
      await signInWithEmailAndPassword(getPrimaryAuth(), credential.email, newPassword);
    }
  }

  invalidateFirebaseCache('users');
  return saved;
}

/** Deletes a profile together with its login name and Auth link. */
export async function deleteUserAccount(userId) {
  if (!db || !userId) throw codedError('forbidden');
  const userRef = doc(db, COL_USERS, userId);
  const snap = await getDoc(userRef);
  const data = snap.exists() ? snap.data() : {};
  if (isActiveAdmin(data)) await assertAnotherActiveAdmin(userId);

  const batch = writeBatch(db);
  batch.delete(userRef);
  if (data.authUid) batch.delete(doc(db, COL_AUTH_LINKS, data.authUid));
  const key = normalizeUsername(data.username);
  if (USERNAME_PATTERN.test(key)) {
    const entry = await getDoc(doc(db, COL_LOGIN_NAMES, key));
    if (entry.exists() && entry.data()?.userId === userId) batch.delete(entry.ref);
  }
  await batch.commit();
  invalidateFirebaseCache('users');
}
