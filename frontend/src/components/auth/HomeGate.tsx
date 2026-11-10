import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { WORKSPACE_PATH } from '../../lib/roles'
import { Home } from '../../pages/Home'
import { PageLoader } from '../common/PageLoader'

/**
 * The app has two faces: signed-out visitors get the marketing page, and
 * signed-in users never see it again. They land on their dashboard (or finish
 * their details first if the account is new).
 */
export const HomeGate: React.FC = () => {
  const { isLoading, isSignedIn, role, needsOnboarding } = useAiMAuth()

  if (isSignedIn) {
    if (role) return <Navigate to={WORKSPACE_PATH[role]} replace />
    if (needsOnboarding) return <Navigate to="/onboarding" replace />
    if (isLoading) return <PageLoader />
  }
  return <Home />
}

/** Login and register are for visitors only; signed-in users go to their dashboard. */
export const GuestOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isSignedIn, role } = useAiMAuth()
  if (isSignedIn) return <Navigate to={role ? WORKSPACE_PATH[role] : '/onboarding'} replace />
  return <>{children}</>
}
