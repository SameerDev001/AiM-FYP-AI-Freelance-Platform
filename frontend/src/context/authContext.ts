import { createContext } from 'react'
import type { useUser } from '@clerk/react'
import type { AiMUser, SyncUserData } from '../services/auth.service'
import type { AiMRole } from '../lib/roles'

export interface AiMAuthValue {
  /** The AiM database user, once onboarded. */
  aimUser: AiMUser | null
  role: AiMRole | null
  isLoading: boolean
  isSignedIn: boolean
  /** Signed in with Clerk but has not chosen a role / created an AiM account. */
  needsOnboarding: boolean
  /** Plain-language error if the AiM account could not be loaded. */
  error: string | null
  clerkUser: ReturnType<typeof useUser>['user']
  /** Create or update the AiM account (onboarding). Throws on failure. */
  syncOrCreateUser: (data: SyncUserData) => Promise<AiMUser>
  refetchUser: () => Promise<void>
  /** FR-ACC-08: end the session everywhere. */
  signOut: (redirectUrl?: string) => Promise<void>
}

export const AiMAuthContext = createContext<AiMAuthValue | null>(null)
