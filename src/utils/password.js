// ─────────────────────────────────────────────
// Legacy password hashing helpers
//
// Passwords are now verified by Firebase Authentication. These helpers are only
// used to (1) migrate accounts created before Firebase Auth, the first time each
// user signs in, and (2) the offline LocalStorage-only mode without Firebase.
// ─────────────────────────────────────────────

const PASSWORD_SALT = 'angroka_school_salt_2026';
const HASH_PREFIX = 'sha256$';

export function isPasswordHash(value) {
  return typeof value === 'string' && (value.startsWith(HASH_PREFIX) || /^[0-9a-f]{64}$/i.test(value));
}

async function sha256Hex(text, salt) {
  const data = new TextEncoder().encode(String(text) + salt);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Hash a password with SHA-256 and the legacy salt (Web Crypto API).
 * A value that is already a hash is returned unchanged (never double-hashed).
 */
export async function hashPassword(plainPassword, salt = PASSWORD_SALT) {
  if (!plainPassword) return '';
  const text = String(plainPassword);
  if (text.startsWith(HASH_PREFIX)) return text;
  return `${HASH_PREFIX}${await sha256Hex(text, salt)}`;
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Check a typed password against a stored legacy value.
 *
 * A stored hash only ever matches by hashing the input, so typing the hash
 * itself into the password box no longer logs in. A plaintext stored value
 * (very old accounts) is compared directly.
 */
export async function verifyPassword(inputPassword, storedPassword, salt = PASSWORD_SALT) {
  if (!inputPassword || !storedPassword) return false;
  const stored = String(storedPassword);

  // Always hash the input here (no "already hashed" shortcut), otherwise
  // typing the stored hash would match it.
  if (stored.startsWith(HASH_PREFIX)) {
    const computed = `${HASH_PREFIX}${await sha256Hex(inputPassword, salt)}`;
    return constantTimeEqual(computed, stored);
  }
  if (/^[0-9a-f]{64}$/i.test(stored)) {
    return constantTimeEqual(await sha256Hex(inputPassword, salt), stored.toLowerCase());
  }
  return constantTimeEqual(String(inputPassword), stored);
}
