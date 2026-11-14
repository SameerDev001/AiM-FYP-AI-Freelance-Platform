import React, { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button } from '@mui/material'
import { AlertCircle, ArrowLeft, Bot, Check } from '../../../components/icons'
import {
  scopingService,
  type ProjectBrief,
  type ScopingMessage,
  type StreamEvent,
} from '../../../services/scoping.service'
import { apiErrorMessage } from '../../../lib/validation'
import { ChatPanel } from './ChatPanel'
import { BriefPanel } from './BriefPanel'
import { BriefForm } from './BriefForm'
import { SkeletonGrid } from '../../../components/common/Skeleton'
import '../scoping.css'
import './chat.css'
import './workspace.css'

/** UC-02 Interactive AI Project Scoping workspace. */
export const ScopingPage: React.FC = () => {
  const { id = '' } = useParams()
  const { getToken } = useAuth()

  const query = useQuery({
    queryKey: ['scoping', 'project', id],
    queryFn: async () => {
      const t = await getToken()
      if (!t) throw new Error('Your session has expired. Please sign in again.')
      return scopingService.get(id, t)
    },
    // The workspace keeps its own live state once loaded.
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  })

  if (query.isLoading) {
    return (
      <div className="sc-page sc-page--wide">
        <SkeletonGrid count={2} columns={2} label="Loading your project" />
      </div>
    )
  }
  if (query.isError || !query.data) {
    return (
      <div className="sc-page">
        <Alert severity="error" icon={<AlertCircle size={22} />} sx={{ mb: 2 }}>
          {apiErrorMessage(query.error, 'This project could not be loaded.')}
        </Alert>
        <Button component={Link} to="/client" variant="outlined" startIcon={<ArrowLeft size={18} />}>
          Back to projects
        </Button>
      </div>
    )
  }
  return <Workspace key={id} initial={query.data} />
}

const STEPS = ['Describe', 'Refine', 'Review & lock', 'Estimate'] as const

function currentStep(p: ProjectBrief): number {
  if (p.isFrozen) return 3
  if (p.completenessScore >= p.lockThreshold) return 2
  return p.completenessScore > 0 ? 1 : 0
}

interface WorkspaceProps {
  initial: { project: ProjectBrief; messages: ScopingMessage[]; aiAvailable: boolean }
}

const Workspace: React.FC<WorkspaceProps> = ({ initial }) => {
  const { getToken } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [project, setProject] = useState(initial.project)
  const [messages, setMessages] = useState(initial.messages)
  const [streaming, setStreaming] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // "Brief updated" notes shown under the client's message that caused them.
  const [notes, setNotes] = useState<Record<string, string>>({})
  // FR-SCP-08 / NFR-AI-04: fallback indicator and manual form.
  const [fallback, setFallback] = useState<string | null>(
    initial.aiAvailable ? null : 'The AI assistant is not available right now. You can fill in your brief with the form instead.',
  )
  const [showForm, setShowForm] = useState(!initial.aiAvailable && !initial.project.isFrozen)
  const abortRef = useRef<AbortController | null>(null)
  const lastUserIdRef = useRef<string | null>(null)
  const scoreRef = useRef(initial.project.completenessScore)
  // The brief card sits under the client message the brief was last updated from.
  const lastUser = [...initial.messages].reverse().find((m) => m.role === 'USER')
  const [snapshotAfter, setSnapshotAfter] = useState<string | null>(lastUser?.id ?? null)

  const token = async () => {
    const t = await getToken()
    if (!t) throw new Error('Your session has expired. Please sign in again.')
    return t
  }

  const onProjectChange = (p: ProjectBrief) => {
    setProject(p)
    void queryClient.invalidateQueries({ queryKey: ['scoping', 'projects'] })
  }

  const send = async (content: string) => {
    setError(null)
    setSending(true)
    setStreaming(null)
    // Hide the card while the AI reads the new answer, so it never shows a stale brief.
    const previousSnapshot = snapshotAfter
    let briefArrived = false
    setSnapshotAfter(null)
    const abort = new AbortController()
    abortRef.current = abort
    try {
      await scopingService.sendMessage(
        project.id,
        content,
        await token(),
        (e: StreamEvent) => {
          switch (e.event) {
            case 'message':
              lastUserIdRef.current = e.data.id
              setMessages((m) => [...m, e.data])
              break
            case 'brief': {
              const delta = Math.round(e.data.completenessScore - scoreRef.current)
              scoreRef.current = e.data.completenessScore
              const userId = lastUserIdRef.current
              if (userId && delta !== 0) {
                setNotes((n) => ({
                  ...n,
                  [userId]: `Brief updated: ${Math.round(e.data.completenessScore)}% (${delta > 0 ? '+' : ''}${delta})`,
                }))
              }
              briefArrived = true
              setSnapshotAfter(userId)
              onProjectChange(e.data)
              break
            }
            case 'delta':
              setStreaming((s) => (s ?? '') + e.data.text)
              break
            case 'done':
              setStreaming(null)
              setMessages((m) => [...m, e.data])
              break
            case 'fallback':
              setStreaming(null)
              setFallback(e.data.message)
              break
            case 'error':
              setStreaming(null)
              setError(e.data.message)
              break
          }
        },
        abort.signal,
      )
    } catch (err) {
      if (!abort.signal.aborted) setError((err as Error).message || 'Message could not be sent.')
    } finally {
      // If the AI could not update the brief this time, keep the card where it was.
      if (!briefArrived) setSnapshotAfter(previousSnapshot)
      setSending(false)
      setStreaming(null)
      abortRef.current = null
    }
  }

  const step = currentStep(project)

  return (
    <div className="sc-page sc-page--wide scw">
      <header className="scw-head">
        <div className="scw-head__main">
          <Link to="/client" className="scw-back">
            <ArrowLeft size={16} /> All projects
          </Link>
          <div className="scw-head__title">
            <h1>{project.title === 'Untitled project' ? 'New project' : project.title}</h1>
            <span className={`scw-label ${project.isFrozen ? 'is-locked' : project.canLock ? 'is-ready' : ''}`}>
              {project.isFrozen ? 'Locked' : project.canLock ? 'Ready to lock' : 'Draft'}
            </span>
          </div>
        </div>
        <ol className="sc-steps scw-steps" aria-label="Scoping progress">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={i < step ? 'is-done' : i === step ? 'is-current' : ''}
              aria-current={i === step ? 'step' : undefined}
            >
              <span className="sc-steps__dot">{i < step ? <Check size={12} /> : i + 1}</span>
              <span className="sc-steps__label">{label}</span>
            </li>
          ))}
        </ol>
      </header>

      {fallback && !project.isFrozen && (
        <Alert
          severity="info"
          icon={<Bot size={22} />}
          sx={{ mb: 2 }}
          action={
            !showForm ? (
              <Button color="inherit" size="small" onClick={() => setShowForm(true)}>
                Use the form
              </Button>
            ) : undefined
          }
        >
          {fallback}
        </Alert>
      )}

      <div className="sc-workspace">
        <section className="sc-col sc-col--chat" aria-label="Scoping conversation">
          {showForm && !project.isFrozen ? (
            <BriefForm
              project={project}
              fallbackMode={Boolean(fallback)}
              getToken={token}
              onSaved={onProjectChange}
              onClose={initial.aiAvailable ? () => setShowForm(false) : undefined}
            />
          ) : (
            <ChatPanel
              messages={messages}
              notes={notes}
              streaming={streaming}
              sending={sending}
              disabled={project.isFrozen || !initial.aiAvailable}
              error={error}
              onSend={send}
              onStop={() => abortRef.current?.abort()}
              project={project}
              snapshotAfter={snapshotAfter}
              compactSnapshot
              lockedNote={project.isFrozen ? 'This brief is locked. The conversation is kept for your records.' : null}
            />
          )}
        </section>

        <section className="sc-col sc-col--brief" aria-label="Project brief">
          <BriefPanel
            project={project}
            getToken={token}
            onChange={onProjectChange}
            onEdit={() => setShowForm(true)}
            onDeleted={() => {
              void queryClient.invalidateQueries({ queryKey: ['scoping', 'projects'] })
              navigate('/client')
            }}
          />
        </section>
      </div>
    </div>
  )
}

export default ScopingPage
