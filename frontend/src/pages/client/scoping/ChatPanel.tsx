import React, { useEffect, useRef, useState } from 'react'
import { Alert, IconButton, InputBase } from '@mui/material'
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  FileText,
  Info,
  Send,
  Square,
  TrendingUp,
  Wallet,
} from '../../../components/icons'
import type { ProjectBrief, ScopingMessage } from '../../../services/scoping.service'

interface ChatPanelProps {
  messages: ScopingMessage[]
  /** "Brief updated" notes, keyed by the client message that caused them. */
  notes?: Record<string, string>
  streaming: string | null
  sending: boolean
  disabled: boolean
  error: string | null
  lockedNote: string | null
  onSend: (content: string) => void
  onStop: () => void
  /** The live brief, shown as a card in the conversation. */
  project?: ProjectBrief
  /** Show the brief card under this client message (the one the brief was last updated from). */
  snapshotAfter?: string | null
  /** Replaces the header sub-line (the guest trial cannot edit the brief). */
  subtitle?: string
  /** Replaces the "ready to lock" line in the brief card. */
  readyNote?: string
  /**
   * Show a one-line "brief updated" note instead of the full brief card. Used
   * where the full brief is already on screen next to the chat.
   */
  compactSnapshot?: boolean
}

const MAX_LEN = 4000
const PLACEHOLDER_TITLE = 'Untitled project'

/** Example openings. Clicking one puts it in the message box to edit, it is not sent. */
const STARTERS: { icon: React.ElementType; title: string; text: string }[] = [
  { icon: CalendarClock, title: 'Clinic bookings', text: 'A booking app for my clinic where patients pick a time slot' },
  { icon: Wallet, title: 'Online store', text: 'An online store for my clothing brand with card and JazzCash payments' },
  { icon: TrendingUp, title: 'Sales dashboard', text: 'A dashboard that shows my sales data from Excel sheets' },
]

/** FR-SCP-01 conversational interface, with streamed replies (NFR-PERF-02). */
export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  notes = {},
  streaming,
  sending,
  disabled,
  error,
  lockedNote,
  onSend,
  onStop,
  project,
  snapshotAfter = null,
  subtitle,
  readyNote,
  compactSnapshot = false,
}) => {
  const [draft, setDraft] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fresh = !messages.some((m) => m.role === 'USER')
  const completeness = project ? Math.round(project.completenessScore) : undefined
  const lockThreshold = project?.lockThreshold ?? 80

  // Keep the newest message in view (DOM sync, not state).
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' })
  }, [messages.length, streaming, snapshotAfter])

  const submit = () => {
    const text = draft.trim()
    if (!text || sending || disabled) return
    onSend(text)
    setDraft('')
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="sc-chat">
      <div className="sc-chat__head">
        <span className="sc-chat__avatar">
          <img src="/aim-icon.png" alt="" />
        </span>
        <div>
          <strong>Scoping assistant</strong>
          <span>
            {disabled && !lockedNote
              ? 'Offline. Use the form instead'
              : (subtitle ?? 'Asks questions and writes your brief as you answer. You can edit all of it.')}
          </span>
        </div>
        {completeness !== undefined && (
          <span
            className={`sc-chat__ring ${completeness >= lockThreshold ? 'is-ready' : ''}`}
            style={{ '--p': completeness } as React.CSSProperties}
            role="img"
            aria-label={`Brief ${completeness}% complete`}
            title={`Brief ${completeness}% complete. ${lockThreshold}% needed to lock.`}
          >
            <span className="mono">{completeness}</span>
          </span>
        )}
      </div>

      <div className="sc-chat__log" aria-live="polite">
        {messages.map((m) => (
          <React.Fragment key={m.id}>
            <Bubble role={m.role} content={m.content} aiGenerated={m.aiGenerated} />
            {m.id === snapshotAfter && project ? (
              compactSnapshot ? (
                <BriefUpdate project={project} note={notes[m.id]} />
              ) : (
                <BriefSnapshot project={project} note={notes[m.id]} readyNote={readyNote} />
              )
            ) : (
              notes[m.id] && (
                <div className="sc-note">
                  <TrendingUp size={13} /> {notes[m.id]}
                </div>
              )
            )}
          </React.Fragment>
        ))}
        {streaming !== null && <Bubble role="ASSISTANT" content={streaming} aiGenerated />}
        {sending && streaming === null && (
          <div className="sc-typing" role="status" aria-label="The assistant is thinking">
            <span />
            <span />
            <span />
            <em>Reading your answer and updating the brief...</em>
          </div>
        )}

        {fresh && !disabled && !sending && (
          <div className="sc-starters">
            <span className="sc-starters__title">Not sure how to start? Pick an example and change it to fit</span>
            <div className="sc-starters__grid">
              {STARTERS.map(({ icon: Icon, title, text }) => (
                <button
                  key={text}
                  type="button"
                  className="sc-starter"
                  onClick={() => {
                    setDraft(text)
                    inputRef.current?.focus()
                  }}
                >
                  <span className="sc-starter__icon" aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <strong>{title}</strong>
                  <span>{text}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <Alert severity="error" icon={<AlertCircle size={22} />} sx={{ mx: 2, mt: 1.5 }}>
          {error}
        </Alert>
      )}

      {lockedNote ? (
        <p className="sc-chat__locked">{lockedNote}</p>
      ) : (
        <form
          className="sc-composer"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label htmlFor="sc-message" className="sr-only">
            Message the scoping assistant
          </label>
          <InputBase
            id="sc-message"
            inputRef={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, MAX_LEN))}
            onKeyDown={onKeyDown}
            placeholder={
              disabled ? 'The assistant is unavailable. Use the form instead.' : 'Describe your project or answer the questions...'
            }
            multiline
            minRows={2}
            maxRows={8}
            disabled={disabled}
            className="sc-composer__input"
          />
          <div className="sc-composer__bar">
            <span className="sc-hint">Enter to send, Shift+Enter for a new line</span>
            {sending ? (
              <IconButton className="sc-send" onClick={onStop} aria-label="Stop the reply">
                <Square size={20} />
              </IconButton>
            ) : (
              <IconButton type="submit" className="sc-send" disabled={!draft.trim() || disabled} aria-label="Send message">
                <Send size={20} />
              </IconButton>
            )}
          </div>
        </form>
      )}
    </div>
  )
}

const Bubble: React.FC<{
  role: ScopingMessage['role']
  content: string
  aiGenerated: boolean
}> = ({ role, content, aiGenerated }) => (
  <div className={`sc-msg sc-msg--${role.toLowerCase()}`}>
    {role === 'ASSISTANT' && (
      <span className="sc-msg__avatar" aria-hidden="true">
        <img src="/aim-icon.png" alt="" />
      </span>
    )}
    <div className="sc-msg__body">
      {aiGenerated && (
        <span className="sc-ai-label" title="Written by the AiM assistant (AI-generated)">
          AiM assistant<span className="sr-only"> (AI-generated)</span>
        </span>
      )}
      {role === 'ASSISTANT' ? <RichText text={content} /> : <p>{content}</p>}
    </div>
  </div>
)

/**
 * Renders the assistant's light formatting as React elements (never raw HTML):
 * blank-line paragraphs, "- " bullet lines and **bold** words.
 */
export const RichText: React.FC<{ text: string }> = ({ text }) => {
  const blocks: React.ReactNode[] = []
  let bullets: string[] = []
  let para: string[] = []
  const flushPara = () => {
    if (para.length) blocks.push(<p key={`p${blocks.length}`}>{inline(para.join(' '))}</p>)
    para = []
  }
  const flushList = () => {
    if (bullets.length)
      blocks.push(
        <ul key={`u${blocks.length}`} className="sc-msg__list">
          {bullets.map((b, i) => (
            <li key={i}>{inline(b)}</li>
          ))}
        </ul>,
      )
    bullets = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const bullet = /^[-*•]\s+(.*)$/.exec(line) ?? /^\d+[.)]\s+(.*)$/.exec(line)
    if (bullet) {
      flushPara()
      bullets.push(bullet[1])
    } else if (!line) {
      flushPara()
      flushList()
    } else {
      flushList()
      para.push(line)
    }
  }
  flushPara()
  flushList()
  return <>{blocks}</>
}

function inline(s: string): React.ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  )
}

/**
 * One-line note under the answer the brief was last updated from, for pages
 * that already show the full brief beside the chat.
 */
const BriefUpdate: React.FC<{ project: ProjectBrief; note?: string }> = ({ project, note }) => {
  const score = Math.round(project.completenessScore)
  const parts = [
    project.deliverables.length ? `${project.deliverables.length} deliverable${project.deliverables.length === 1 ? '' : 's'}` : '',
    project.timeline ? 'timeline set' : '',
    !project.canLock && project.missingInfo.length
      ? `${project.missingInfo.length} thing${project.missingInfo.length === 1 ? '' : 's'} still needed`
      : '',
  ].filter(Boolean)
  if (!note && !parts.length) return null
  const delta = note?.match(/\(([+-]\d+)\)/)?.[1]
  return (
    <p className={`sc-update ${project.canLock ? 'is-ready' : ''}`} role="status">
      <span className="sc-update__icon" aria-hidden="true">
        {project.canLock ? <CheckCircle2 size={16} /> : <FileText size={16} />}
      </span>
      <span>
        <strong>
          Brief {project.canLock ? 'ready to lock' : 'updated'}: {score}%
          {delta && <em> ({delta})</em>}
        </strong>
        {parts.length > 0 && <span className="sc-update__parts">{parts.join(' · ')}</span>}
      </span>
    </p>
  )
}

/** The live brief, shown in the conversation under the answer it was updated from. */
const BriefSnapshot: React.FC<{ project: ProjectBrief; note?: string; readyNote?: string }> = ({ project, note, readyNote }) => {
  const hasTitle = project.title.trim() && project.title !== PLACEHOLDER_TITLE
  const empty = !hasTitle && !project.description.trim() && project.deliverables.length === 0
  if (empty) return note ? <div className="sc-note">{note}</div> : null

  const score = Math.round(project.completenessScore)
  const shown = project.deliverables.slice(0, 8)
  const more = project.deliverables.length - shown.length

  return (
    <section className="sc-snap" aria-label="Your brief so far">
      <header className="sc-snap__head">
        <span className="sc-snap__label">
          <FileText size={16} /> Your brief so far
        </span>
        <span className="sc-snap__score mono">
          {score}%{note && <em> {note.replace(/^.*\(/, '(')}</em>}
        </span>
      </header>
      <span
        className="sc-snap__meter"
        role="progressbar"
        aria-label="Brief completeness"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
      >
        <span style={{ width: `${Math.min(100, score)}%` }} />
        <i style={{ left: `${project.lockThreshold}%` }} title={`${project.lockThreshold}% needed to lock`} />
      </span>

      {hasTitle && <h3 className="sc-snap__title">{project.title}</h3>}
      {project.description.trim() && <p className="sc-snap__desc">{project.description}</p>}

      {(project.targetUsers || project.timeline || project.techRequirements.length > 0) && (
        <dl className="sc-snap__facts">
          {project.targetUsers && (
            <div>
              <dt>Who it is for</dt>
              <dd>{project.targetUsers}</dd>
            </div>
          )}
          {project.timeline && (
            <div>
              <dt>Timeline</dt>
              <dd>{project.timeline}</dd>
            </div>
          )}
          {project.techRequirements.length > 0 && (
            <div>
              <dt>Technical needs</dt>
              <dd>{project.techRequirements.join(', ')}</dd>
            </div>
          )}
        </dl>
      )}

      {shown.length > 0 && (
        <div className="sc-snap__block">
          <span className="sc-snap__sub">Deliverables ({project.deliverables.length})</span>
          <ul className="sc-snap__list">
            {shown.map((d) => (
              <li key={d}>
                <CheckCircle2 size={16} /> {d}
              </li>
            ))}
          </ul>
          {more > 0 && <span className="sc-snap__more">and {more} more in the brief panel</span>}
        </div>
      )}

      {project.canLock ? (
        <p className="sc-snap__ready">
          <CheckCircle2 size={16} /> {readyNote ?? 'Complete enough to lock. Review it in the brief panel.'}
        </p>
      ) : (
        project.missingInfo.length > 0 && (
          <div className="sc-snap__block">
            <span className="sc-snap__sub">Still needed</span>
            <ul className="sc-snap__gaps">
              {project.missingInfo.map((g) => (
                <li key={g}>
                  <Info size={16} /> {g}
                </li>
              ))}
            </ul>
          </div>
        )
      )}
    </section>
  )
}
