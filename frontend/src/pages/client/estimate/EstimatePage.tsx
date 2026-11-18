import React, { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Checkbox, Chip, FormControlLabel } from '@mui/material'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Check,
  Info,
  Wallet,
} from '../../../components/icons'
import { pricingService, type CostEstimate } from '../../../services/pricing.service'
import { apiErrorMessage } from '../../../lib/validation'
import { formatMoney } from '../../../lib/money'
import '../scoping.css'
import { SkeletonGrid } from '../../../components/common/Skeleton'
import './estimate.css'

const CAP_LABELS: Record<string, string> = {
  auth: 'User accounts',
  online_payments: 'Online payments',
  realtime: 'Real-time',
  ai_ml: 'AI / ML',
  admin_panel: 'Admin panel',
  file_upload: 'File uploads',
  search: 'Search & filter',
  maps_geo: 'Maps & location',
  integrations: 'Integrations (SMS, APIs)',
  notifications: 'Notifications',
  cms: 'Content management',
  messaging: 'Messaging / chat',
  reporting: 'Reports & analytics',
  offline: 'Offline mode',
  multilingual: 'Urdu / multilingual',
  // Names used by estimates from the retired v1 model.
  payments: 'Payments',
  admin_dashboard: 'Admin dashboard',
  api_integration: 'API integrations',
}

const money = formatMoney

export const EstimatePage: React.FC = () => {
  const { id = '' } = useParams()
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  const [reviewed, setReviewed] = useState(false)

  const token = async () => {
    const t = await getToken()
    if (!t) throw new Error('Your session has expired. Please sign in again.')
    return t
  }

  // Generating is idempotent, so running it on load returns the existing estimate too.
  const estimate = useQuery({
    queryKey: ['pricing', id],
    queryFn: async () => pricingService.generate(id, await token()),
    retry: 1,
    refetchOnWindowFocus: false,
  })

  const acknowledge = useMutation({
    mutationFn: async () => pricingService.acknowledge(id, await token()),
    onSuccess: (data) => queryClient.setQueryData(['pricing', id], data),
  })

  if (estimate.isLoading) {
    return (
      <div className="sc-page es-page">
        <p className="sc-hint" style={{ marginBottom: '1rem' }}>Running the pricing model on your brief…</p>
        <SkeletonGrid count={2} columns={2} label="Estimating cost and duration" />
        <div style={{ marginTop: '1rem' }}>
          <SkeletonGrid count={1} columns={1} label="" />
        </div>
      </div>
    )
  }
  if (estimate.isError || !estimate.data) {
    return (
      <div className="sc-page">
        <Alert severity="error" icon={<AlertCircle size={22} />} sx={{ mb: 2 }}>
          {apiErrorMessage(estimate.error, 'The estimate could not be generated. Make sure the brief is locked.')}
        </Alert>
        <Button component={Link} to={`/client/projects/${id}`} variant="outlined" startIcon={<ArrowLeft size={18} />}>
          Back to project
        </Button>
      </div>
    )
  }

  const e: CostEstimate = estimate.data
  const acknowledged = Boolean(e.acknowledgedAt)

  return (
    <div className="sc-page es-page">
      <div className="sc-topbar">
        <Link to={`/client/projects/${id}`} className="sc-back">
          <ArrowLeft size={16} /> Back to brief
        </Link>
        <span className={`es-source ${e.source === 'MODEL' ? 'is-model' : 'is-fallback'}`}>
          {e.source === 'MODEL' ? "AiM pricing model" : 'Simplified estimate (model offline)'}
        </span>
      </div>

      <header className="es-head">
        <h1>What this project should cost</h1>
        <p>
          Our pricing model worked this out from your brief, using Pakistani freelance rates. Use it as a starting point when
          you talk to developers. It is <strong>not a fixed price</strong>.
        </p>
      </header>

      {e.source === 'FALLBACK' && e.notes && (
        <Alert severity="info" icon={<Info size={22} />} sx={{ mb: 2 }}>
          {e.notes}
        </Alert>
      )}

      <div className="es-headline">
        <div className="es-figure">
          <span className="es-figure__icon">
            <Wallet size={18} />
          </span>
          <span className="es-figure__label">Budget range</span>
          <strong>
            {money(e.minBudget, e.currency)} – {money(e.maxBudget, e.currency)}
          </strong>
          {e.pointBudget != null && <span className="es-figure__sub">Most likely {money(e.pointBudget, e.currency)}</span>}
        </div>
        <div className="es-figure">
          <span className="es-figure__icon">
            <CalendarClock size={18} />
          </span>
          <span className="es-figure__label">Estimated duration</span>
          <strong>
            {e.estimatedDaysMin}–{e.estimatedDaysMax} days
          </strong>
          <span className="es-figure__sub">{e.skillTier ? `${e.skillTier} skill level` : 'full-time equivalent'}</span>
        </div>
      </div>

      <div className="es-meta">
        <Chip
          color="success"
          variant="outlined"
          icon={<BadgeCheck size={18} />}
          label={`Pakistan-calibrated · ${e.currency}${e.exchangeRate ? ` · 1 ${e.exchangeRate.from} = ${e.exchangeRate.rate} ${e.exchangeRate.to}` : ''}`}
        />
        {e.detectedCapabilities.map((c) => (
          <Chip key={c} variant="outlined" label={CAP_LABELS[c] ?? c} />
        ))}
      </div>

      <section className="es-lines">
        <h2>Line-item breakdown</h2>
        <p className="sc-hint">Each deliverable from your brief, with its share of the budget and time.</p>
        <table>
          <thead>
            <tr>
              <th>Deliverable</th>
              <th>Est. cost</th>
              <th>Est. days</th>
            </tr>
          </thead>
          <tbody>
            {e.lineItems.map((li) => (
              <tr key={li.label}>
                <td>
                  {li.label}
                  <span className="es-bar" aria-hidden="true">
                    <span style={{ width: `${Math.round(li.share * 100)}%` }} />
                  </span>
                </td>
                <td className="mono">{money(li.cost, e.currency)}</td>
                <td>{li.days}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total (most likely)</td>
              <td>{e.pointBudget != null ? money(e.pointBudget, e.currency) : 'Not available'}</td>
              <td>
                {e.estimatedDaysMin}–{e.estimatedDaysMax}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <p className="es-disclaimer">
        <Info size={14} /> This estimate is informational and not binding (it does not set a price). You and the developer
        agree the final amount during negotiation.
      </p>

      <section className="es-ack">
        {acknowledged ? (
          <div className="es-ack__done">
            <BadgeCheck size={20} />
            <div>
              <strong>Estimate acknowledged</strong>
              <span>Next, see the developers whose work fits this brief.</span>
            </div>
            <Button component={Link} to={`/client/projects/${id}/matches`} variant="contained" endIcon={<ArrowRight size={20} />} sx={{ ml: 'auto' }}>
              Find developers
            </Button>
          </div>
        ) : (
          <>
            <FormControlLabel
              control={<Checkbox checked={reviewed} onChange={(ev) => setReviewed(ev.target.checked)} />}
              label="I've reviewed this estimate and understand it's a guide, not a fixed price."
            />
            {acknowledge.isError && (
              <Alert severity="error" icon={<AlertCircle size={22} />}>
                {apiErrorMessage(acknowledge.error, 'Could not save your acknowledgement.')}
              </Alert>
            )}
            <Button
              variant="contained"
              size="large"
              startIcon={<Check size={20} />}
              disabled={!reviewed || acknowledge.isPending}
              onClick={() => acknowledge.mutate()}
            >
              {acknowledge.isPending ? 'Saving…' : 'Acknowledge & continue to matching'}
            </Button>
          </>
        )}
      </section>
    </div>
  )
}

export default EstimatePage
