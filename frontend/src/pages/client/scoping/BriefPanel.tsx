import React, { useState } from 'react'
import {
  AlertCircle,
  Bot,
  CalendarClock,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  Cpu,
  Fingerprint,
  Flag,
  Lightbulb,
  ListChecks,
  Lock,
  Pencil,
  Trash2,
  Users,
  X,
} from '../../../components/icons'
import { Link } from 'react-router-dom'
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Tooltip,
} from '@mui/material'
import { scopingService, type BriefField, type ProjectBrief } from '../../../services/scoping.service'
import { apiErrorMessage } from '../../../lib/validation'

const FIELD_LABELS: Record<BriefField, string> = {
  title: 'Title',
  description: 'Description',
  deliverables: 'Deliverables',
  timeline: 'Timeline',
  techRequirements: 'Tech needs',
}
const FIELD_WEIGHTS: Record<BriefField, number> = {
  title: 10,
  description: 20,
  deliverables: 25,
  timeline: 20,
  techRequirements: 25,
}
const FIELDS = Object.keys(FIELD_LABELS) as BriefField[]

interface BriefPanelProps {
  project: ProjectBrief
  getToken: () => Promise<string>
  onChange: (p: ProjectBrief) => void
  onEdit: () => void
  onDeleted: () => void
}

/** Live structured brief (FR-SCP-02/03/05), review and lock (FR-SCP-06/07). */
export const BriefPanel: React.FC<BriefPanelProps> = ({ project, getToken, onChange, onEdit, onDeleted }) => {
  const [reviewOpen, setReviewOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [embedNote, setEmbedNote] = useState<string | null>(null)

  const score = project.completenessScore
  const ready = score >= project.lockThreshold
  const coverage = project.fieldCoverage

  const lock = async () => {
    setBusy(true)
    setError(null)
    try {
      const { project: locked, embedded } = await scopingService.lock(project.id, await getToken())
      onChange(locked)
      setReviewOpen(false)
      if (!embedded) setEmbedNote('Locked. Developer matching will use keyword search until the AI index is available.')
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not lock the brief. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await scopingService.remove(project.id, await getToken())
      onDeleted()
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not delete this draft.'))
      setBusy(false)
    }
  }

  const rounded = Math.round(score)
  const empty = isEmptyBrief(project)

  return (
    <div className={`sc-brief scw-brief ${project.isFrozen ? 'sc-brief--locked' : ''}`}>
      <div className="scw-brief__head">
        <div>
          <p className="scw-eyebrow">Project brief</p>
          <p className="scw-score">
            <strong>{rounded}%</strong> complete
          </p>
        </div>
        {project.isFrozen ? (
          <span className="sc-stamp" aria-hidden="true">
            Locked
          </span>
        ) : (
          <p className={`sc-brief__status scw-brief__status ${ready ? 'is-ready' : ''}`}>
            {ready ? 'Ready to review and lock' : `${Math.max(0, Math.ceil(project.lockThreshold - score))} points to lock`}
          </p>
        )}
      </div>
      <span
        className="scw-bar"
        role="progressbar"
        aria-label="Brief completeness"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
      >
        <span className={`scw-bar__fill ${ready ? 'is-ready' : ''}`} style={{ '--v': Math.min(100, score) / 100 } as React.CSSProperties} />
        {!project.isFrozen && (
          <span className="scw-bar__mark" style={{ left: `${project.lockThreshold}%` }} title={`${project.lockThreshold}% needed to lock`} />
        )}
      </span>
      {project.isFrozen && project.lockedAt && (
        <p className="scw-muted">Locked {new Date(project.lockedAt).toLocaleString()}</p>
      )}

      {!project.isFrozen && (
        <ul className="scw-fields" aria-label={`Brief completeness ${score}%`}>
          {FIELDS.map((f) => {
            const v = coverage?.[f] ?? 0
            const state = v >= 0.7 ? 'done' : v > 0 ? 'partial' : 'missing'
            return (
              <li key={f} className={`is-${state}`}>
                <span className="scw-fields__icon" aria-hidden="true">
                  {state === 'done' ? <CheckCircle2 size={16} /> : state === 'partial' ? <Clock size={16} /> : <Circle size={16} />}
                </span>
                <span className="scw-fields__name">{FIELD_LABELS[f]}</span>
                <span className="scw-fields__state">
                  {state === 'done' ? 'Done' : state === 'partial' ? 'Needs detail' : 'Missing'}
                </span>
                <span className="scw-fields__bar" aria-hidden="true" style={{ flexGrow: FIELD_WEIGHTS[f] }}>
                  <span style={{ transform: `scaleX(${Math.round(v * 100) / 100})` }} />
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {project.scopingMode === 'AI' && !project.isFrozen && !empty && (
        <p className="sc-ai-note scw-ai-note">
          <Bot size={16} aria-hidden="true" />
          Drafted by AI from your conversation. Check it carefully; you can edit any field.
        </p>
      )}

      {error && (
        <Alert severity="error" icon={<AlertCircle size={22} />} sx={{ mb: 1.5 }}>
          {error}
        </Alert>
      )}
      {embedNote && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          {embedNote}
        </Alert>
      )}

      {!project.isFrozen && project.missingInfo.length > 0 && (
        <div className="sc-gaps">
          <strong>
            <Lightbulb size={14} /> Still needed
          </strong>
          <ul>
            {project.missingInfo.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
      )}

      {empty ? (
        <div className="scw-empty">
          <div className="scw-empty__lines" aria-hidden="true">
            <span style={{ width: '62%' }} />
            <span style={{ width: '90%' }} />
            <span style={{ width: '78%' }} />
            <span style={{ width: '45%' }} />
          </div>
          <h3>Your brief builds here</h3>
          <p>
            Describe your project in the chat. The title, deliverables, timeline and technical needs appear here as you answer,
            and you can edit any of them.
          </p>
        </div>
      ) : (
        <BriefDetails project={project} />
      )}

      {project.isFrozen ? (
        <div className="sc-locked">
          <p>
            <Lock size={15} /> This brief is the fixed basis for cost estimation and the contract. It can no longer be edited.
          </p>
          {project.briefHash && (
            <p className="sc-hash" title={project.briefHash}>
              <Fingerprint size={14} /> Fingerprint {project.briefHash.slice(0, 16)}…
            </p>
          )}
          <Button
            component={Link}
            to={`/client/projects/${project.id}/estimate`}
            variant="contained"
            startIcon={<Flag size={20} />}
            sx={{ mt: 1 }}
          >
            Get the cost and duration estimate
          </Button>
        </div>
      ) : (
        <div className="sc-brief__actions">
          <Tooltip title={project.canLock ? '' : `Reach ${project.lockThreshold}% completeness first`}>
            <span>
              <Button
                variant="contained"
                startIcon={<ClipboardCheck size={20} />}
                disabled={!project.canLock}
                onClick={() => setReviewOpen(true)}
              >
                Review &amp; lock
              </Button>
            </span>
          </Tooltip>
          <Button variant="outlined" startIcon={<Pencil size={18} />} onClick={onEdit}>
            Edit brief
          </Button>
          {confirmDelete ? (
            <span className="sc-confirm">
              Delete this draft?
              <Button color="error" size="small" onClick={remove} disabled={busy}>
                Yes, delete
              </Button>
              <Button size="small" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </span>
          ) : (
            <IconButton aria-label="Delete draft" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={22} />
            </IconButton>
          )}
        </div>
      )}

      {reviewOpen && <ReviewDialog project={project} busy={busy} onCancel={() => setReviewOpen(false)} onConfirm={lock} />}
    </div>
  )
}

const Empty = () => <em className="sc-missing">Not provided yet</em>

/** Nothing worth showing yet: no real title, no description and no deliverables. */
function isEmptyBrief(p: ProjectBrief): boolean {
  const title = p.title.trim()
  return (!title || title === 'Untitled project') && !p.description.trim() && p.deliverables.length === 0
}

const BriefDetails: React.FC<{ project: ProjectBrief }> = ({ project }) => (
  <div className="sc-doc">
    <section className="sc-doc__block">
      <h4>Overview</h4>
      <p>{project.description || <Empty />}</p>
    </section>

    <div className="sc-doc__facts">
      <div>
        <CalendarClock size={15} />
        <span>
          <small>Timeline</small>
          {project.timeline || <Empty />}
        </span>
      </div>
      <div>
        <Users size={15} />
        <span>
          <small>Who it&apos;s for</small>
          {project.targetUsers || <Empty />}
        </span>
      </div>
    </div>

    <section className="sc-doc__block">
      <h4>
        <ListChecks size={14} /> Deliverables
      </h4>
      {project.deliverables.length ? (
        <ul className="sc-checklist">
          {project.deliverables.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : (
        <Empty />
      )}
    </section>

    <section className="sc-doc__block">
      <h4>
        <Cpu size={14} /> Technical requirements
      </h4>
      {project.techRequirements.length ? (
        <div className="sc-chips">
          {project.techRequirements.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      ) : (
        <Empty />
      )}
    </section>

    {project.milestones.length > 0 && (
      <section className="sc-doc__block">
        <h4>
          <Flag size={14} /> Milestones &amp; acceptance criteria
        </h4>
        <ol className="sc-timeline">
          {project.milestones.map((m, i) => (
            <li key={m.title}>
              <span className="sc-timeline__node">{i + 1}</span>
              <div>
                <strong>{m.title}</strong>
                <ul>
                  {m.acceptanceCriteria.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </section>
    )}
  </div>
)

/** FR-SCP-06: the client reviews the full brief and explicitly confirms before locking. */
const ReviewDialog: React.FC<{
  project: ProjectBrief
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}> = ({ project, busy, onCancel, onConfirm }) => {
  const [agreed, setAgreed] = useState(false)
  return (
    <Dialog open onClose={onCancel} fullWidth maxWidth="md" aria-labelledby="sc-review-title" scroll="paper">
      <DialogTitle id="sc-review-title" sx={{ pr: 7 }}>
        {project.title}
        <IconButton aria-label="Close" onClick={onCancel} sx={{ position: 'absolute', right: 12, top: 12 }}>
          <X size={22} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <BriefDetails project={project} />
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, flexWrap: 'wrap', gap: 1.5, justifyContent: 'space-between' }}>
        <FormControlLabel
          control={<Checkbox checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />}
          label="I have reviewed this brief. Lock it as the fixed basis for pricing and the contract. It can't be changed later."
          sx={{ flex: '1 1 320px', m: 0 }}
        />
        <span style={{ display: 'flex', gap: 8 }}>
          <Button onClick={onCancel}>Keep editing</Button>
          <Button variant="contained" startIcon={<Lock size={20} />} disabled={!agreed || busy} onClick={onConfirm}>
            {busy ? 'Locking…' : 'Lock brief'}
          </Button>
        </span>
      </DialogActions>
    </Dialog>
  )
}
