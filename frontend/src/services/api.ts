import axios, { AxiosError } from 'axios'

export const API_BASE_URL = import.meta.env['VITE_API_BASE_URL'] ?? 'http://localhost:3000/api'

/**
 * Shared Axios instance for all AiM API requests.
 *
 * - baseURL is read from VITE_API_BASE_URL (env variable)
 * - withCredentials enables cookie-based sessions (future auth)
 * - 10-second timeout prevents hanging requests
 */
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
  withCredentials: true,
})

/**
 * Response interceptor: pass through successes; re-throw errors
 * with the original AxiosError intact so callers can inspect status codes.
 */
apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => Promise.reject(error),
)
