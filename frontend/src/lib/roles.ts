export type AiMRole = 'CLIENT' | 'DEVELOPER' | 'ADMIN'
export type SelfAssignableRole = Exclude<AiMRole, 'ADMIN'>

/** Where each role lands after sign-in. */
export const WORKSPACE_PATH: Record<AiMRole, string> = {
  CLIENT: '/client',
  DEVELOPER: '/developer',
  ADMIN: '/admin',
}

export const ROLE_LABEL: Record<AiMRole, string> = {
  CLIENT: 'Client',
  DEVELOPER: 'Developer',
  ADMIN: 'Admin',
}

const SIGNUP_ROLE_KEY = 'aim_signup_role'

/** Parse a role from untrusted input (query string, Clerk metadata, storage). */
export function parseSelfAssignableRole(value: unknown): SelfAssignableRole | null {
  if (typeof value !== 'string') return null
  const upper = value.toUpperCase()
  return upper === 'CLIENT' || upper === 'DEVELOPER' ? upper : null
}

/** Remember the role picked on the register page across Clerk's sign-up steps. */
export function rememberSignupRole(role: SelfAssignableRole) {
  try {
    sessionStorage.setItem(SIGNUP_ROLE_KEY, role)
  } catch {
    /* storage unavailable: role still travels via Clerk unsafeMetadata */
  }
}

export function readSignupRole(): SelfAssignableRole | null {
  try {
    return parseSelfAssignableRole(sessionStorage.getItem(SIGNUP_ROLE_KEY))
  } catch {
    return null
  }
}

export function clearSignupRole() {
  try {
    sessionStorage.removeItem(SIGNUP_ROLE_KEY)
  } catch {
    /* ignore */
  }
}
