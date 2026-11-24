import { apiClient } from './api'

export interface AdminStats {
  users: number
  clients: number
  developers: number
  admins: number
  projects: number
  lockedProjects: number
  estimates: number
  acknowledgedEstimates: number
  services: {
    api: boolean
    database: boolean
    pricingModel: boolean
    aiScoping: boolean
  }
}

export const adminService = {
  async stats(token: string): Promise<AdminStats> {
    const res = await apiClient.get<AdminStats>('/admin/stats', { headers: { Authorization: `Bearer ${token}` } })
    return res.data
  },
}
