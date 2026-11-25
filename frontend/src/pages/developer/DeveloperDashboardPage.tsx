import React, { useState } from 'react'
import { Alert, Button, Switch } from '@mui/material'
import { Link } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, BadgeCheck, Circle, Handshake, Lock, MailCheck, Search } from '../../components/icons'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { authService } from '../../services/auth.service'
import { matchingService, type Invitation } from '../../services/matching.service'
import { apiErrorMessage } from '../../lib/validation'
import { formatPkr } from '../../lib/money'
import { WorkspaceHead } from '../../components/workspace/WorkspaceHead'
import { rise } from '../../components/workspace/workspace'
import { InvitationList } from './InvitationList'
import { ProfilePreview } from './ProfilePreview'
import '../workspace.css'

/** Invitations needing attention first, then the newest. */
const ORDER: Record<Invitation['status'], number> = { INVITED: 0, ACTIVE: 1, AGREED: 2, DECLINED: 3, FAILED: 4 }

/** Developer workspace: invitations from clients, availability, and how clients see the profile. */
export const DeveloperDashboardPage: React.FC = () => {
  const { aimUser, refetchUser } = useAiMAuth()
  const { getToken } = useAuth()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const profile = aimUser?.profile
  const available = profile?.available ?? true
  const skills = profile?.skills ?? []

  const invitations = useQuery({
    queryKey: ['matching', 'invitations'],
    queryFn: async () => {
      const t = await getToken()
      if (!t) throw new Error('Your session has expired. Please sign in again.')
      return matchingService.invitations(t)
    },
  })
  const all = [...(invitations.data ?? [])].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || +new Date(b.invitedAt) - +new Date(a.invitedAt),
  )
  const count = (s: Invitation['status']) => all.filter((i) => i.status === s).length
  const pending = count('INVITED')
  const open = all.filter((i) => i.status === 'INVITED' || i.status === 'ACTIVE')
  const openValue = open
    .filter((i) => i.estimate?.currency === 'PKR')
    .reduce((sum, i) => sum + (i.estimate!.pointBudget ?? (i.estimate!.minBudget + i.estimate!.maxBudget) / 2), 0)

  const setAvailable = async (value: boolean) => {
    setSaveError(null)
    setSaving(true)
    try {
      const t = await getToken()
      if (!t) throw new Error('Your session has expired. Please sign in again.')
      await authService.updateProfile({ available: value }, t)
      await refetchUser()
    } catch (err) {
      setSaveError(apiErrorMessage(err, 'Could not update your availability.'))
    } finally {
      setSaving(false)
    }
  }

  // UC-04 eligibility: the rules matching actually applies, then details that help clients choose.
  const required = [
    { label: 'Email verified', done: Boolean(aimUser?.isVerified), fix: 'Verify' },
    { label: 'Skills on your profile', done: skills.length > 0, fix: 'Add skills' },
    { label: 'Open to new work', done: available, fix: null },
  ]
  const helpful = [
    { label: 'Headline', done: Boolean(profile?.bio?.trim()), fix: 'Add' },
    { label: 'At least 3 skills', done: skills.length >= 3, fix: 'Add' },
    { label: 'Profile picture', done: Boolean(profile?.avatarUrl), fix: 'Add' },
    { label: 'City', done: Boolean(profile?.location?.trim()), fix: 'Add' },
  ]
  const eligible = required.every((r) => r.done)
  const doneCount = [...required, ...helpful].filter((c) => c.done).length
  const total = required.length + helpful.length

  const status = eligible
    ? { ok: true, text: pending ? `${pending} invitation${pending > 1 ? 's' : ''} waiting for your answer` : 'You can appear in client shortlists' }
    : { ok: false, text: !aimUser?.isVerified ? 'Verify your email to appear in client shortlists' : skills.length === 0 ? 'Add skills to appear in client shortlists' : 'Hidden from shortlists while you are not taking new work' }

  const availability = (
    <div className="wk-card wk-avail">
      <span className="wk-avail__text">
        <strong id="wk-avail-label">{available ? 'Open to new work' : 'Not taking new work'}</strong>
        <span>{available ? 'Clients can shortlist you' : 'Hidden from shortlists'}</span>
      </span>
      <Switch
        checked={available}
        disabled={saving}
        onChange={(e) => void setAvailable(e.target.checked)}
        slotProps={{ input: { 'aria-labelledby': 'wk-avail-label' } }}
      />
    </div>
  )

  const stats = [
    { label: 'Waiting for you', value: String(pending), note: pending ? 'Answer to open a negotiation' : 'Nothing to answer', tone: pending ? 'amber' : '' },
    { label: 'Negotiating', value: String(count('ACTIVE')), note: 'Price talks in progress', tone: count('ACTIVE') ? 'navy' : '' },
    { label: 'Agreed', value: String(count('AGREED')), note: 'Projects you agreed on', tone: count('AGREED') ? 'green' : '' },
    {
      label: 'Open work value',
      value: openValue ? formatPkr(Math.round(openValue / 1000) * 1000) : 'None yet',
      note: 'AiM estimates of open invitations',
      tone: openValue ? 'navy' : '',
      wide: true,
    },
  ]

  return (
    <div className="wk">
      <WorkspaceHead id="db-welcome" name={profile?.name} status={status} actions={availability} />
      {saveError && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {saveError}
        </Alert>
      )}

      {invitations.isError ? (
        <Alert
          severity="error"
          sx={{ mt: 3 }}
          action={
            <Button color="inherit" size="small" onClick={() => void invitations.refetch()}>
              Try again
            </Button>
          }
        >
          {apiErrorMessage(invitations.error, 'Could not load invitations.')}
        </Alert>
      ) : (
        <>
          <section {...rise(1, 'wk-card wk-stats')} aria-label="Your invitations at a glance">
            {stats.map((s) => (
              <Link
                key={s.label}
                to="/developer/invitations"
                className={`wk-stat ${s.tone ? `wk-stat--${s.tone}` : ''} ${s.wide ? 'is-money' : ''}`}
                aria-busy={invitations.isLoading}
              >
                <span className="wk-stat__label">
                  <span className="wk-stat__dot" aria-hidden="true" />
                  {s.label}
                </span>
                <strong className="wk-stat__value">{invitations.isLoading ? ' ' : s.value}</strong>
                <span className="wk-stat__note">{s.note}</span>
              </Link>
            ))}
          </section>
        </>
      )}

      <div className="wk-dev wk-section">
        <section aria-labelledby="wk-inv-title" {...rise(2)}>
          {invitations.isLoading ? (
            <p className="wk-muted">Loading invitations</p>
          ) : all.length > 0 ? (
            <>
              <div className="wk-section__head">
                <h2 id="wk-inv-title">Invitations</h2>
                <Link to="/developer/invitations" className="wk-link">
                  All invitations <ArrowRight size={16} />
                </Link>
              </div>
              <InvitationList invitations={all} skills={skills} />
            </>
          ) : (
            <HowItWorks eligible={eligible} hasInvites={all.length > 0} />
          )}
        </section>

        <aside className="wk-side" aria-label="Your matching profile">
          <div {...rise(4)}>
            <ProfilePreview
              name={profile?.name}
              headline={profile?.bio}
              avatarUrl={profile?.avatarUrl}
              location={profile?.location}
              rating={profile?.ratingAvg}
              skills={skills}
              verified={Boolean(aimUser?.isVerified)}
              available={available}
            />
          </div>

          <section {...rise(5, 'wk-card wk-card__pad')} aria-labelledby="wk-check-title">
            <div className="wk-check__head">
              <Ring done={doneCount} total={total} />
              <div>
                <h2 id="wk-check-title">Profile checklist</h2>
                <p className="wk-muted" style={{ marginTop: 2 }}>
                  {doneCount === total
                    ? 'Everything is filled in.'
                    : eligible
                      ? 'You appear in shortlists. The rest helps clients choose you.'
                      : 'The first three are needed to appear in shortlists.'}
                </p>
              </div>
            </div>
            <p className="wk-check__group">Needed to appear</p>
            <Checklist items={required} />
            <p className="wk-check__group">Helps clients choose you</p>
            <Checklist items={helpful} />
          </section>
        </aside>
      </div>
    </div>
  )
}

/** Shown when there is nothing else to list: what happens before an invitation arrives. */
const HowItWorks: React.FC<{ eligible: boolean; hasInvites: boolean }> = ({ eligible, hasInvites }) => (
  <div className="wk-card wk-how">
    <div className="wk-card__head">
      <h2 id="wk-inv-title" className="wk-side-title">
        {hasInvites ? 'How invitations reach you' : 'No invitations yet'}
      </h2>
      <MailCheck size={22} aria-hidden="true" />
    </div>
    <p className="wk-muted" style={{ marginTop: 6, lineHeight: 1.55 }}>
      {eligible
        ? 'You are visible to clients now. This is what happens next.'
        : 'Finish the checklist on the right so clients can find you. Then this is what happens.'}
    </p>
    <ol className="wk-how__steps">
      <li>
        <span className="wk-how__icon" aria-hidden="true">
          <Lock size={18} />
        </span>
        <span>
          <b>A client locks a brief</b>
          The scope is fixed and priced in PKR before anyone is invited.
        </span>
      </li>
      <li>
        <span className="wk-how__icon" aria-hidden="true">
          <Search size={18} />
        </span>
        <span>
          <b>Matching ranks developers</b>
          Your skills are compared with what the brief needs.
        </span>
      </li>
      <li>
        <span className="wk-how__icon" aria-hidden="true">
          <Handshake size={18} />
        </span>
        <span>
          <b>You get an invitation</b>
          Read the brief and estimate, then accept to negotiate the price.
        </span>
      </li>
    </ol>
  </div>
)

const Checklist: React.FC<{ items: { label: string; done: boolean; fix: string | null }[] }> = ({ items }) => (
  <ul className="wk-rules">
    {items.map((r) => (
      <li key={r.label} className={r.done ? 'is-met' : undefined}>
        {r.done ? <BadgeCheck size={20} aria-label="Done" /> : <Circle size={20} aria-label="Not yet" />}
        <span>{r.label}</span>
        {!r.done && r.fix ? (
          <Link to="/profile" className="wk-link">
            {r.fix}
          </Link>
        ) : (
          <span />
        )}
      </li>
    ))}
  </ul>
)

/** Circular progress for the checklist. */
const Ring: React.FC<{ done: number; total: number }> = ({ done, total }) => {
  const r = 24
  const c = 2 * Math.PI * r
  const full = done === total
  return (
    <span
      className={`wk-ring ${full ? 'is-full' : ''}`}
      role="progressbar"
      aria-label="Profile checklist"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <svg viewBox="0 0 60 60" width="60" height="60" aria-hidden="true">
        <circle cx="30" cy="30" r={r} className="wk-ring__track" />
        <circle
          cx="30"
          cy="30"
          r={r}
          className="wk-ring__fill"
          strokeDasharray={c}
          style={{ '--off': c * (1 - done / total), '--c': c } as React.CSSProperties}
        />
      </svg>
      <span className="wk-ring__text">
        {done}/{total}
      </span>
    </span>
  )
}
