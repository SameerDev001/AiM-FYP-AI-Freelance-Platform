import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '../components/auth/ProtectedRoute'
import type { AiMAuthValue } from '../context/authContext'

let auth: Partial<AiMAuthValue>
vi.mock('../hooks/useAiMAuth', () => ({ useAiMAuth: () => auth }))

function renderAt(path: string, allowedRoles?: Array<'CLIENT' | 'DEVELOPER' | 'ADMIN'>) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>login page</p>} />
        <Route path="/onboarding" element={<ProtectedRoute><p>onboarding page</p></ProtectedRoute>} />
        <Route path="/client" element={<ProtectedRoute allowedRoles={allowedRoles}><p>client page</p></ProtectedRoute>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute (FR-ACC-10)', () => {
  beforeEach(() => {
    auth = { isLoading: false, isSignedIn: true, role: 'CLIENT', needsOnboarding: false, error: null, refetchUser: async () => {}, signOut: async () => {} }
  })

  it('sends signed-out users to /login', () => {
    auth.isSignedIn = false
    renderAt('/client')
    expect(screen.getByText('login page')).toBeInTheDocument()
  })

  it('sends users without an AiM account to onboarding instead of auto-creating one', () => {
    auth.role = null
    auth.needsOnboarding = true
    renderAt('/client')
    expect(screen.getByText('onboarding page')).toBeInTheDocument()
  })

  it('blocks the wrong role', () => {
    auth.role = 'DEVELOPER'
    renderAt('/client', ['CLIENT'])
    expect(screen.queryByText('client page')).not.toBeInTheDocument()
    expect(screen.getByText(/this area is for client accounts/i)).toBeInTheDocument()
  })

  it('shows a retryable error when the account cannot load', () => {
    auth.error = 'Cannot reach the AiM server.'
    renderAt('/client')
    expect(screen.getByRole('alert')).toHaveTextContent(/cannot reach/i)
  })

  it('renders the page for the right role', () => {
    renderAt('/client', ['CLIENT'])
    expect(screen.getByText('client page')).toBeInTheDocument()
  })
})
