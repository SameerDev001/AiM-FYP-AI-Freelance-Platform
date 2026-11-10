import { apiClient } from './api'
import type { AiMRole, SelfAssignableRole } from '../lib/roles'

export interface UserProfile {
  id: string
  userId: string
  name: string
  bio: string | null
  avatarUrl?: string | null
  /** Developer skill tags (FR-ACC-09). */
  skills: string[]
  /** Private contact details, visible to the owner and admins only. */
  phone: string | null
  location: string | null
  ratingAvg: number
  /** Developer is open to new work (FR-MAT-01/05). */
  available?: boolean
}

export interface AiMUser {
  id: string
  clerkId: string | null
  email: string
  role: AiMRole
  isVerified: boolean
  profile: UserProfile | null
}

/**
 * Body for POST /auth/sync: everything the onboarding screen collects, sent in
 * one request so the account and profile are created together. Identity
 * (Clerk ID, email, avatar) is taken from the verified session on the server.
 */
export interface SyncUserData {
  role: SelfAssignableRole
  name?: string
  bio?: string
  phone?: string
  location?: string
  /** Developer accounts only. */
  skills?: string[]
}

export interface UpdateProfileData {
  name?: string
  bio?: string
  avatarUrl?: string | null
  skills?: string[]
  phone?: string | null
  location?: string | null
  available?: boolean
}

const authHeader = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

export const authService = {
  async syncUser(data: SyncUserData, token: string): Promise<AiMUser> {
    const response = await apiClient.post<AiMUser>('/auth/sync', data, authHeader(token))
    return response.data
  },

  async getMe(token: string): Promise<AiMUser> {
    const response = await apiClient.get<AiMUser>('/auth/me', authHeader(token))
    return response.data
  },

  async updateRole(role: SelfAssignableRole, token: string): Promise<AiMUser> {
    const response = await apiClient.post<AiMUser>('/auth/role', { role }, authHeader(token))
    return response.data
  },

  /** `avatarUrl: null` removes the profile picture. */
  async updateProfile(
    profile: UpdateProfileData,
    token: string
  ): Promise<UserProfile> {
    const response = await apiClient.put<UserProfile>('/auth/profile', profile, authHeader(token))
    return response.data
  },
}
