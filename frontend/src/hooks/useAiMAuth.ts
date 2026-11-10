import { useContext } from 'react'
import { AiMAuthContext, type AiMAuthValue } from '../context/authContext'

export type { AiMAuthValue }

/** The shared AiM session: Clerk sign-in state plus the AiM user and role. */
export function useAiMAuth(): AiMAuthValue {
  const ctx = useContext(AiMAuthContext)
  if (!ctx) throw new Error('useAiMAuth must be used inside <AiMAuthProvider>')
  return ctx
}
