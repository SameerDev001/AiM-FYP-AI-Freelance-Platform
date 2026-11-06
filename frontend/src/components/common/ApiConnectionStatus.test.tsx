import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiConnectionStatus } from './ApiConnectionStatus'
import * as healthService from '../../services/health.service'

vi.mock('../../services/health.service')

describe('ApiConnectionStatus Component', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    })
  })

  const renderWithClient = (retry = false) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <ApiConnectionStatus retry={retry} />
      </QueryClientProvider>,
    )
  }

  it('renders loading state initially', () => {
    vi.mocked(healthService.getBackendHealth).mockImplementation(
      () => new Promise(() => {}),
    )

    renderWithClient()
    expect(screen.getByText(/checking backend connection…/i)).toBeInTheDocument()
  })

  it('renders success state when backend responds', async () => {
    vi.mocked(healthService.getBackendHealth).mockResolvedValueOnce({
      status: 'ok',
      application: 'AiM Backend',
      message: 'Backend is running successfully',
    })

    renderWithClient()

    await waitFor(() => {
      expect(screen.getByText(/backend connected/i)).toBeInTheDocument()
      expect(screen.getByText(/aim backend/i)).toBeInTheDocument()
    })
  })

  it('renders error state and handles retry button', async () => {
    vi.mocked(healthService.getBackendHealth).mockRejectedValueOnce(
      new Error('Network Error'),
    )

    renderWithClient()

    await waitFor(() => {
      expect(screen.getByText(/backend disconnected/i)).toBeInTheDocument()
      expect(screen.getByText(/network error/i)).toBeInTheDocument()
    })

    const retryBtn = screen.getByRole('button', { name: /retry/i })
    expect(retryBtn).toBeInTheDocument()

    // Second call resolves successfully on retry
    vi.mocked(healthService.getBackendHealth).mockResolvedValueOnce({
      status: 'ok',
      application: 'AiM Backend',
      message: 'Backend is running successfully',
    })

    fireEvent.click(retryBtn)

    await waitFor(() => {
      expect(screen.getByText(/backend connected/i)).toBeInTheDocument()
    })
  })
})
