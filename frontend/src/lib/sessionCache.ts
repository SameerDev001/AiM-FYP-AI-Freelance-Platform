import type { AiMUser } from '../services/auth.service'

/**
 * Last loaded AiM account, kept in this browser so return visits render the
 * dashboard at once while a fresh copy loads in the background. Only used for
 * the same Clerk user; cleared on sign-out. The backend still checks every
 * request, so this never grants access by itself.
 */
const USER_CACHE_KEY = 'aim_user_cache_v1'

interface CachedSession {
  clerkId: string
  user: AiMUser
}

function read(): CachedSession | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CachedSession>
    return parsed.clerkId && parsed.user ? (parsed as CachedSession) : null
  } catch {
    return null
  }
}

/** The cached account, only if it belongs to this Clerk user. */
export function readCachedUser(clerkId: string): AiMUser | null {
  const cached = read()
  return cached?.clerkId === clerkId ? cached.user : null
}

/** Role of whoever last used this browser, for warming up their pages before Clerk loads. */
export function cachedRole(): AiMUser['role'] | null {
  return read()?.user.role ?? null
}

export function writeCachedUser(clerkId: string, user: AiMUser | null) {
  try {
    if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify({ clerkId, user }))
    else localStorage.removeItem(USER_CACHE_KEY)
  } catch {
    /* storage unavailable (private mode): just skip the cache */
  }
}

export function clearCachedUser() {
  try {
    localStorage.removeItem(USER_CACHE_KEY)
  } catch {
    /* ignore */
  }
}
