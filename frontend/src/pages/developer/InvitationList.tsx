import React, { useState } from 'react'
import { Button } from '@mui/material'
import { Link } from 'react-router-dom'
import { Banknote, Check, ChevronDown, Clock, Handshake, Lock, UserRound } from '../../components/icons'
import type { Invitation } from '../../services/matching.service'
import { formatMoney, formatPkr } from '../../lib/money'
import { isKnownSkill, matchSkills } from '../../components/profile/profileSuggestions'

const LABEL: Record<Invitation['status'], { text: string; tone: '' | 'navy' | 'amber' | 'green' }> = {
  INVITED: { text: 'Waiting for you', tone: 'amber' },
  ACTIVE: { text: 'Negotiating', tone: 'navy' },
  AGREED: { text: 'Agreed', tone: 'green' },
  DECLINED: { text: 'Declined', tone: '' },
  FAILED: { text: 'No agreement', tone: '' },
}

/** How far an invitation has gone: invited, negotiating, agreed. */
const STEP: Record<Invitation['status'], number> = { INVITED: 1, ACTIVE: 2, AGREED: 3, DECLINED: 1, FAILED: 2 }

const isClosed = (i: Invitation) => i.status === 'DECLINED' || i.status === 'FAILED'

const relative = (iso: string) => {
  const hrs = Math.round((Date.now() - new Date(iso).getTime()) / 3_600_000)
  if (hrs < 1) return 'less than an hour ago'
  if (hrs < 24) return `${hrs} h ago`
  const d = Math.round(hrs / 24)
  if (d < 7) return `${d} day${d > 1 ? 's' : ''} ago`
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

const money = (n: number, currency: string, prefix = true) =>
  currency === 'PKR' ? formatPkr(n, { prefix }) : formatMoney(n, currency)

const likelyPrice = (e: NonNullable<Invitation['estimate']>) => e.pointBudget ?? Math.round((e.minBudget + e.maxBudget) / 2)

/** Where a value sits between the low and high end of the estimate, 0 to 1. */
const along = (v: number, lo: number, hi: number) => (hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0.5)

// Invitations this browser has opened, so unopened ones can be marked "New".
// A per-viewer convenience only: if storage is unavailable, everything waiting reads as new.
const SEEN_KEY = 'aim.dev.seenInvitations'

function readSeen(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

function writeSeen(ids: Set<string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...ids].slice(-200)))
  } catch {
    /* private mode or blocked storage: the "New" tag just stays */
  }
}

/**
 * Every invitation in one list, ordered by what needs the developer first:
 * unopened invitations waiting for an answer, then the rest waiting,
 * negotiations, agreements, newest first within each. Rows expand to show the
 * brief and the estimate; the top one opens by itself when it is waiting.
 * Declined and failed ones sit behind a toggle.
 */
export const InvitationList: React.FC<{ invitations: Invitation[]; skills: string[] }> = ({ invitations, skills }) => {
  const [seen, setSeen] = useState(readSeen)
  // Order by what was unopened when the page loaded, so opening a row does not move it.
  const [seenAtLoad] = useState(() => new Set(seen))
  const [openId, setOpenId] = useState<string | null | undefined>(undefined)
  const [showClosed, setShowClosed] = useState(false)

  const isNew = (i: Invitation) => i.status === 'INVITED' && !seen.has(i.invitationId)
  const rank = (i: Invitation) => (i.status === 'INVITED' && !seenAtLoad.has(i.invitationId) ? 0 : 1 + STEP[i.status])
  const live = invitations
    .filter((i) => !isClosed(i))
    .sort((a, b) => rank(a) - rank(b) || +new Date(b.invitedAt) - +new Date(a.invitedAt))
  const closed = invitations.filter(isClosed).sort((a, b) => +new Date(b.invitedAt) - +new Date(a.invitedAt))

  // Until the developer picks a row, open the first one if it needs an answer.
  const auto = live[0]?.status === 'INVITED' ? live[0].invitationId : null
  const expanded = openId === undefined ? auto : openId

  const markSeen = (id: string) =>
    setSeen((prev) => {
      if (prev.has(id)) return prev
      const next = new Set(prev).add(id)
      writeSeen(next)
      return next
    })

  const toggle = (id: string) => {
    markSeen(id)
    setOpenId(expanded === id ? null : id)
  }

  const row = (inv: Invitation) => (
    <InvitationItem
      key={inv.invitationId}
      inv={inv}
      skills={skills}
      isNew={isNew(inv)}
      open={expanded === inv.invitationId}
      onToggle={() => toggle(inv.invitationId)}
      onOpenFull={() => markSeen(inv.invitationId)}
    />
  )

  return (
    <div className="wk-inv">
      {live.length > 0 ? (
        <ul className="wk-inv__list">{live.map(row)}</ul>
      ) : (
        <p className="wk-card wk-inv__none">Nothing open right now. New invitations from clients will appear here.</p>
      )}

      {closed.length > 0 && (
        <>
          <button type="button" className="wk-inv__more" aria-expanded={showClosed} onClick={() => setShowClosed((v) => !v)}>
            <ChevronDown size={18} aria-hidden="true" />
            {showClosed ? 'Hide' : 'Show'} {closed.length} closed invitation{closed.length > 1 ? 's' : ''}
          </button>
          {showClosed && <ul className="wk-inv__list">{closed.map(row)}</ul>}
        </>
      )}
    </div>
  )
}

const InvitationItem: React.FC<{
  inv: Invitation
  skills: string[]
  isNew: boolean
  open: boolean
  onToggle: () => void
  onOpenFull: () => void
}> = ({ inv, skills, isNew, open, onToggle, onOpenFull }) => {
  const p = inv.project
  const e = inv.estimate
  const label = LABEL[inv.status]
  const closed = isClosed(inv)
  const named = p.techRequirements.filter(isKnownSkill)
  const notes = p.techRequirements.filter((r) => !isKnownSkill(r))
  const hits = matchSkills(named, skills)
  const panelId = `wk-inv-${inv.invitationId}`
  const headId = `${panelId}-head`

  return (
    <li className={`wk-card wk-inv__item is-${inv.status.toLowerCase()} ${open ? 'is-open' : ''}`}>
      <button type="button" id={headId} className="wk-inv__head" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <span className="wk-inv__icon" aria-hidden="true">
          <Handshake size={20} />
        </span>
        <span className="wk-inv__title">
          <span className="wk-inv__name">
            {isNew && <span className="wk-inv__new">New</span>}
            <strong>{p.title}</strong>
          </span>
          <span className="wk-inv__meta">
            <span>
              <UserRound size={14} aria-hidden="true" /> {p.clientName}
            </span>
            <span>
              <Clock size={14} aria-hidden="true" /> Invited {relative(inv.invitedAt)}
            </span>
            {named.length > 0 && (
              <span className={hits.size ? 'is-hit' : undefined}>
                <Check size={14} aria-hidden="true" /> {hits.size} of {named.length} skills match
              </span>
            )}
          </span>
        </span>
        <span className="wk-inv__side">
          <span className={`wk-label ${label.tone ? `wk-label--${label.tone}` : ''}`}>{label.text}</span>
          {e && <span className="wk-inv__price">{money(likelyPrice(e), e.currency)}</span>}
        </span>
        <ChevronDown size={20} className="wk-inv__chev" aria-hidden="true" />
      </button>

      <div className="wk-inv__panel" id={panelId} role="region" aria-labelledby={headId} hidden={!open}>
        <div className="wk-inv__body">
          <div className="wk-inv__brief">
            {!closed && (
              <ol className="wk-steps" aria-label={`Progress: ${label.text}`}>
                {['Invited', 'Negotiating', 'Agreed'].map((s, i) => (
                  <li key={s} className={i < STEP[inv.status] ? 'is-done' : undefined}>
                    {s}
                  </li>
                ))}
              </ol>
            )}

            <p className="wk-inv__facts">
              {p.timeline ? `${p.timeline} timeline` : 'No timeline set'}
              <span className="wk-inv__sep" aria-hidden="true" />
              <Lock size={14} aria-hidden="true" /> Brief locked
            </p>
            {p.description && <p className="wk-inv__desc">{p.description}</p>}

            {p.deliverables.length > 0 && (
              <div className="wk-inv__block">
                <p className="wk-inv__label">
                  What you would build <span>{p.deliverables.length}</span>
                </p>
                <ol className="wk-inv__build">
                  {p.deliverables.slice(0, 6).map((d, i) => (
                    <li key={`${i}-${d}`}>
                      <span className="wk-inv__num" aria-hidden="true">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span>{d}</span>
                    </li>
                  ))}
                </ol>
                {p.deliverables.length > 6 && <p className="wk-muted">+{p.deliverables.length - 6} more in the brief</p>}
              </div>
            )}

            {(named.length > 0 || notes.length > 0) && (
              <div className="wk-inv__block">
                <p className="wk-inv__label">
                  {named.length > 0 ? (
                    <>
                      Skills the brief names{' '}
                      <span className={hits.size ? 'is-hit' : undefined}>
                        {hits.size} of {named.length} on your profile
                      </span>
                    </>
                  ) : (
                    'Tech notes'
                  )}
                </p>
                <ul className="wk-inv__skills" aria-label="Tech requirements">
                  {named.slice(0, 8).map((r) => (
                    <li key={r} className={hits.has(r) ? 'is-hit' : undefined}>
                      {hits.has(r) && <Check size={14} aria-label="On your profile" />}
                      {r}
                    </li>
                  ))}
                  {notes.slice(0, 4).map((r) => (
                    <li key={r} className="is-note">
                      {r}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="wk-inv__aside">
            <Estimate inv={inv} />
            <Button
              component={Link}
              to="/developer/invitations"
              variant={closed ? 'outlined' : 'contained'}
              size="large"
              fullWidth
              onClick={onOpenFull}
              endIcon={<Handshake size={18} />}
            >
              {inv.status === 'INVITED' ? 'Read and respond' : inv.status === 'ACTIVE' ? 'Open negotiation' : 'Open'}
            </Button>
          </div>
        </div>
      </div>
    </li>
  )
}

/** The AiM estimate as a quote slip: likely price, range, where the money goes, and time. */
const Estimate: React.FC<{ inv: Invitation }> = ({ inv }) => {
  const e = inv.estimate
  if (!e) {
    return (
      <div className="wk-slip">
        <p className="wk-inv__label">
          <Banknote size={16} aria-hidden="true" /> AiM estimate
        </p>
        <strong className="wk-slip__price">Not priced yet</strong>
      </div>
    )
  }
  const likely = likelyPrice(e)
  const parts = [...e.lineItems].sort((a, b) => b.cost - a.cost)
  const shown = parts.slice(0, 3)
  const other = parts.slice(3).reduce((s, li) => s + li.cost, 0)
  return (
    <div className="wk-slip">
      <p className="wk-inv__label">
        <Banknote size={16} aria-hidden="true" /> AiM estimate
      </p>
      <strong className="wk-slip__price">{money(likely, e.currency)}</strong>
      <span className="wk-slip__note">Most likely price</span>

      <div className="wk-range" role="img" aria-label={`Range ${money(e.minBudget, e.currency)} to ${money(e.maxBudget, e.currency)}`}>
        <span className="wk-range__track">
          <span className="wk-range__mark" style={{ left: `${along(likely, e.minBudget, e.maxBudget) * 100}%` }} />
        </span>
        <span className="wk-range__ends" aria-hidden="true">
          <span>{money(e.minBudget, e.currency)}</span>
          <span>{money(e.maxBudget, e.currency, false)}</span>
        </span>
      </div>

      {shown.length > 0 && parts.some((li) => li.cost > 0) && (
        <div className="wk-split">
          <span className="wk-split__bar" aria-hidden="true">
            {shown.map((li, i) => (
              <span key={li.label} className={`wk-split__seg is-${i}`} style={{ flexGrow: li.cost }} />
            ))}
            {other > 0 && <span className="wk-split__seg is-3" style={{ flexGrow: other }} />}
          </span>
          <ul className="wk-split__legend" aria-label="Where the money goes">
            {shown.map((li, i) => (
              <li key={li.label}>
                <span className={`wk-split__key is-${i}`} aria-hidden="true" />
                <span className="wk-split__name">{li.label}</span>
                <span className="wk-split__cost">{money(li.cost, e.currency, false)}</span>
              </li>
            ))}
            {other > 0 && (
              <li>
                <span className="wk-split__key is-3" aria-hidden="true" />
                <span className="wk-split__name">
                  {parts.length - 3} more part{parts.length - 3 > 1 ? 's' : ''}
                </span>
                <span className="wk-split__cost">{money(other, e.currency, false)}</span>
              </li>
            )}
          </ul>
        </div>
      )}

      {e.estimatedDaysMin && e.estimatedDaysMax ? (
        <p className="wk-slip__time">
          <Clock size={16} aria-hidden="true" /> {e.estimatedDaysMin} to {e.estimatedDaysMax} days of work
        </p>
      ) : null}
    </div>
  )
}
