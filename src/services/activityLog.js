// ─────────────────────────────────────────────
// Activity Log: every admin sign-in, sign-out and refused attempt
//
// Stored in Firestore /activity_logs. The rules let only admins read and delete
// entries and nobody change them; every deletion leaves its own entry behind.
// Recording never throws and never blocks a sign-in.
//
// A browser does not know its own public IP address, so it asks a public
// lookup service. Only the request itself is sent there: no account, no page.
// ─────────────────────────────────────────────

import {
  addDoc,
  collection,
  doc,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import { isSuperAdmin } from '../utils/accessControl';

const COL_ACTIVITY = 'activity_logs';
const LOCAL_LOG_KEY = 'school_activity_log';
const LOCAL_LOG_MAX = 500;
const LAST_IP_KEY = 'att_activity_last_ip';
const KNOWN_ADMINS_KEY = 'att_activity_known_admins';

export const ACTIVITY = Object.freeze({
  SUCCESS: 'success',
  FAILED: 'failed',
  LOCKED: 'locked',
  DENIED: 'denied',
  WRONG_ROUTE: 'wrong_route',
  IP_CHANGED: 'ip_changed',
  LOGOUT: 'logout',
  CLEARED: 'cleared'
});

// Events written while signed in. The rules only accept them from the admin they name.
const SIGNED_IN_TYPES = new Set([ACTIVITY.SUCCESS, ACTIVITY.IP_CHANGED, ACTIVITY.LOGOUT, ACTIVITY.CLEARED]);

const TYPE_BY_FAILURE = {
  'invalid-credential': ACTIVITY.FAILED,
  locked: ACTIVITY.LOCKED,
  'too-many-requests': ACTIVITY.LOCKED,
  inactive: ACTIVITY.DENIED,
  revoked: ACTIVITY.DENIED,
  deleted: ACTIVITY.DENIED,
  unlinked: ACTIVITY.DENIED,
  'not-activated': ACTIVITY.DENIED
};

const clip = (value, max) => String(value ?? '').trim().slice(0, max);

// ── IP address ───────────────────────────────

const LOOKUP_TIMEOUT_MS = 3500;
const LOOKUP_TTL_MS = 5 * 60 * 1000;
const LOOKUPS = [
  {
    url: 'https://get.geojs.io/v1/ip/geo.json',
    read: (d) => ({ ip: d.ip, city: d.city, country: d.country, isp: d.organization_name })
  },
  {
    url: 'https://ipwho.is/?fields=ip,city,country,connection',
    read: (d) => ({ ip: d.ip, city: d.city, country: d.country, isp: d.connection?.isp })
  }
];

async function fetchNetwork({ url, read }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    });
    if (!res.ok) return null;
    const { ip, city, country, isp } = read(await res.json());
    if (!ip) return null;
    return {
      ip: clip(ip, 45),
      city: clip(city, 80),
      country: clip(country, 80),
      isp: isp === 'Unknown' ? '' : clip(isp, 120)
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let lookup = { time: 0, promise: null };

/** The public IP address of this device and its approximate location; empty fields if unavailable. */
export function lookupNetwork() {
  if (!lookup.promise || Date.now() - lookup.time > LOOKUP_TTL_MS) {
    const promise = (async () => {
      for (const service of LOOKUPS) {
        const found = await fetchNetwork(service);
        if (found) return found;
      }
      lookup.promise = null; // try again on the next event
      return { ip: '', city: '', country: '', isp: '' };
    })();
    lookup = { time: Date.now(), promise };
  }
  return lookup.promise;
}

// ── Device ───────────────────────────────────

function firstMatch(text, table) {
  return table.find(([pattern]) => pattern.test(text))?.[1] || '';
}

function describeDevice() {
  const ua = navigator.userAgent || '';
  const isIpad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const os = isIpad ? 'iPadOS' : firstMatch(ua, [
    [/Windows/, 'Windows'],
    [/Android/, 'Android'],
    [/iPhone|iPod/, 'iOS'],
    [/CrOS/, 'ChromeOS'],
    [/Macintosh/, 'macOS'],
    [/Linux/, 'Linux']
  ]);
  const browser = firstMatch(ua, [
    [/FBAN|FBAV/, 'Facebook'],
    [/Telegram/i, 'Telegram'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/EdgA?\/|EdgiOS/, 'Edge'],
    [/OPR\//, 'Opera'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari/, 'Safari']
  ]);
  const isTablet = isIpad || (os === 'Android' && !/Mobile/.test(ua));
  const device = isTablet ? 'tablet' : /Mobile|iPhone|iPod/.test(ua) ? 'mobile' : 'desktop';
  return { browser, os, device };
}

/** True the first time this admin signs in with this browser. */
function isNewDeviceFor(userId) {
  try {
    const known = JSON.parse(localStorage.getItem(KNOWN_ADMINS_KEY) || '[]');
    if (known.includes(userId)) return false;
    localStorage.setItem(KNOWN_ADMINS_KEY, JSON.stringify([...known, userId]));
    return true;
  } catch {
    return false;
  }
}

function getLastIp() {
  try { return localStorage.getItem(LAST_IP_KEY) || ''; } catch { return ''; }
}

function setLastIp(ip) {
  try { if (ip) localStorage.setItem(LAST_IP_KEY, ip); } catch { /* storage is full or blocked */ }
}

// ── Storage ──────────────────────────────────

function readLocalLog() {
  try {
    const entries = JSON.parse(localStorage.getItem(LOCAL_LOG_KEY) || '[]');
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

function writeLocalLog(entries) {
  localStorage.setItem(LOCAL_LOG_KEY, JSON.stringify(entries.slice(0, LOCAL_LOG_MAX)));
}

function toLocalEntry(entry) {
  return { ...entry, id: crypto.randomUUID(), createdAt: Date.now() };
}

async function store(entry) {
  if (db) {
    await addDoc(collection(db, COL_ACTIVITY), { ...entry, createdAt: serverTimestamp() });
    return;
  }
  writeLocalLog([toLocalEntry(entry), ...readLocalLog()]);
}

// ── Recording ────────────────────────────────

async function buildEntry(type, { user = null, username = '', route = 'admin' }) {
  const signedIn = SIGNED_IN_TYPES.has(type);
  const userId = signedIn ? clip(user?.id, 80) : '';
  const newDevice = type === ACTIVITY.SUCCESS && isNewDeviceFor(userId);
  const network = await lookupNetwork();
  if (signedIn) setLastIp(network.ip);
  return {
    type,
    userId,
    name: signedIn ? clip(user?.fullName, 80) : '',
    username: clip(signedIn ? user?.username : username, 30).toLowerCase(),
    route,
    newDevice,
    ...network,
    ...describeDevice()
  };
}

/**
 * Adds one event. `user` is the signed-in admin's session for sign-in, sign-out
 * and IP changes; refused attempts only have the `username` that was typed.
 */
export async function recordActivity(type, details = {}) {
  try {
    await store(await buildEntry(type, details));
  } catch (err) {
    console.warn('[ActivityLog] Could not record the event:', err?.code || err);
  }
}

/** Records a refused sign-in. Connection problems and typing during a lockout are not events. */
export function recordFailedLogin(reason, username) {
  const type = TYPE_BY_FAILURE[reason];
  if (type) recordActivity(type, { username });
}

/** For an admin who was already signed in: records the visit if it comes from another IP address. */
export async function recordIpChange(session) {
  if (!isSuperAdmin(session)) return;
  const { ip } = await lookupNetwork();
  if (ip && ip !== getLastIp()) await recordActivity(ACTIVITY.IP_CHANGED, { user: session });
}

const LOGOUT_WAIT_MS = 2000;

/** Records a sign-out. Must finish before the Firebase sign-out, but waits 2 seconds at most. */
export async function recordLogout(session) {
  if (!isSuperAdmin(session)) return;
  await Promise.race([
    recordActivity(ACTIVITY.LOGOUT, { user: session }),
    new Promise((resolve) => setTimeout(resolve, LOGOUT_WAIT_MS))
  ]);
}

// ── Reading ──────────────────────────────────

export const ACTIVITY_PAGE_SIZE = 200; // most Firestore reads one request can use

/**
 * Reads the newest events since a time (0 = all), newest first, at most
 * ACTIVITY_PAGE_SIZE of them. Pass the returned `cursor` to get the next, older ones.
 * Every call reads Firestore, so only call it when the admin asks for data.
 */
export async function fetchActivity({ since = 0, cursor = null } = {}) {
  if (db) {
    const constraints = [orderBy('createdAt', 'desc')];
    if (since) constraints.unshift(where('createdAt', '>=', Timestamp.fromMillis(since)));
    if (cursor) constraints.push(startAfter(cursor));
    const snap = await getDocsFromServer(query(collection(db, COL_ACTIVITY), ...constraints, limit(ACTIVITY_PAGE_SIZE)));
    return {
      entries: snap.docs.map((d) => ({ ...d.data(), id: d.id, createdAt: d.data().createdAt.toMillis() })),
      cursor: snap.docs.at(-1) || cursor,
      hasMore: snap.size === ACTIVITY_PAGE_SIZE
    };
  }

  const matching = readLocalLog().filter((e) => e.createdAt >= since && (!cursor || e.createdAt < cursor));
  const entries = matching.slice(0, ACTIVITY_PAGE_SIZE);
  return { entries, cursor: entries.at(-1)?.createdAt || cursor, hasMore: matching.length > entries.length };
}

// ── Deleting ─────────────────────────────────

const DELETE_BATCH_SIZE = 400; // Firestore allows 500 writes in one batch

/**
 * Deletes events for good. Each batch also adds a "cleared" event saying which
 * admin deleted how many; that event itself cannot be deleted.
 * Returns the ids that were deleted, and the error if it stopped early.
 */
export async function deleteActivity(ids, session) {
  const deletedIds = [];
  try {
    if (db && navigator.onLine === false) throw Object.assign(new Error('offline'), { code: 'unavailable' });
    const trace = await buildEntry(ACTIVITY.CLEARED, { user: session });
    for (let i = 0; i < ids.length; i += DELETE_BATCH_SIZE) {
      const chunk = ids.slice(i, i + DELETE_BATCH_SIZE);
      const entry = { ...trace, count: chunk.length };
      if (db) {
        const batch = writeBatch(db);
        chunk.forEach((id) => batch.delete(doc(db, COL_ACTIVITY, id)));
        batch.set(doc(collection(db, COL_ACTIVITY)), { ...entry, createdAt: serverTimestamp() });
        await batch.commit();
      } else {
        const removed = new Set(chunk);
        writeLocalLog([toLocalEntry(entry), ...readLocalLog().filter((e) => !removed.has(e.id))]);
      }
      deletedIds.push(...chunk);
    }
    return { deletedIds, error: null };
  } catch (error) {
    console.warn('[ActivityLog] Could not delete:', error?.code || error);
    return { deletedIds, error };
  }
}
