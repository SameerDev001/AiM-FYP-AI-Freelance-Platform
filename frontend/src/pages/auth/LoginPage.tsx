import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useClerk, useSignIn } from '@clerk/react'
import { Alert, Box, Button, TextField } from '@mui/material'
import { AlertCircle, Clock } from '../../components/icons'
import { SocialAuth } from '../../components/auth/SocialAuth'
import { AuthSplit } from '../../components/auth/AuthSplit'
import { OrDivider, PasswordField } from '../../components/auth/authFields'
import { clerkMessage } from '../../lib/clerkError'
import './auth.css'

/**
 * FR-ACC-06: sign in with email + password, or with the Google / GitHub
 * account used at registration. After sign-in, /onboarding forwards existing
 * users to their dashboard and first-time users to the details form.
 */
export const LoginPage: React.FC = () => {
  const [params] = useSearchParams()
  const idle = params.get('reason') === 'idle'
  const { signIn } = useSignIn()
  const clerk = useClerk()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter the email address you signed up with.')
    if (!password) return setError('Enter your password.')

    setBusy(true)
    try {
      const { error: err } = await signIn.password({ emailAddress: email.trim(), password })
      if (err) throw err
      if (signIn.status === 'complete') {
        const { error: finErr } = await signIn.finalize({ navigate: () => navigate('/onboarding', { replace: true }) })
        if (finErr) throw finErr
        return
      }
      // Extra checks (second factor, new-device code) are handled by Clerk's own screen.
      setError('This account needs an extra verification step. Use "Forgot password?" or sign in with Google or GitHub.')
    } catch (err) {
      setError(clerkMessage(err, 'Email or password is incorrect.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthSplit title="Welcome back" subtitle="Sign in to continue to your workspace.">
      {idle && (
        <Alert severity="info" icon={<Clock size={22} />} sx={{ mb: 2 }}>
          You were signed out after a period of inactivity. Sign in again to continue.
        </Alert>
      )}

      <Box component="form" onSubmit={submit} noValidate sx={{ display: 'grid', gap: 2.5 }}>
        {error && (
          <Alert severity="error" icon={<AlertCircle size={22} />}>
            {error}
          </Alert>
        )}
        <TextField
          id="login-email"
          label="Email address"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          autoFocus
        />
        <div>
          <PasswordField
            id="login-password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
          />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 0.5 }}>
            <Button variant="text" size="small" onClick={() => clerk.openSignIn({ fallbackRedirectUrl: '/onboarding' })}>
              Forgot password?
            </Button>
          </Box>
        </div>
        <Button type="submit" variant="contained" size="large" fullWidth disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </Box>

      <OrDivider label="or continue with" />
      <SocialAuth verb="Continue" />

      <p className="ax-switch">
        Don&apos;t have an account? <Link to="/register">Sign up</Link>
      </p>
    </AuthSplit>
  )
}
