import React, { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Alert, Button, TextField } from '@mui/material'
import { useClerk } from '@clerk/react'
import { AlertCircle, ArrowRight, BadgeCheck, MailWarning, RefreshCw } from '../../components/icons'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { RoleCards } from '../../components/auth/RoleCards'
import { pages } from '../../routes/pages'
import {
  ROLE_LABEL,
  WORKSPACE_PATH,
  clearSignupRole,
  parseSelfAssignableRole,
  readSignupRole,
  type SelfAssignableRole,
} from '../../lib/roles'
import { apiErrorMessage, fieldErrors, onboardingSchema } from '../../lib/validation'
import { HeadlineField } from '../../components/profile/HeadlineField'
import { SkillsPicker } from '../../components/profile/SkillsPicker'
import './auth.css'

/**
 * UC-E01 final step, on one screen: choose how you will use AiM, confirm your
 * name, optionally add details, and land in your workspace. Everything is sent
 * in a single request, so the account and profile are created together.
 * Users who already have an AiM account are forwarded straight on.
 */
export const OnboardingPage: React.FC = () => {
  const { aimUser, clerkUser, syncOrCreateUser, signOut } = useAiMAuth()
  const clerk = useClerk()
  const navigate = useNavigate()

  // Role picked on the register page (Clerk metadata, or this tab's storage).
  // Google sign-ups that never chose start with nothing selected.
  const [role, setRole] = useState<SelfAssignableRole | null>(
    () => parseSelfAssignableRole(clerkUser?.unsafeMetadata?.['role']) ?? readSignupRole(),
  )
  const [name, setName] = useState(clerkUser?.fullName || clerkUser?.firstName || '')
  const [bio, setBio] = useState('')
  const [location, setLocation] = useState('')
  const [phone, setPhone] = useState('')
  const [skills, setSkills] = useState<string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [needsVerification, setNeedsVerification] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Download the workspace for the chosen role while the user types, so the
  // jump after submitting is instant.
  useEffect(() => {
    if (!role) return
    void pages.appShell().catch(() => undefined)
    void pages[role === 'CLIENT' ? 'client' : 'developer']().catch(() => undefined)
  }, [role])

  // Already set up (or just finished): go to the workspace.
  if (aimUser) return <Navigate to={WORKSPACE_PATH[aimUser.role]} replace />

  const email = clerkUser?.primaryEmailAddress
  const emailVerified = email?.verification?.status === 'verified'

  const chooseRole = (r: SelfAssignableRole) => {
    setRole(r)
    setNeedsVerification(false)
    setErrors(({ role: _ignored, skills: _skills, ...rest }) => rest)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setFormError(null)
    setNeedsVerification(false)

    const parsed = onboardingSchema.safeParse({
      role: role ?? undefined,
      name,
      bio,
      phone,
      location,
      skills: role === 'DEVELOPER' ? skills : [],
    })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    const data = parsed.data

    // FR-ACC-04/05: the server would refuse this too; checking here saves a round trip.
    if (data.role === 'DEVELOPER' && !emailVerified) {
      setNeedsVerification(true)
      return
    }

    setSubmitting(true)
    try {
      const user = await syncOrCreateUser({
        role: data.role,
        name: data.name,
        bio: data.bio || undefined,
        phone: data.phone || undefined,
        location: data.location || undefined,
        skills: data.role === 'DEVELOPER' && data.skills.length ? data.skills : undefined,
      })
      clearSignupRole()
      navigate(WORKSPACE_PATH[user.role], { replace: true })
      // Leave `submitting` on: this screen is being replaced.
    } catch (err) {
      setSubmitting(false)
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status === 403 && data.role === 'DEVELOPER') setNeedsVerification(true)
      else setFormError(apiErrorMessage(err, 'We could not set up your account. Please try again.'))
    }
  }

  const recheckVerification = async () => {
    await clerkUser?.reload()
    setNeedsVerification(false)
  }

  return (
    <div className="ob">
      <header className="ob-head">
        <Link to="/" className="ob-logo" aria-label="AiM home">
          <img src="/aim-icon.png" alt="" width={32} height={32} />
          <span>AiM</span>
        </Link>
        <p className="ob-account">
          <span className="ob-account__email">{email?.emailAddress ?? 'Signed in'}</span>
          <button type="button" className="ob-link" onClick={() => void signOut('/login')}>
            Not you? Sign out
          </button>
        </p>
      </header>

      <form className="ob-card" onSubmit={handleSubmit} noValidate aria-labelledby="ob-title">
        <h1 id="ob-title">Finish setting up your account</h1>
        <p className="ob-lead">
          One step. You can change any of this later from your profile.
          {emailVerified && (
            <span className="ob-verified">
              <BadgeCheck size={16} aria-hidden="true" /> Email verified
            </span>
          )}
        </p>

        {formError && (
          <Alert severity="error" icon={<AlertCircle size={22} />} className="ob-alert">
            {formError}
          </Alert>
        )}

        {needsVerification && (
          <Alert severity="info" icon={<MailWarning size={22} />} className="ob-alert">
            <strong>Verify your email to join as a developer.</strong>
            <p className="ob-alert__text">
              Open your account settings and verify <b>{email?.emailAddress}</b> with the code we send, then come back
              here. Or continue as a client now.
            </p>
            <div className="ob-alert__actions">
              <Button variant="contained" size="small" onClick={() => clerk.openUserProfile()}>
                Verify email
              </Button>
              <Button variant="outlined" size="small" startIcon={<RefreshCw size={18} />} onClick={() => void recheckVerification()}>
                I&apos;ve verified it
              </Button>
            </div>
          </Alert>
        )}

        <fieldset className="ob-section" aria-describedby={errors['role'] ? 'ob-role-error' : undefined}>
          <legend>How will you use AiM?</legend>
          <div className="ob-roles">
            <RoleCards value={role} onChange={chooseRole} />
          </div>
          {errors['role'] && (
            <p id="ob-role-error" className="ob-error" role="alert">
              {errors['role']}
            </p>
          )}
        </fieldset>

        <div className="ob-fields">
          <TextField
            id="ob-name"
            label="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={Boolean(errors['name'])}
            helperText={errors['name'] ?? 'Shown on your briefs and messages.'}
            placeholder="e.g. Ayesha Khan"
            autoComplete="name"
            required
          />
          <HeadlineField
            key={role ?? 'none'}
            id="ob-bio"
            role={role}
            label={role === 'DEVELOPER' ? 'Headline or main stack' : 'Company or project focus'}
            value={bio}
            onChange={setBio}
            error={errors['bio']}
            placeholder={role === 'DEVELOPER' ? 'e.g. React and NestJS developer' : 'e.g. A dental clinic in Lahore'}
          />
          <div className="ob-row">
            <TextField
              id="ob-city"
              label="City"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              error={Boolean(errors['location'])}
              helperText={errors['location'] ?? 'Optional'}
              placeholder="e.g. Faisalabad"
              autoComplete="address-level2"
            />
            <TextField
              id="ob-phone"
              label="Phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              error={Boolean(errors['phone'])}
              helperText={errors['phone'] ?? 'Optional. Never shown to other users.'}
              placeholder="e.g. +92 300 1234567"
              autoComplete="tel"
            />
          </div>
          {role === 'DEVELOPER' && (
            <SkillsPicker id="ob-skills" value={skills} onChange={setSkills} context={bio} error={errors['skills']} />
          )}
        </div>

        <Button
          type="submit"
          variant="contained"
          size="large"
          fullWidth
          disabled={submitting}
          endIcon={submitting ? undefined : <ArrowRight size={20} />}
          className="ob-submit"
        >
          {submitting
            ? 'Setting up your account…'
            : role
              ? `Continue as ${ROLE_LABEL[role].toLowerCase()}`
              : 'Continue'}
        </Button>
      </form>
    </div>
  )
}

export default OnboardingPage
