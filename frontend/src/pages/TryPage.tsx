import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Alert, Button } from '@mui/material'
import { AlertCircle, ArrowRight, CheckCircle2, Info, Lock, RefreshCw, Wallet } from '../components/icons'
import { ChatPanel } from './client/scoping/ChatPanel'
import { useAiMAuth } from '../hooks/useAiMAuth'
import { WORKSPACE_PATH } from '../lib/roles'
import { formatPkr } from '../lib/money'
import { clearTrial, readTrial, writeTrial, type TrialTurn } from '../lib/trialStore'
import {
  trialService,
  type TrialBrief,
  type TrialEstimate,
  type TrialEvent,
} from '../services/trial.service'
import type { ProjectBrief, ScopingMessage } from '../services/scoping.service'
import './client/scoping.css'
import './client/scoping/chat.css'
import './TryPage.css'

const DEFAULT_MAX_MESSAGES = 5

const OPENING: TrialTurn = {
  role: 'assistant',
  content:
    "Hi! I'm the AiM scoping assistant, and this is a free trial: no account needed. Tell me about the project you have in mind: what should it do, and who will use it? Plain words are perfect, and the more detail you give (features, phones or web, payments, deadline), the better.\n\nI'll build your brief as we talk, and show a rough cost in rupees once there is enough to estimate.",
}

/** Free trial of the scoping assistant: build a brief, and see a rough PKR estimate, without signing in. */
export const TryPage: React.FC = () => {
  const { isSignedIn, role } = useAiMAuth()
  const location = useLocation()
  const saved = useMemo(() => readTrial(), [])

  const [turns, setTurns] = useState<TrialTurn[]>(() => (saved?.turns.length ? saved.turns : [OPENING]))
  const [brief, setBrief] = useState<TrialBrief | null>(saved?.brief ?? null)
  const [estimate, setEstimate] = useState<TrialEstimate | null>(saved?.estimate ?? null)
  const [streaming, setStreaming] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [maxMessages, setMaxMessages] = useState(DEFAULT_MAX_MESSAGES)
  const [aiAvailable, setAiAvailable] = useState(true)
  const abortRef = useRef<AbortController | null>(null)
  const lastScore = useRef(saved?.brief?.completenessScore ?? 0)
  const autoSent = useRef(false)

  useEffect(() => {
    trialService
      .status()
      .then((s) => {
        setMaxMessages(s.maxMessages)
        setAiAvailable(s.aiAvailable)
      })
      .catch(() => undefined) // keep the defaults; sending will report a real problem
  }, [])

  const used = turns.filter((t) => t.role === 'user').length
  const remaining = Math.max(0, maxMessages - used)
  const finished = remaining === 0 && !sending

  const messages: ScopingMessage[] = useMemo(
    () =>
      turns.map((t, i) => ({
        id: `t${i}`,
        role: t.role === 'user' ? 'USER' : 'ASSISTANT',
        content: t.content,
        createdAt: '',
        aiGenerated: t.role === 'assistant',
      })),
    [turns],
  )
  const lastUserId = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i--) if (turns[i].role === 'user') return `t${i}`
    return null
  }, [turns])

  // The brief card in the chat uses the signed-in brief shape; fill in what a guest does not have.
  const project: ProjectBrief | undefined = useMemo(() => {
    if (!brief) return undefined
    const now = new Date().toISOString()
    return {
      ...brief,
      id: 'trial',
      scopingMode: 'AI',
      status: 'DRAFT',
      isFrozen: false,
      briefHash: null,
      lockedAt: null,
      createdAt: now,
      updatedAt: now,
      canLock: brief.completenessScore >= brief.lockThreshold,
    }
  }, [brief])

  const send = async (content: string) => {
    if (sending || remaining === 0) return
    setError(null)
    setSending(true)
    setStreaming(null)
    const outgoing: TrialTurn[] = [...turns, { role: 'user', content }]
    const userId = `t${outgoing.length - 1}`
    setTurns(outgoing)
    writeTrial(outgoing, { brief, estimate })

    const abort = new AbortController()
    abortRef.current = abort
    let history = outgoing
    let nextBrief = brief
    let nextEstimate = estimate
    let replied = false
    try {
      await trialService.send(
        outgoing,
        (e: TrialEvent) => {
          switch (e.event) {
            case 'brief': {
              const delta = Math.round(e.data.completenessScore - lastScore.current)
              lastScore.current = e.data.completenessScore
              nextBrief = e.data
              setBrief(e.data)
              if (delta !== 0) {
                setNotes((n) => ({
                  ...n,
                  [userId]: `Brief updated: ${Math.round(e.data.completenessScore)}% (${delta > 0 ? '+' : ''}${delta})`,
                }))
              }
              break
            }
            case 'delta':
              setStreaming((s) => (s ?? '') + e.data.text)
              break
            case 'done':
              replied = true
              history = [...outgoing, { role: 'assistant', content: e.data.content }]
              setStreaming(null)
              setTurns(history)
              break
            case 'estimate':
              nextEstimate = e.data
              setEstimate(e.data)
              break
            case 'fallback':
              setError(e.data.message)
              break
            case 'error':
              setError(e.data.message)
              break
          }
        },
        abort.signal,
      )
    } catch (err) {
      if (!abort.signal.aborted) setError((err as Error).message || 'Your message could not be sent.')
    } finally {
      if (!replied && !abort.signal.aborted) {
        // No answer came back: take the message out so it does not use up a free message.
        history = turns
        setTurns(turns)
      }
      writeTrial(history, { brief: nextBrief, estimate: nextEstimate })
      setSending(false)
      setStreaming(null)
      abortRef.current = null
    }
  }

  // Coming from the landing page search: send what the visitor typed there, once.
  useEffect(() => {
    const query = (location.state as { query?: string } | null)?.query?.trim()
    if (!query || autoSent.current || used > 0 || !aiAvailable) return
    autoSent.current = true
    void send(query.slice(0, 2000))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startOver = () => {
    abortRef.current?.abort()
    clearTrial()
    setTurns([OPENING])
    setBrief(null)
    setEstimate(null)
    setNotes({})
    setError(null)
    setStreaming(null)
    setSending(false)
    lastScore.current = 0
  }

  // Signed-in people have the full version.
  if (isSignedIn && role) return <Navigate to={WORKSPACE_PATH[role]} replace />

  const ready = Boolean(brief && brief.completenessScore >= brief.lockThreshold)

  return (
    <div className="sc-page sc-page--wide try">
      <header className="try-head">
        <div>
          <h1>Try the brief builder, free</h1>
          <p>Describe your project and the assistant writes your brief as you chat. No account needed.</p>
        </div>
        <div className="try-meter" aria-label="Free messages">
          <strong>
            {remaining} of {maxMessages} free messages left
          </strong>
          <span className="try-meter__bar" role="progressbar" aria-valuemin={0} aria-valuemax={maxMessages} aria-valuenow={remaining} aria-label="Free messages left">
            <span style={{ width: `${(remaining / maxMessages) * 100}%` }} />
          </span>
          {used > 0 && (
            <button type="button" className="try-link" onClick={startOver}>
              <RefreshCw size={14} /> Start over
            </button>
          )}
        </div>
      </header>

      {!aiAvailable && (
        <Alert severity="info" icon={<AlertCircle size={22} />} sx={{ mb: 2 }}>
          The AI assistant is not available right now. Please try again later.
        </Alert>
      )}

      <div className="sc-workspace">
        <section className="sc-col sc-col--chat" aria-label="Free trial conversation">
          <ChatPanel
            messages={messages}
            notes={notes}
            streaming={streaming}
            sending={sending}
            disabled={!aiAvailable || finished}
            error={error}
            lockedNote={
              finished ? 'You have used your free messages. Create a free account to keep going: your brief comes with you.' : null
            }
            onSend={send}
            onStop={() => abortRef.current?.abort()}
            project={project}
            snapshotAfter={sending ? null : brief ? lastUserId : null}
            subtitle="Free trial. Asks questions and writes your brief as you answer."
            readyNote="Complete enough to save. Create a free account to review and lock it."
          />
        </section>

        <aside className="sc-col sc-col--brief try-side" aria-label="Estimate and next steps">
          <section className="try-card" aria-labelledby="try-estimate">
            <h2 id="try-estimate">
              <Wallet size={20} /> Rough cost estimate
            </h2>
            {estimate ? (
              <>
                <p className="try-price mono">
                  {formatPkr(estimate.minBudget)} to {formatPkr(estimate.maxBudget, { prefix: false })}
                </p>
                <dl className="try-facts">
                  <div>
                    <dt>Most likely</dt>
                    <dd className="mono">about {formatPkr(estimate.pointBudget)}</dd>
                  </div>
                  <div>
                    <dt>Duration</dt>
                    <dd className="mono">
                      {estimate.estimatedDaysMin} to {estimate.estimatedDaysMax} days
                    </dd>
                  </div>
                </dl>
                <p className="try-note">
                  From AiM&apos;s own pricing model, rounded. It is a starting point, not a quote. Lock a brief in your account for the
                  cost of each deliverable.
                </p>
              </>
            ) : (
              <p className="try-empty">
                Your estimate appears here once your brief has a title and at least two things to build.
              </p>
            )}
          </section>

          <section className={`try-card try-save ${ready || finished ? 'is-ready' : ''}`} aria-labelledby="try-save">
            <h2 id="try-save">
              {ready || finished ? <CheckCircle2 size={20} /> : <Lock size={20} />} Keep your brief
            </h2>
            <p>
              {used === 0
                ? 'Your brief is kept in this browser while you chat. Create a free account any time to turn it into a project you can edit, lock and price in full.'
                : 'Create a free account and this brief, with the whole conversation, becomes a project in your dashboard. You can then edit it, lock it and get the full cost breakdown.'}
            </p>
            <div className="try-actions">
              <Button component={Link} to="/register?as=client" variant="contained" size="large" endIcon={<ArrowRight size={20} />}>
                Create a free account
              </Button>
              <Button component={Link} to="/login" variant="outlined" size="large">
                Sign in
              </Button>
            </div>
            <p className="try-privacy">
              <Info size={14} /> Nothing is stored on our servers until you sign up. Your messages are processed by our AI provider to
              write the brief.
            </p>
          </section>
        </aside>
      </div>
    </div>
  )
}

export default TryPage
