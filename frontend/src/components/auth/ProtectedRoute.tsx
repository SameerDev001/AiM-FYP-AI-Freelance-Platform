import React from 'react'
import { Button } from '@mui/material'
import { Navigate, useLocation, Link } from 'react-router-dom'
import { AlertCircle, ShieldAlert, ArrowRight, RefreshCw } from '../icons'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { ROLE_LABEL, WORKSPACE_PATH, type AiMRole } from '../../lib/roles'
import { PageLoader } from '../common/PageLoader'

interface ProtectedRouteProps {
  children: React.ReactNode
  allowedRoles?: AiMRole[]
}

/**
 * FR-ACC-10: only signed-in users with a finished AiM account (and, where
 * given, the right role) can see the wrapped page.
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
  const { isSignedIn, role, isLoading, needsOnboarding, error, refetchUser, signOut } = useAiMAuth()
  const location = useLocation()

  // Usually a fraction of a second (the account is cached); no message, just reserved space.
  if (isLoading) return <PageLoader />

  if (!isSignedIn) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (error) {
    return (
      <div className="page-container" style={{ maxWidth: '560px', textAlign: 'center', padding: '4rem 1.5rem' }} role="alert">
        <AlertCircle size={36} color="var(--color-error)" style={{ margin: '0 auto 1rem' }} />
        <h2 style={{ fontSize: '1.5rem', fontWeight: 500, color: 'var(--aim-text)', marginBottom: '0.5rem' }}>
          We couldn&apos;t load your account
        </h2>
        <p style={{ color: 'var(--color-muted)', marginBottom: '1.5rem' }}>{error}</p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button variant="contained" startIcon={<RefreshCw size={20} />} onClick={() => void refetchUser()}>
            Try again
          </Button>
          <Button variant="outlined" onClick={() => void signOut('/login')}>
            Sign out
          </Button>
        </div>
        <p style={{ color: 'var(--color-muted)', fontSize: '0.85rem', marginTop: '1rem' }}>
          We&apos;ll keep retrying automatically.
        </p>
      </div>
    )
  }

  if (needsOnboarding) {
    return location.pathname === '/onboarding' ? <>{children}</> : <Navigate to="/onboarding" replace />
  }

  if (allowedRoles && role && !allowedRoles.includes(role)) {
    return (
      <div className="page-container" style={{ maxWidth: '600px', textAlign: 'center', padding: '4rem 1.5rem' }}>
        <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.15)', color: 'var(--color-error)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.5rem auto' }}>
          <ShieldAlert size={32} />
        </div>
        <h2 style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--color-primary)', marginBottom: '0.75rem' }}>
          This area is for {allowedRoles.map((r) => ROLE_LABEL[r].toLowerCase()).join(' or ')} accounts
        </h2>
        <p style={{ color: 'var(--color-muted)', lineHeight: 1.6, marginBottom: '2rem' }}>
          You&apos;re signed in as a <strong>{ROLE_LABEL[role].toLowerCase()}</strong>.
          {role !== 'ADMIN' && ' You can switch account type from your profile.'}
        </p>
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button component={Link} to={WORKSPACE_PATH[role]} variant="contained" endIcon={<ArrowRight size={20} />}>
            Go to my workspace
          </Button>
          {role !== 'ADMIN' && (
            <Button component={Link} to="/profile" variant="outlined">
              Open profile
            </Button>
          )}
        </div>
      </div>
    )
  }

  return <>{children}</>
}

export default ProtectedRoute
