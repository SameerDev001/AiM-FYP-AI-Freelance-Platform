import { apiClient } from './api'

/**
 * Shape of the response returned by GET /api/health on the AiM backend.
 */
export interface HealthResponse {
  status: string
  application: string
  message: string
}

/**
 * Calls GET /health (resolved against VITE_API_BASE_URL) and returns
 * the parsed HealthResponse. Throws an AxiosError on network or HTTP failure.
 */
export async function getBackendHealth(): Promise<HealthResponse> {
  const response = await apiClient.get<HealthResponse>('/health')
  return response.data
}
