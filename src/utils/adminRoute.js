import { useSyncExternalStore } from 'react'
import { isSuperAdmin } from './accessControl'

/**
 * The app has two routes; any other URL shows the 404 page.
 *   home:  <site>/Attandance_management/             monitors and teachers
 *   admin: <site>/Attandance_management/#/arkadmin   admins only
 *
 * The admin route is a hash route because GitHub Pages only serves real files.
 * For an unknown path it serves 404.html, a copy of index.html made at build
 * time (see vite.config.js), so the app starts there and shows its 404 page.
 */
export const ROUTES = Object.freeze({ HOME: 'home', ADMIN: 'admin', NOT_FOUND: 'not-found' })

const ADMIN_HASH = '#/arkadmin'

const BASE_PATH = import.meta.env.BASE_URL
const HOME_PATHS = new Set([BASE_PATH, BASE_PATH.replace(/\/$/, ''), `${BASE_PATH}index.html`])

function getRoute() {
  const { pathname, hash } = window.location
  if (!HOME_PATHS.has(pathname)) return ROUTES.NOT_FOUND
  if (/^(#\/?)?$/.test(hash)) return ROUTES.HOME
  if (hash.toLowerCase().replace(/\/$/, '') === ADMIN_HASH) return ROUTES.ADMIN
  return ROUTES.NOT_FOUND
}

function subscribe(onChange) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

/** The current route; updates when the URL changes. */
export function useRoute() {
  return useSyncExternalStore(subscribe, getRoute)
}

function replaceHash(hash) {
  window.history.replaceState(null, '', window.location.pathname + window.location.search + hash)
  // replaceState does not fire hashchange itself
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

/** Moves from the home route to the admin route without reloading or adding a history entry. */
export function enterAdminRoute() {
  if (getRoute() === ROUTES.HOME) replaceHash(ADMIN_HASH)
}

/** Moves from the admin route to the home route without reloading or adding a history entry. */
export function leaveAdminRoute() {
  if (getRoute() === ROUTES.ADMIN) replaceHash('')
}

/**
 * Admin sessions carry the number they signed in under; a session with another
 * number, or none, ends when the app starts. Raise it to make every admin sign
 * in again after the next deploy. Monitors and teachers are not affected.
 */
const ADMIN_SIGN_IN_ROUND = 1

export function markAdminSignIn(session) {
  return { ...session, adminSignInRound: ADMIN_SIGN_IN_ROUND }
}

export function mustSignInAgain(session) {
  return isSuperAdmin(session) && session.adminSignInRound !== ADMIN_SIGN_IN_ROUND
}
