import { apiClient } from './api'
import type { CostEstimate } from './pricing.service'

export type InvitationStatus = 'INVITED' | 'DECLINED' | 'ACTIVE' | 'AGREED' | 'FAILED'

export interface ShortlistDeveloper {
  developerId: string
  rank: number
  name: string
  headline: string | null
  avatarUrl: string | null
  skills: string[]
  matchedSkills: string[]
  available: boolean
  rating: { average: number; completedProjects: number }
  challenges: { passed: number; attempted: number }
  activeProjects: number
  /** null in the keyword fallback (unranked) */
  matchPercent: number | null
  skillCoverage: number
  reasons: string[]
  isNewcomer: boolean
  invitation: InvitationStatus | null
  memberSince: string
}

export interface Shortlist {
  projectId: string
  projectTitle: string
  source: 'VECTOR' | 'KEYWORD'
  fallback: boolean
  generatedAt: string | null
  fairness: { shortlistSize: number; maxEstablished: number; newcomerPlaces: number; capRelaxed: boolean }
  developers: ShortlistDeveloper[]
}

export interface DeveloperPublicProfile {
  developerId: string
  name: string
  bio: string | null
  avatarUrl: string | null
  skills: string[]
  available: boolean
  verified: boolean
  memberSince: string
  rating: { average: number; completedProjects: number }
  activeProjects: number
  portfolio: { title: string; description: string; url: string | null }[]
  challenges: { title: string; status: 'PENDING' | 'PASSED' | 'FAILED' }[]
}

export interface Invitation {
  invitationId: string
  status: InvitationStatus
  invitedAt: string
  project: {
    id: string
    title: string
    description: string
    deliverables: string[]
    techRequirements: string[]
    timeline: string | null
    clientName: string
  }
  estimate: CostEstimate | null
}

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

export const matchingService = {
  /** Stored shortlist; generated on first request (FR-MAT-01). */
  async shortlist(projectId: string, token: string): Promise<Shortlist> {
    const res = await apiClient.get<Shortlist>(`/matching/projects/${projectId}/shortlist`, auth(token))
    return res.data
  },

  async refresh(projectId: string, token: string): Promise<Shortlist> {
    const res = await apiClient.post<Shortlist>(`/matching/projects/${projectId}/shortlist`, {}, auth(token))
    return res.data
  },

  async developer(projectId: string, developerId: string, token: string): Promise<DeveloperPublicProfile> {
    const res = await apiClient.get<DeveloperPublicProfile>(
      `/matching/projects/${projectId}/developers/${developerId}`,
      auth(token),
    )
    return res.data
  },

  async invite(projectId: string, developerId: string, token: string): Promise<{ invitationId: string; status: InvitationStatus }> {
    const res = await apiClient.post(`/matching/projects/${projectId}/invitations`, { developerId }, auth(token))
    return res.data
  },

  async invitations(token: string): Promise<Invitation[]> {
    const res = await apiClient.get<{ invitations: Invitation[] }>('/matching/invitations', auth(token))
    return res.data.invitations
  },

  async respond(invitationId: string, accept: boolean, token: string): Promise<{ invitationId: string; status: InvitationStatus }> {
    const res = await apiClient.post(`/matching/invitations/${invitationId}/respond`, { accept }, auth(token))
    return res.data
  },
}
