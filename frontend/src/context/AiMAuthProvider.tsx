import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth, useClerk, useUser } from '@clerk/react'
import { authService, type AiMUser, type SyncUserData } from '../services/auth.service'
import { AiMAuthContext, type AiMAuthValue } from './authContext'
import { apiErrorMessage } from '../lib/validation'
import { clearCachedUser, readCachedUser, writeCachedUser } from '../lib/sessionCache'

/**
 * UC-01 session state shared by the whole app.
 *
 * Clerk owns sign-in, sign-up, email verification and the session. This
 * context adds the AiM side: the database user, their role, and whether they
 * still need to finish onboarding (signed in with Clerk but no AiM account yet).
 */

type LoadState =
  | { status: 'idle' }
  | { status: 'ready'; user: AiMUser; forClerkId: string }
  | { status: 'needs-onboarding'; forClerkId: string }
  | { status: 'error'; message: string; forClerkId: string }


/** NFR-SEC-03: sign out after this many idle minutes (0 disables). */
const IDLE_MINUTES = Number(import.meta.env['VITE_IDLE_TIMEOUT_MINUTES'] ?? 30)
const ACTIVITY_KEY = 'aim_last_activity'
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'] as const

export const AiMAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user: clerkUser, isLoaded, isSignedIn } = useUser()
  const { getToken } = useAuth()
  const clerk = useClerk()
  const [state, setState] = useState<LoadState>({ status: 'idle' })
  const requestRef = useRef(0)
  const clerkId = clerkUser?.id ?? null

  const load = useCallback(async () => {
    if (!clerkId) return
    const requestId = ++requestRef.current
    try {
      const token = await getToken()
      if (!token) throw new Error('Your session has expired. Please sign in again.')
      const me = await authService.getMe(token)
      if (requestId === requestRef.current) {
        writeCachedUser(clerkId, me)
        setState({ status: 'ready', user: me, forClerkId: clerkId })
      }
    } catch (err) {
      if (requestId !== requestRef.current) return
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status === 404) {
        // Clerk account exists but no AiM account yet: send to onboarding
        // instead of silently creating a CLIENT account.
        writeCachedUser(clerkId, null)
        setState({ status: 'needs-onboarding', forClerkId: clerkId })
      } else if (status === 401 || status === 403) {
        writeCachedUser(clerkId, null)
        setState({
          status: 'error',
          message: apiErrorMessage(err, 'Your session has expired. Please sign in again.'),
          forClerkId: clerkId,
        })
      } else {
        // Network blip or server restart: keep showing the cached account if there is one.
        setState((prev) =>
          prev.status === 'ready' && prev.forClerkId === clerkId
            ? prev
            : {
                status: 'error',
                message: apiErrorMessage(err, (err as Error)?.message || 'Could not load your AiM account.'),
                forClerkId: clerkId,
              },
        )
      }
    }
  }, [clerkId, getToken])

  useEffect(() => {
    if (!(isLoaded && isSignedIn && clerkId)) return
    // Show the cached account straight away, then refresh it from the server.
    const cached = readCachedUser(clerkId)
    if (cached) setState((prev) => (prev.status === 'idle' ? { status: 'ready', user: cached, forClerkId: clerkId } : prev))
    void load()
  }, [isLoaded, isSignedIn, clerkId, load])

  // If loading failed (server restarting, network blip), recover on its own:
  // retry once after a short delay and again whenever the tab regains focus.
  const hasError = state.status === 'error'
  useEffect(() => {
    if (!hasError || !isSignedIn) return
    const retry = () => void load()
    const timer = window.setTimeout(retry, 3_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') retry()
    }
    window.addEventListener('focus', retry)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', retry)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [hasError, isSignedIn, load])

  const syncOrCreateUser = useCallback(
    async (data: SyncUserData) => {
      if (!clerkId) throw new Error('You are not signed in.')
      const token = await getToken()
      if (!token) throw new Error('Your session has expired. Please sign in again.')
      const synced = await authService.syncUser(data, token)
      requestRef.current++
      writeCachedUser(clerkId, synced)
      setState({ status: 'ready', user: synced, forClerkId: clerkId })
      return synced
    },
    [clerkId, getToken],
  )

  const signOut = useCallback(
    async (redirectUrl = '/') => {
      requestRef.current++
      setState({ status: 'idle' })
      clearCachedUser()
      await clerk.signOut({ redirectUrl })
    },
    [clerk],
  )

  // NFR-SEC-03: inactivity sign-out, shared across tabs via localStorage.
  useEffect(() => {
    if (!isSignedIn || !(IDLE_MINUTES > 0)) return
    const idleMs = IDLE_MINUTES * 60_000
    let timer = 0
    let lastMark = 0

    const schedule = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void signOut('/login?reason=idle')
      }, idleMs)
    }
    const onActivity = () => {
      const now = Date.now()
      if (now - lastMark < 15_000) return // throttle frequent events
      lastMark = now
      try {
        localStorage.setItem(ACTIVITY_KEY, String(now))
      } catch {
        /* ignore */
      }
      schedule()
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === ACTIVITY_KEY) schedule()
    }

    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }))
    window.addEventListener('storage', onStorage)
    schedule()
    return () => {
      window.clearTimeout(timer)
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity))
      window.removeEventListener('storage', onStorage)
    }
  }, [isSignedIn, signOut])

  const value = useMemo<AiMAuthValue>(() => {
    const signedIn = Boolean(isLoaded && isSignedIn)
    // Ignore results that belong to a previous Clerk user.
    const current = signedIn && 'forClerkId' in state && state.forClerkId === clerkId ? state : null
    const aimUser = current?.status === 'ready' ? current.user : null
    return {
      aimUser,
      role: aimUser?.role ?? null,
      isLoading: !isLoaded || (signedIn && current === null),
      isSignedIn: signedIn,
      needsOnboarding: current?.status === 'needs-onboarding',
      error: current?.status === 'error' ? current.message : null,
      clerkUser: clerkUser ?? null,
      syncOrCreateUser,
      refetchUser: load,
      signOut,
    }
  }, [isLoaded, isSignedIn, state, clerkId, clerkUser, syncOrCreateUser, load, signOut])

  return <AiMAuthContext.Provider value={value}>{children}</AiMAuthContext.Provider>
}
