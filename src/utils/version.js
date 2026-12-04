/**
 * Build version constant injected at Vite build time (Asia/Phnom_Penh timestamp).
 */
export const APP_VERSION = import.meta.env.VITE_APP_VERSION || 'v-dev'
export const BUILD_TIME = import.meta.env.VITE_BUILD_TIME || ''

const VERSION_PATTERN = /^v[A-Za-z0-9._-]{1,40}$/
const LAST_VERSION_KEY = 'school_app_last_version'

function getBasePath() {
  const base = import.meta.env.BASE_URL || '/'
  return base.endsWith('/') ? base : `${base}/`
}

/**
 * Clears stale data caches (preserving user session, threshold settings, and offline attendance queue).
 */
export function clearStaleDataCaches() {
  if (typeof localStorage === 'undefined') return
  try {
    const exactKeys = [
      'school_students_cache',
      'school_students_cache_time',
      'school_discipline_cache',
      'school_classes_cache',
      'school_subjects_cache',
      'school_timetable_cache',
      'school_timetable_cache_time',
      'school_users_cache',
      'school_users_cache_time',
      'school_settings_cache',
      'school_dashboard_cache',
      'school_dashboard_cache_time',
    ]
    exactKeys.forEach((k) => localStorage.removeItem(k))

    const keysToRemove = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k) continue
      if (
        k.startsWith('school_roster_cache_') ||
        k.startsWith('school_students_cache_') ||
        k.startsWith('school_timetable_time_') ||
        k.startsWith('school_dashboard_cache_')
      ) {
        keysToRemove.push(k)
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k))
  } catch {
    // Ignore storage errors
  }
}

/**
 * Automatically purges stale caches on first load after an app version upgrade.
 */
export function syncVersionCacheState() {
  if (typeof localStorage === 'undefined' || !APP_VERSION || APP_VERSION === 'v-dev') return
  try {
    const prev = localStorage.getItem(LAST_VERSION_KEY)
    if (prev && prev !== APP_VERSION) {
      clearStaleDataCaches()
    }
    localStorage.setItem(LAST_VERSION_KEY, APP_VERSION)
  } catch {
    // Ignore storage errors
  }
}

/**
 * Fetches static version.json with cache-bypassing headers (0 Firebase reads).
 */
export async function checkForAppUpdate() {
  if (typeof window === 'undefined' || import.meta.env.DEV) {
    return { hasUpdate: false, remoteVersion: APP_VERSION }
  }
  const url = `${getBasePath()}version.json?t=${Date.now()}`
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) {
    return { hasUpdate: false, remoteVersion: APP_VERSION }
  }
  const data = await res.json()
  const remoteVersion = typeof data?.version === 'string' ? data.version.trim() : ''
  if (!VERSION_PATTERN.test(remoteVersion)) {
    return { hasUpdate: false, remoteVersion: APP_VERSION }
  }
  return {
    hasUpdate: remoteVersion !== APP_VERSION,
    remoteVersion
  }
}

/**
 * Refreshes cached entry HTML + Service Worker, clears stale data caches, and hard-reloads the page.
 */
export async function applyAppUpdate() {
  const base = getBasePath()
  clearStaleDataCaches()
  try {
    await fetch(`${base}?_cb=${Date.now()}`, { cache: 'no-store' }).catch(() => {})
    if ('caches' in window) {
      const keys = await caches.keys().catch(() => [])
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})))
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        }
        await reg.update().catch(() => {})
      }
    }
  } catch {
    // Ignore SW/prefetch issues and fall through to hard reload
  }
  window.location.reload()
}
