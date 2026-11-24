import React from 'react'
import { useAuth } from '@clerk/react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button } from '@mui/material'
import { AlertCircle, FileText, Gavel, Lock, ServerCog, Users, Wallet } from '../../components/icons'
import { useAiMAuth } from '../../hooks/useAiMAuth'
import { adminService, type AdminStats } from '../../services/admin.service'
import { apiErrorMessage } from '../../lib/validation'
import '../dashboard.css'

const SERVICES: { key: keyof AdminStats['services']; name: string }[] = [
  { key: 'api', name: 'API server' },
  { key: 'database', name: 'Database' },
  { key: 'pricingModel', name: 'Pricing model' },
  { key: 'aiScoping', name: 'AI scoping assistant' },
]

/** Admin workspace with live counts from the database and real service health. */
export const AdminDashboardPage: React.FC = () => {
  const { aimUser } = useAiMAuth()
  const { getToken } = useAuth()

  const stats = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: async () => {
      const t = await getToken()
      if (!t) throw new Error('Your session has expired. Please sign in again.')
      return adminService.stats(t)
    },
    refetchInterval: 30_000,
  })
  const s = stats.data

  const tiles = s
    ? [
        { icon: Users, num: String(s.users), label: 'Registered users', note: `${s.clients} clients, ${s.developers} developers` },
        { icon: FileText, num: String(s.projects), label: 'Project briefs', note: `${s.projects - s.lockedProjects} still in draft` },
        { icon: Lock, num: String(s.lockedProjects), label: 'Locked briefs', note: 'Ready for an estimate' },
        { icon: Wallet, num: String(s.estimates), label: 'Cost estimates', note: `${s.acknowledgedEstimates} acknowledged by clients` },
      ]
    : []

  return (
    <div className="db-page">
      <section className="db-hero db-hero--gold">
        <span className="db-hero__blob" aria-hidden="true" />
        <span className="db-hero__dots" aria-hidden="true" />
        <div>
          <h1>Admin overview</h1>
          <p>
            Signed in as {aimUser?.profile?.name ?? 'an administrator'}. Figures update every 30 seconds from the live
            database.
          </p>
        </div>
      </section>

      {stats.isError && (
        <Alert
          severity="error"
          icon={<AlertCircle size={22} />}
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => void stats.refetch()}>
              Try again
            </Button>
          }
        >
          {apiErrorMessage(stats.error, 'Could not load the figures.')}
        </Alert>
      )}

      <div className="db-statrow">
        {stats.isLoading
          ? Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="db-tile" aria-hidden="true">
                <div className="skeleton" style={{ width: 40, height: 40, marginBottom: 14 }} />
                <div className="skeleton skeleton-title" style={{ width: '40%' }} />
                <div className="skeleton skeleton-line" style={{ width: '70%' }} />
              </div>
            ))
          : tiles.map((t) => (
              <div key={t.label} className="db-tile">
                <span className="db-tile__icon"><t.icon size={18} /></span>
                <div className="db-tile__num">{t.num}</div>
                <div className="db-tile__label">{t.label}</div>
                <div className="db-tile__delta">{t.note}</div>
              </div>
            ))}
      </div>

      <div className="db-grid">
        <div className="db-col">
          <div className="db-card">
            <div className="db-card__head">
              <h2>Disputes</h2>
            </div>
            <div className="db-empty">
              <span className="db-item__icon"><Gavel size={20} /></span>
              <div>
                <strong>No disputes</strong>
                <p>
                  Milestone payments and disputes are not live yet. When a client disputes a milestone, the evidence log will
                  appear here for review.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="db-col">
          <div className="db-card">
            <div className="db-card__head">
              <h2>Services</h2>
              <ServerCog size={18} color="var(--color-accent)" />
            </div>
            {SERVICES.map(({ key, name }) => {
              const up = s ? s.services[key] : undefined
              return (
                <div key={key} className="db-status">
                  <span className={`db-dot ${up === false ? 'db-dot--down' : 'db-dot--up'}`} />
                  <span className="db-status__name">{name}</span>
                  <span className="db-status__state">{up === undefined ? 'Checking' : up ? 'Running' : 'Offline'}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
