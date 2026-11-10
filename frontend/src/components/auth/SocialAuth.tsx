import React, { useEffect, useState } from 'react'
import { useSignIn } from '@clerk/react'
import { Alert, Button } from '@mui/material'
import { AlertCircle } from '../icons'
import { pages } from '../../routes/pages'

type Provider = 'oauth_google' | 'oauth_github'

const GoogleMark = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.17 3.57-8.81Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.95H1.27v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29v-3.1H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4-3.1Z" />
    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.43-3.43A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.27 6.61l4 3.1C6.22 6.88 8.87 4.77 12 4.77Z" />
  </svg>
)

const GitHubMark = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
    <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57v-2.03c-3.34.73-4.04-1.6-4.04-1.6-.55-1.4-1.34-1.77-1.34-1.77-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.6-2.67-.31-5.47-1.34-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.6-2.8 5.62-5.48 5.92.42.37.81 1.1.81 2.22v3.29c0 .32.21.7.82.58A12 12 0 0 0 12 .3Z" />
  </svg>
)

const PROVIDERS: { id: Provider; label: string; Mark: React.FC }[] = [
  { id: 'oauth_google', label: 'Google', Mark: GoogleMark },
  { id: 'oauth_github', label: 'GitHub', Mark: GitHubMark },
]

/**
 * Account access with Google or GitHub only. Users never create a password
 * on AiM; the provider vouches for the email, so it arrives verified. New
 * accounts are transferred to sign-up by Clerk and finish at /onboarding,
 * where the user adds their AiM details.
 */
export const SocialAuth: React.FC<{ verb?: 'Continue' | 'Sign up' | 'Sign in' }> = ({ verb = 'Continue' }) => {
  const { signIn } = useSignIn()
  const [pending, setPending] = useState<Provider | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Download the pages the Google round trip needs before the user clicks, so the
  // return from Google does not wait on code splitting as well as on the network.
  const warm = () => {
    void pages.ssoCallback().catch(() => undefined)
    void pages.onboarding().catch(() => undefined)
  }
  useEffect(warm, [])

  const start = async (strategy: Provider) => {
    setError(null)
    setPending(strategy)
    try {
      const { error: err } = await signIn.sso({
        strategy,
        redirectUrl: '/onboarding',
        redirectCallbackUrl: '/sso-callback',
      })
      if (err) throw err
    } catch (e) {
      setPending(null)
      setError((e as { message?: string })?.message || 'Could not reach the sign-in provider. Please try again.')
    }
  }

  return (
    <div className="au-social">
      {PROVIDERS.map(({ id, label, Mark }) => (
        <Button
          key={id}
          variant="outlined"
          size="large"
          fullWidth
          className="au-social__btn"
          startIcon={<Mark />}
          onPointerEnter={warm}
          onFocus={warm}
          onClick={() => void start(id)}
          disabled={pending !== null}
        >
          {pending === id ? `Opening ${label}…` : `${verb} with ${label}`}
        </Button>
      ))}
      {error && (
        <Alert severity="error" icon={<AlertCircle size={20} />}>
          {error}
        </Alert>
      )}
    </div>
  )
}
