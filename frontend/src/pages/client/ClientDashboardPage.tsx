import React, { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Chip, InputBase, MenuItem, Paper, Select, Tab, Tabs } from '@mui/material'
import { useAuth } from '@clerk/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AlertCircle, ArrowRight, Bot, Lightbulb, Plus, Search, X } from '../../components/icons'
import { scopingService, type ProjectBrief } from '../../services/scoping.service'
import { apiErrorMessage } from '../../lib/validation'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { SkeletonGrid } from '../../components/common/Skeleton'
import { WorkspaceHead } from '../../components/workspace/WorkspaceHead'
import { rise } from '../../components/workspace/workspace'
import './scoping.css'
import '../workspace.css'

/** Where a project is in AiM's flow. Derived from real status and completeness only. */
type Stage = 'scoping' | 'ready' | 'locked' | 'matching' | 'building' | 'done' | 'cancelled'

const PLACEHOLDER_TITLE = 'Untitled project'

function stageOf(p: ProjectBrief): Stage {
  if (!p.isFrozen) return p.completenessScore >= p.lockThreshold ? 'ready' : 'scoping'
  switch (p.status) {
    case 'MATCHING':
      return 'matching'
    case 'LOCKED':
    case 'IN_PROGRESS':
      return 'building'
    case 'COMPLETED':
      return 'done'
    case 'CANCELLED':
      return 'cancelled'
    default:
      return 'locked'
  }
}

const STAGE_LABEL: Record<Stage, { text: string; tone: '' | 'navy' | 'amber' | 'green' }> = {
  scoping: { text: 'Draft', tone: '' },
  ready: { text: 'Ready to lock', tone: 'green' },
  locked: { text: 'Locked', tone: 'navy' },
  matching: { text: 'Matching', tone: 'navy' },
  building: { text: 'In progress', tone: 'amber' },
  done: { text: 'Completed', tone: 'green' },
  cancelled: { text: 'Cancelled', tone: '' },
}

/** Card call to action and where it goes. */
const STAGE_ACTION: Record<Stage, { text: string; to: (id: string) => string }> = {
  scoping: { text: 'Continue scoping', to: (id) => `/client/projects/${id}` },
  ready: { text: 'Review and lock', to: (id) => `/client/projects/${id}` },
  locked: { text: 'See estimate', to: (id) => `/client/projects/${id}/estimate` },
  matching: { text: 'View shortlist', to: (id) => `/client/projects/${id}/matches` },
  building: { text: 'Open project', to: (id) => `/client/projects/${id}` },
  done: { text: 'Open project', to: (id) => `/client/projects/${id}` },
  cancelled: { text: 'Open project', to: (id) => `/client/projects/${id}` },
}

/** The four steps a project card shows: scope, lock (and estimate), match, build. */
const TRACK = ['Scope', 'Lock', 'Match', 'Build'] as const
const TRACK_POS: Record<Stage, number> = { scoping: 0, ready: 1, locked: 2, matching: 2, building: 3, done: 4, cancelled: -1 }

type Filter = 'all' | 'draft' | 'ready' | 'locked'
type Sort = 'updated' | 'complete' | 'title'

const FILTERS: { id: Filter; label: string; test: (p: ProjectBrief) => boolean }[] = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'draft', label: 'Drafts', test: (p) => stageOf(p) === 'scoping' },
  { id: 'ready', label: 'Ready to lock', test: (p) => stageOf(p) === 'ready' },
  { id: 'locked', label: 'Locked', test: (p) => p.isFrozen },
]

const SORTS: Record<Sort, { label: string; cmp: (a: ProjectBrief, b: ProjectBrief) => number }> = {
  updated: { label: 'Recently updated', cmp: (a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt) },
  complete: { label: 'Most complete', cmp: (a, b) => b.completenessScore - a.completenessScore },
  title: { label: 'Title, A to Z', cmp: (a, b) => a.title.localeCompare(b.title) },
}

/** Journey strip: projects at each stage. Clicking a stage filters the list below. */
const JOURNEY: { stages: Stage[]; label: string; note: string; filter: Filter; ready?: boolean }[] = [
  { stages: ['scoping'], label: 'Scoping', note: 'Drafts in progress', filter: 'draft' },
  { stages: ['ready'], label: 'Ready', note: 'Complete enough to lock', filter: 'ready', ready: true },
  { stages: ['locked'], label: 'Estimated', note: 'Locked, with a PKR estimate', filter: 'locked' },
  { stages: ['matching'], label: 'Matching', note: 'Choosing a developer', filter: 'locked' },
  { stages: ['building', 'done'], label: 'Building', note: 'Contracted and underway', filter: 'locked' },
]

const relative = (iso: string) => {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs} h ago`
  const days = Math.round(hrs / 24)
  if (days < 7) return `${days} day${days > 1 ? 's' : ''} ago`
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

const isPlaceholder = (p: ProjectBrief) => !p.title.trim() || p.title === PLACEHOLDER_TITLE

/** Completeness bar with a marker where the brief can be locked. */
const Progress: React.FC<{ p: ProjectBrief; i?: number }> = ({ p, i = 0 }) => {
  const value = Math.max(0, Math.min(100, p.completenessScore))
  const ready = value >= p.lockThreshold
  return (
    <span
      className="wk-bar"
      role="progressbar"
      aria-label={`${p.title}: ${Math.round(value)}% complete`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
      style={{ '--i': i } as React.CSSProperties}
    >
      <span className={`wk-bar__fill ${ready ? 'is-ready' : ''}`} style={{ '--v': value / 100 } as React.CSSProperties} />
      <span className="wk-bar__mark" style={{ '--at': `${p.lockThreshold}%` } as React.CSSProperties} aria-hidden="true" />
    </span>
  )
}

/** The single most useful thing to do next, picked from the client's real projects. */
function nextStep(list: ProjectBrief[]) {
  const recent = [...list].sort(SORTS.updated.cmp)
  const ready = recent.find((p) => stageOf(p) === 'ready')
  if (ready) {
    return {
      p: ready,
      ready: true,
      eyebrow: 'Ready to lock',
      text: `This brief is ${Math.round(ready.completenessScore)}% complete. Review it and lock it to get a PKR cost estimate.`,
      cta: 'Review and lock',
      to: STAGE_ACTION.ready.to(ready.id),
    }
  }
  const drafts = recent.filter((p) => stageOf(p) === 'scoping')
  const draft = drafts.find((p) => !isPlaceholder(p)) ?? drafts[0]
  if (draft) {
    const needed = draft.missingInfo[0]
    return {
      p: draft,
      ready: false,
      eyebrow: 'Continue where you left off',
      text: needed
        ? `Still needed: ${needed}. A few more answers and it can be locked at ${draft.lockThreshold}%.`
        : `Answer a few more of the assistant's questions to reach ${draft.lockThreshold}%.`,
      cta: 'Continue scoping',
      to: STAGE_ACTION.scoping.to(draft.id),
    }
  }
  const locked = recent.find((p) => stageOf(p) === 'locked')
  if (locked) {
    return {
      p: locked,
      ready: false,
      eyebrow: 'Estimate ready',
      text: 'Your brief is locked. Check the PKR estimate, then see the developers who match it.',
      cta: 'See estimate',
      to: STAGE_ACTION.locked.to(locked.id),
    }
  }
  const matching = recent.find((p) => stageOf(p) === 'matching')
  if (matching) {
    return {
      p: matching,
      ready: false,
      eyebrow: 'Choose a developer',
      text: 'Your shortlist is ready. Invite up to three developers to discuss the work.',
      cta: 'View shortlist',
      to: STAGE_ACTION.matching.to(matching.id),
    }
  }
  return null
}

/** Client workspace: where each project stands, the next step, and every brief. */
export const ClientDashboardPage: React.FC = () => {
  const { getToken } = useAuth()
  const { aimUser } = useAiMAuth()
  const navigate = useNavigate()

  const token = async () => {
    const t = await getToken()
    if (!t) throw new Error('Your session has expired. Please sign in again.')
    return t
  }

  const projects = useQuery({
    queryKey: ['scoping', 'projects'],
    queryFn: async () => scopingService.list(await token()),
  })

  const create = useMutation({
    mutationFn: async () => scopingService.create(await token()),
    onSuccess: (p) => navigate(`/client/projects/${p.id}`),
  })

  const list = useMemo(() => projects.data?.projects ?? [], [projects.data])
  const aiAvailable = projects.data?.aiAvailable ?? true

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('updated')
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const test = FILTERS.find((f) => f.id === filter)!.test
    return list
      .filter(test)
      .filter((p) => !q || `${p.title} ${p.description} ${p.techRequirements.join(' ')}`.toLowerCase().includes(q))
      .sort(SORTS[sort].cmp)
  }, [list, search, filter, sort])
  const clearFilters = () => {
    setSearch('')
    setFilter('all')
  }

  const listRef = useRef<HTMLDivElement>(null)
  const showList = (f: Filter) => {
    setSearch('')
    setFilter(f)
    listRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }

  const counts = useMemo(() => {
    const c: Record<Stage, number> = { scoping: 0, ready: 0, locked: 0, matching: 0, building: 0, done: 0, cancelled: 0 }
    for (const p of list) c[stageOf(p)]++
    return c
  }, [list])
  const next = useMemo(() => nextStep(list), [list])

  const status = projects.isLoading
    ? { ok: true, text: 'Loading your projects' }
    : list.length === 0
      ? { ok: false, text: 'Describe your first project to get a brief and a PKR estimate' }
      : counts.ready > 0
        ? { ok: true, text: `${counts.ready} brief${counts.ready > 1 ? 's are' : ' is'} complete enough to lock` }
        : counts.scoping > 0
          ? { ok: false, text: `${counts.scoping} draft${counts.scoping > 1 ? 's need' : ' needs'} more detail before locking` }
          : { ok: true, text: 'All your briefs are locked' }

  const newProject = (
    <Button variant="contained" size="large" startIcon={<Plus size={20} />} onClick={() => create.mutate()} disabled={create.isPending}>
      {create.isPending ? 'Starting...' : 'Scope a new project'}
    </Button>
  )

  return (
    <div className="wk">
      <WorkspaceHead id="client-welcome" name={aimUser?.profile?.name} status={status} actions={newProject} />

      {create.isError && (
        <Alert severity="error" icon={<AlertCircle size={22} />} sx={{ mt: 3 }}>
          {apiErrorMessage(create.error, 'Could not start a new project. Please try again.')}
        </Alert>
      )}

      {!aiAvailable && (
        <Alert severity="info" icon={<Bot size={22} />} sx={{ mt: 3 }}>
          The AI assistant is offline right now. You can still scope projects using the structured form; the assistant will be
          back automatically.
        </Alert>
      )}

      {projects.isLoading ? (
        <div className="wk-section">
          <SkeletonGrid count={3} label="Loading your projects" />
        </div>
      ) : projects.isError ? (
        <Alert
          severity="error"
          icon={<AlertCircle size={22} />}
          sx={{ mt: 3 }}
          action={
            <Button color="inherit" size="small" onClick={() => void projects.refetch()}>
              Try again
            </Button>
          }
        >
          {apiErrorMessage(projects.error, 'Could not load your projects.')}
        </Alert>
      ) : list.length === 0 ? (
        <section {...rise(1, 'wk-card wk-empty')} aria-labelledby="wk-empty-title">
          <div>
            <h2 id="wk-empty-title">Start with a conversation</h2>
            <p>
              Tell the assistant what you want built, in plain words. It asks a few questions and drafts the brief for you. Nothing
              is shared until you lock it.
            </p>
            <Button
              variant="contained"
              size="large"
              startIcon={<Plus size={20} />}
              onClick={() => create.mutate()}
              disabled={create.isPending}
              sx={{ mt: 3 }}
            >
              Scope your first project
            </Button>
          </div>
          <ol aria-label="How it works">
            <li>
              <span>
                <b>Describe it</b>
                The assistant turns your answers into a brief.
              </span>
            </li>
            <li>
              <span>
                <b>Lock it</b>
                Get a cost estimate in PKR for each deliverable.
              </span>
            </li>
            <li>
              <span>
                <b>Match</b>
                See five developers whose skills fit the brief.
              </span>
            </li>
          </ol>
        </section>
      ) : (
        <>
          {next && (
            <section {...rise(1, `wk-card wk-next ${next.ready ? 'is-ready' : ''}`)} aria-labelledby="wk-next-title">
              <div>
                <p className="wk-eyebrow">{next.eyebrow}</p>
                <h2 id="wk-next-title">{isPlaceholder(next.p) ? 'Your untitled draft' : next.p.title}</h2>
                <p>{next.text}</p>
                {!next.p.isFrozen && (
                  <>
                    <Progress p={next.p} i={2} />
                    <p className="wk-next__meta">
                      <span>{Math.round(next.p.completenessScore)}% complete</span>
                      <span>Can be locked at {next.p.lockThreshold}%</span>
                      <span>Updated {relative(next.p.updatedAt)}</span>
                    </p>
                  </>
                )}
              </div>
              <Button component={Link} to={next.to} variant="contained" size="large" endIcon={<ArrowRight size={20} />}>
                {next.cta}
              </Button>
            </section>
          )}

          <nav {...rise(2, 'wk-card wk-journey')} aria-label="Projects at each stage">
            {JOURNEY.map((j) => {
              const n = j.stages.reduce((s, st) => s + counts[st], 0)
              return (
                <button
                  key={j.label}
                  type="button"
                  className={`wk-stage ${n > 0 ? 'has-items' : ''} ${j.ready ? 'is-ready' : ''}`}
                  onClick={() => showList(j.filter)}
                  disabled={n === 0}
                  aria-label={`${j.label}: ${n} project${n === 1 ? '' : 's'}. ${j.note}.`}
                >
                  <span className="wk-stage__step">
                    <span className="wk-stage__dot" aria-hidden="true" />
                    {j.label}
                  </span>
                  <span className="wk-stage__count">{n}</span>
                  <span className="wk-stage__note">{j.note}</span>
                </button>
              )
            })}
          </nav>

          <section className="wk-section" ref={listRef} aria-labelledby="wk-projects-title">
            <div className="wk-section__head">
              <h2 id="wk-projects-title">Your projects</h2>
              <span className="wk-muted">{list.length} total</span>
            </div>

            <div className="sc-finder">
              <Paper component="form" role="search" className="sc-search" onSubmit={(e) => e.preventDefault()}>
                <Search size={24} className="sc-search__icon" />
                <InputBase
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by title, description or tech"
                  inputProps={{ 'aria-label': 'Search your projects' }}
                  sx={{ flex: 1 }}
                />
                <Select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as Sort)}
                  variant="standard"
                  disableUnderline
                  inputProps={{ 'aria-label': 'Sort projects' }}
                  className="sc-search__sort"
                >
                  {(Object.keys(SORTS) as Sort[]).map((k) => (
                    <MenuItem key={k} value={k}>
                      {SORTS[k].label}
                    </MenuItem>
                  ))}
                </Select>
              </Paper>

              <Tabs
                value={filter}
                onChange={(_, v: Filter) => setFilter(v)}
                aria-label="Filter projects"
                variant="scrollable"
                scrollButtons={false}
                className="sc-tabs"
              >
                {FILTERS.map((f) => (
                  <Tab
                    key={f.id}
                    value={f.id}
                    label={
                      <span className="sc-tab-label">
                        {f.label}
                        <Chip label={list.filter(f.test).length} size="small" className="sc-tab-count" />
                      </span>
                    }
                  />
                ))}
              </Tabs>
            </div>

            {visible.length === 0 ? (
              <div className="sc-noresults" role="status">
                <p>No projects match {search.trim() ? <>&ldquo;{search.trim()}&rdquo;</> : 'this filter'}.</p>
                <Button variant="text" startIcon={<X size={18} />} onClick={clearFilters}>
                  Clear filters
                </Button>
              </div>
            ) : (
              <ul className="wk-projects">
                {visible.map((p, idx) => {
                  const stage = stageOf(p)
                  const label = STAGE_LABEL[stage]
                  const action = STAGE_ACTION[stage]
                  const pos = TRACK_POS[stage]
                  const placeholder = isPlaceholder(p)
                  const needed = !p.isFrozen ? p.missingInfo[0] : undefined
                  return (
                    <li key={p.id} {...rise(Math.min(idx, 6) + 3)}>
                      <Link to={action.to(p.id)} className="wk-card wk-press wk-project">
                        <div className="wk-project__top">
                          <span className={`wk-label ${label.tone ? `wk-label--${label.tone}` : ''}`}>{label.text}</span>
                          <span className="wk-muted">Updated {relative(p.updatedAt)}</span>
                        </div>

                        <h3 className={placeholder ? 'is-placeholder' : undefined}>{placeholder ? 'Untitled draft' : p.title}</h3>
                        <p className="wk-project__desc">
                          {p.description || 'Nothing described yet. Tell the assistant what you want built.'}
                        </p>

                        {pos >= 0 && (
                          <>
                            <div className="wk-track" aria-hidden="true">
                              {TRACK.map((t, i) => (
                                <span key={t} className={i < pos ? 'is-done' : i === pos ? 'is-current' : undefined} />
                              ))}
                            </div>
                            <div className="wk-track__labels" aria-label={`Stage: ${TRACK[Math.min(pos, 3)]}`}>
                              {TRACK.map((t, i) => (
                                <span key={t} className={i < pos ? 'is-done' : i === pos ? 'is-current' : undefined}>
                                  {t}
                                </span>
                              ))}
                            </div>
                          </>
                        )}

                        {!p.isFrozen && (
                          <div className="wk-project__progress">
                            <div className="wk-project__progress-row">
                              <span>
                                <strong>{Math.round(p.completenessScore)}%</strong> complete
                              </span>
                              <span>Lock at {p.lockThreshold}%</span>
                            </div>
                            <Progress p={p} i={Math.min(idx, 6) + 3} />
                          </div>
                        )}

                        {needed ? (
                          <p className="wk-project__needed">
                            <Lightbulb size={16} aria-hidden="true" />
                            <span>
                              <b>Still needed:</b> {needed}
                            </span>
                          </p>
                        ) : (
                          <span className="wk-project__spacer" />
                        )}

                        <div className="wk-project__foot">
                          <span className="wk-link">
                            {action.text} <ArrowRight size={16} />
                          </span>
                        </div>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
