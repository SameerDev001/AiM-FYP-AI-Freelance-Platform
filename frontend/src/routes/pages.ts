// Page chunk loaders, shared by the router (lazy routes) and the app shell (background prefetch).

import { cachedRole } from '../lib/sessionCache'
import type { AiMRole } from '../lib/roles'

export const pages = {
  appShell: () => import('../components/layout/AppShell'),
  try: () => import('../pages/TryPage'),
  login: () => import('../pages/auth/LoginPage'),
  register: () => import('../pages/auth/RegisterPage'),
  ssoCallback: () => import('../pages/auth/SsoCallbackPage'),
  onboarding: () => import('../pages/auth/OnboardingPage'),
  profile: () => import('../pages/profile/ProfilePage'),
  client: () => import('../pages/client/ClientDashboardPage'),
  scoping: () => import('../pages/client/scoping/ScopingPage'),
  estimate: () => import('../pages/client/estimate/EstimatePage'),
  matches: () => import('../pages/client/matches/MatchesPage'),
  developer: () => import('../pages/developer/DeveloperDashboardPage'),
  invitations: () => import('../pages/developer/InvitationsPage'),
  admin: () => import('../pages/admin/AdminDashboardPage'),
}

/**
 * Downloads page chunks in the background once the browser is idle, so moving
 * between pages never waits on the network. `keys` limits it to likely pages.
 */
export type PageKey = keyof typeof pages

export function prefetchPages(keys: PageKey[] = Object.keys(pages) as PageKey[]) {
  const run = () => keys.forEach((k) => void pages[k]().catch(() => undefined))
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback
  if (idle) idle(run)
  else window.setTimeout(run, 1500)
}

/** Pages each role is likely to open, fetched in the background once signed in. */
export const ROLE_PAGES: Record<AiMRole, PageKey[]> = {
  CLIENT: ['client', 'scoping', 'estimate', 'matches', 'profile'],
  DEVELOPER: ['developer', 'invitations', 'profile'],
  ADMIN: ['admin', 'profile'],
}

const ROLE_HOME: Record<AiMRole, PageKey> = { CLIENT: 'client', DEVELOPER: 'developer', ADMIN: 'admin' }

/**
 * Return visits: if this browser has a cached account, start downloading the
 * dashboard shell and that role's home page right away, in parallel with the
 * sign-in check, instead of after it.
 */
export function warmStart() {
  const role = cachedRole()
  if (!role || !(role in ROLE_HOME)) return
  void pages.appShell().catch(() => undefined)
  void pages[ROLE_HOME[role]]().catch(() => undefined)
}
