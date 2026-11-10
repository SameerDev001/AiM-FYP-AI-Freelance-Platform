import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useSignUp } from '@clerk/react'
import { Alert, Box, Button, TextField } from '@mui/material'
import { AlertCircle, ArrowLeft, ArrowRight, Mail } from '../../components/icons'
import { RoleCards } from '../../components/auth/RoleCards'
import { SocialAuth } from '../../components/auth/SocialAuth'
import { AuthSplit } from '../../components/auth/AuthSplit'
import { OrDivider, PasswordField } from '../../components/auth/authFields'
import { clerkMessage } from '../../lib/clerkError'
import {
  ROLE_LABEL,
  parseSelfAssignableRole,
  readSignupRole,
  rememberSignupRole,
  type SelfAssignableRole,
} from '../../lib/roles'
import './auth.css'

type Step = 'role' | 'details' | 'verify'

const STEP_LABELS = ['Account type', 'Your details', 'Verify email']

/**
 * FR-ACC-01/02: register as a Client or Developer, with email + password
 * (verified with a 6-digit code) or with Google / GitHub. The chosen role is
 * sent to Clerk as unsafeMetadata and remembered for onboarding, where the
 * user adds the rest of their AiM details.
 */
export const RegisterPage: React.FC = () => {
  const [params] = useSearchParams()
  const fromLink = parseSelfAssignableRole(params.get('as'))
  const { signUp } = useSignUp()
  const navigate = useNavigate()

  const [role, setRole] = useState<SelfAssignableRole | null>(() => fromLink ?? readSignupRole())
  const [step, setStep] = useState<Step>(fromLink ? 'details' : 'role')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [code, setCode] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resent, setResent] = useState(false)

  const choose = (r: SelfAssignableRole) => {
    setRole(r)
    rememberSignupRole(r)
  }

  const createAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const next: Record<string, string> = {}
    if (fullName.trim().length < 2) next['fullName'] = 'Enter your full name.'
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next['email'] = 'Enter a valid email address.'
    if (password.length < 8) next['password'] = 'Use at least 8 characters.'
    if (confirm !== password) next['confirm'] = "Passwords don't match."
    setErrors(next)
    if (Object.keys(next).length || !role) return

    const [firstName, ...rest] = fullName.trim().split(/\s+/)
    setBusy(true)
    try {
      const { error: err } = await signUp.password({
        emailAddress: email.trim(),
        password,
        firstName,
        lastName: rest.join(' ') || undefined,
        unsafeMetadata: { role },
      })
      if (err) throw err
      const { error: sendErr } = await signUp.verifications.sendEmailCode()
      if (sendErr) throw sendErr
      setStep('verify')
    } catch (err) {
      setFormError(clerkMessage(err, 'Could not create your account. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  const verify = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!/^\d{6}$/.test(code.trim())) return setErrors({ code: 'Enter the 6-digit code from the email.' })
    setErrors({})
    setBusy(true)
    try {
      const { error: err } = await signUp.verifications.verifyEmailCode({ code: code.trim() })
      if (err) throw err
      if (signUp.status !== 'complete') throw new Error('Your account needs another step. Please try again.')
      const { error: finErr } = await signUp.finalize({ navigate: () => navigate('/onboarding', { replace: true }) })
      if (finErr) throw finErr
    } catch (err) {
      setFormError(clerkMessage(err, 'That code did not work. Check it and try again.'))
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    setFormError(null)
    const { error: err } = await signUp.verifications.sendEmailCode()
    if (err) setFormError(clerkMessage(err, 'Could not send a new code.'))
    else setResent(true)
  }

  const errorAlert = formError && (
    <Alert severity="error" icon={<AlertCircle size={22} />}>
      {formError}
    </Alert>
  )

  // Step 1: account type
  if (step === 'role' || !role) {
    return (
      <AuthSplit title="Create your account" subtitle="First, how do you want to use AiM?" steps={{ labels: STEP_LABELS, current: 0 }}>
        <div className="ax-roles">
          <RoleCards value={role} onChange={choose} />
        </div>
        <Button
          variant="contained"
          size="large"
          fullWidth
          disabled={!role}
          endIcon={<ArrowRight size={20} />}
          onClick={() => role && setStep('details')}
          sx={{ mt: 3 }}
        >
          Continue{role ? ` as ${ROLE_LABEL[role]}` : ''}
        </Button>
        <p className="ax-switch">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </AuthSplit>
    )
  }

  // Step 3: email code
  if (step === 'verify') {
    return (
      <AuthSplit
        steps={{ labels: STEP_LABELS, current: 2 }}
        title="Check your email"
        subtitle={
          <>
            We sent a 6-digit code to <strong>{email.trim()}</strong>. Enter it to finish creating your account.
          </>
        }
      >
        <Box component="form" onSubmit={verify} noValidate sx={{ display: 'grid', gap: 2.5 }}>
          {errorAlert}
          {resent && <Alert severity="success">A new code is on its way.</Alert>}
          <TextField
            id="signup-code"
            label="Verification code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            error={Boolean(errors['code'])}
            helperText={errors['code']}
            autoComplete="one-time-code"
            autoFocus
            slotProps={{
              htmlInput: { inputMode: 'numeric', style: { letterSpacing: '0.4em', fontSize: '1.25rem' } },
              input: { startAdornment: <Mail size={22} style={{ marginRight: 10, flex: 'none' }} /> },
            }}
          />
          <Button type="submit" variant="contained" size="large" fullWidth disabled={busy}>
            {busy ? 'Verifying…' : 'Verify and continue'}
          </Button>
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 2 }}>
          <Button variant="text" startIcon={<ArrowLeft size={18} />} onClick={() => setStep('details')}>
            Change email
          </Button>
          <Button variant="text" onClick={() => void resend()}>
            Send a new code
          </Button>
        </Box>
      </AuthSplit>
    )
  }

  // Step 2: details
  return (
    <AuthSplit
      steps={{ labels: STEP_LABELS, current: 1 }}
      title="Create your account"
      subtitle={`Start with your login details. You're signing up as a ${ROLE_LABEL[role].toLowerCase()}.`}
      top={
        <Button variant="text" size="small" startIcon={<ArrowLeft size={18} />} onClick={() => setStep('role')} sx={{ mb: 1, ml: -1.5 }}>
          Change account type
        </Button>
      }
    >
      <Box component="form" onSubmit={createAccount} noValidate sx={{ display: 'grid', gap: 2.5 }}>
        {errorAlert}
        <TextField
          id="signup-name"
          label="Full name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          error={Boolean(errors['fullName'])}
          helperText={errors['fullName']}
          placeholder="e.g. Ayesha Khan"
          autoComplete="name"
          autoFocus
        />
        <TextField
          id="signup-email"
          label="Email address"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={Boolean(errors['email'])}
          helperText={errors['email']}
          placeholder="you@example.com"
          autoComplete="email"
        />
        <div className="ax-row">
          <PasswordField
            id="signup-password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={Boolean(errors['password'])}
            helperText={errors['password'] ?? 'Min. 8 characters'}
            autoComplete="new-password"
          />
          <PasswordField
            id="signup-confirm"
            label="Confirm password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={Boolean(errors['confirm'])}
            helperText={errors['confirm']}
            autoComplete="new-password"
          />
        </div>
        {/* Clerk's bot protection renders here when it is enabled. */}
        <div id="clerk-captcha" />
        <Button type="submit" variant="contained" size="large" fullWidth disabled={busy}>
          {busy ? 'Creating your account…' : 'Continue'}
        </Button>
      </Box>

      <OrDivider label="or continue with" />
      <SocialAuth verb="Sign up" />

      <p className="ax-switch">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthSplit>
  )
}
