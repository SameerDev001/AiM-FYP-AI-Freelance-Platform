import { useQuery } from '@tanstack/react-query'
import { getBackendHealth, type HealthResponse } from '../services/health.service'

/** Stable query key for the backend health check. */
export const BACKEND_HEALTH_QUERY_KEY = ['backend-health'] as const

/**
 * React Query hook that polls GET /api/health from the AiM NestJS backend.
 *
 * Returns:
 *   - data        → HealthResponse on success
 *   - isPending   → true while the first request is in-flight
 *   - isError     → true when the request fails
 *   - error       → the AxiosError / Error instance
 *   - refetch     → trigger a manual refresh (used by the retry button)
 */
export function useBackendHealth(options?: { retry?: boolean | number }) {
  return useQuery<HealthResponse, Error>({
    queryKey: BACKEND_HEALTH_QUERY_KEY,
    queryFn: getBackendHealth,
    // No automatic polling – the user can retry manually
    refetchOnWindowFocus: false,
    retry: options?.retry ?? 1,
  })
}
