import React, { useState } from 'react'
import { Alert, Button, IconButton, Stack, TextField } from '@mui/material'
import { AlertCircle, Check, ClipboardList, X } from '../../../components/icons'
import { scopingService, type ProjectBrief } from '../../../services/scoping.service'
import { apiErrorMessage } from '../../../lib/validation'

interface BriefFormProps {
  project: ProjectBrief
  /** True when shown because the AI is unavailable (FR-SCP-08). */
  fallbackMode: boolean
  getToken: () => Promise<string>
  onSaved: (p: ProjectBrief) => void
  onClose?: () => void
}

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean)

/**
 * Structured form covering the same required fields as the assistant.
 * Used to edit AI-drafted fields (UC-E02 alt 3a) and as the fallback when
 * the AI is unavailable (FR-SCP-08).
 */
export const BriefForm: React.FC<BriefFormProps> = ({ project, fallbackMode, getToken, onSaved, onClose }) => {
  const [title, setTitle] = useState(project.title === 'Untitled project' ? '' : project.title)
  const [description, setDescription] = useState(project.description)
  const [targetUsers, setTargetUsers] = useState(project.targetUsers ?? '')
  const [deliverables, setDeliverables] = useState(project.deliverables.join('\n'))
  const [timeline, setTimeline] = useState(project.timeline ?? '')
  const [tech, setTech] = useState(project.techRequirements.join('\n'))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)
    if (title.trim().length < 3) {
      setError('Give your project a short title (at least 3 characters).')
      return
    }
    setSaving(true)
    try {
      const updated = await scopingService.updateBrief(
        project.id,
        {
          title: title.trim(),
          description: description.trim(),
          targetUsers: targetUsers.trim() || null,
          deliverables: lines(deliverables),
          timeline: timeline.trim() || null,
          techRequirements: lines(tech),
          source: fallbackMode ? 'FALLBACK_FORM' : 'EDIT',
        },
        await getToken(),
      )
      onSaved(updated)
      setSaved(true)
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save the brief. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="sc-form" onSubmit={submit} noValidate>
      <div className="sc-form__head">
        <span className="sc-chat__avatar">
          <ClipboardList size={20} />
        </span>
        <div>
          <strong>{fallbackMode ? 'Project brief form' : 'Edit brief'}</strong>
          <span>
            {fallbackMode
              ? 'The AI assistant is unavailable, so fill in the same details here.'
              : 'Change anything the assistant got wrong. Your edits are re-scored.'}
          </span>
        </div>
        {onClose && (
          <IconButton aria-label="Back to the conversation" onClick={onClose}>
            <X size={22} />
          </IconButton>
        )}
      </div>

      <Stack spacing={2.5} sx={{ p: 2.5 }}>
        {error && (
          <Alert severity="error" icon={<AlertCircle size={22} />}>
            {error}
          </Alert>
        )}
        {saved && (
          <Alert severity="success" icon={<Check size={22} />}>
            Saved. Completeness is now {project.completenessScore}%.
          </Alert>
        )}

        <TextField
          id="bf-title"
          label="Project title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Clinic appointment booking app"
          slotProps={{ htmlInput: { maxLength: 120 } }}
          required
        />
        <TextField
          id="bf-desc"
          label="What should it do?"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="The goal, who will use it, and the main features."
          helperText="Aim for at least 40 words so a developer can estimate it."
          multiline
          minRows={4}
          slotProps={{ htmlInput: { maxLength: 4000 } }}
        />
        <TextField
          id="bf-users"
          label="Who is it for?"
          value={targetUsers}
          onChange={(e) => setTargetUsers(e.target.value)}
          placeholder="e.g. Patients and doctors at small clinics"
          helperText="Optional"
          slotProps={{ htmlInput: { maxLength: 500 } }}
        />
        <TextField
          id="bf-deliv"
          label="Deliverables"
          value={deliverables}
          onChange={(e) => setDeliverables(e.target.value)}
          placeholder={'Patient booking screen\nDoctor calendar\nSMS reminders'}
          helperText="One per line"
          multiline
          minRows={3}
        />
        <div className="sc-grid2">
          <TextField
            id="bf-time"
            label="Timeline"
            value={timeline}
            onChange={(e) => setTimeline(e.target.value)}
            placeholder="e.g. 6 weeks"
            slotProps={{ htmlInput: { maxLength: 200 } }}
          />
          <TextField
            id="bf-tech"
            label="Technical needs"
            value={tech}
            onChange={(e) => setTech(e.target.value)}
            placeholder={'Web app\nWorks on Android phones'}
            helperText="One per line"
            multiline
            minRows={2}
          />
        </div>
        <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
          <Button type="submit" variant="contained" disabled={saving}>
            {saving ? 'Saving…' : 'Save brief'}
          </Button>
        </Stack>
      </Stack>
    </form>
  )
}
