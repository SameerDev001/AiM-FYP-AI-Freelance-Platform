import { apiClient } from './api'

export interface EstimateLineItem {
  label: string
  cost: number
  days: number
  share: number
}

export interface CostEstimate {
  projectId: string
  minBudget: number
  maxBudget: number
  pointBudget: number | null
  currency: string
  /** Set when the model priced in USD and the server converted to PKR. */
  exchangeRate?: { from: string; to: string; rate: number } | null
  estimatedDaysMin: number | null
  estimatedDaysMax: number | null
  regionalMultiplier: number
  skillTier: string | null
  detectedCapabilities: string[]
  lineItems: EstimateLineItem[]
  source: 'MODEL' | 'FALLBACK'
  modelTrainedAt: string | null
  notes: string | null
  acknowledgedAt: string | null
  pakistanCalibrated: boolean
  binding: boolean
  createdAt: string
}

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

export const pricingService = {
  /** Generate (or return the existing) estimate for a locked brief. */
  async generate(projectId: string, token: string): Promise<CostEstimate> {
    const res = await apiClient.post<CostEstimate>(`/pricing/projects/${projectId}/estimate`, {}, auth(token))
    return res.data
  },

  async get(projectId: string, token: string): Promise<CostEstimate | null> {
    const res = await apiClient.get<{ estimate: CostEstimate | null }>(
      `/pricing/projects/${projectId}/estimate`,
      auth(token),
    )
    return res.data.estimate
  },

  async acknowledge(projectId: string, token: string): Promise<CostEstimate> {
    const res = await apiClient.post<CostEstimate>(
      `/pricing/projects/${projectId}/estimate/acknowledge`,
      {},
      auth(token),
    )
    return res.data
  },
}
