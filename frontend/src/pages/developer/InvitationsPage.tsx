import React from 'react'
import { useAuth } from '@clerk/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, CardActions, CardContent, Chip, Skeleton, Stack, Typography } from '@mui/material'
import { AlertCircle, Check, Handshake, X } from '../../components/icons'
import { matchingService, type Invitation } from '../../services/matching.service'
import { formatMoney } from '../../lib/money'
import { apiErrorMessage } from '../../lib/validation'
import '../client/matches/matches.css'

const STATUS: Record<string, { label: string; color: 'default' | 'success' | 'info' }> = {
  INVITED: { label: 'Waiting for your answer', color: 'info' },
  ACTIVE: { label: 'Accepted, negotiation open', color: 'success' },
  DECLINED: { label: 'Declined', color: 'default' },
}

/**
 * UC-04 hand-off, developer side: clients who shortlisted you and invited you
 * to negotiate. Shows the locked brief and the estimate (developers may view it
 * once matched); the client's contact details stay private (NFR-PRIV-03).
 */
export const InvitationsPage: React.FC = () => {
  const { getToken } = useAuth()
  const queryClient = useQueryClient()

  const token = async () => {
    const t = await getToken()
    if (!t) throw new Error('Your session has expired. Please sign in again.')
    return t
  }

  const list = useQuery({
    queryKey: ['matching', 'invitations'],
    queryFn: async () => matchingService.invitations(await token()),
  })

  const respond = useMutation({
    mutationFn: async ({ id, accept }: { id: string; accept: boolean }) => matchingService.respond(id, accept, await token()),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['matching', 'invitations'] }),
  })

  return (
    <div className="mt-page">
      <Typography variant="h4" component="h1">
        Invitations
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mt: 1, mb: 3, maxWidth: 680 }}>
        Clients who found you through matching and want to talk. Each brief is locked, so what you read is what you would
        be building. Accepting opens a private price negotiation.
      </Typography>

      {respond.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {apiErrorMessage(respond.error, 'Could not save your answer.')}
        </Alert>
      )}

      {list.isLoading ? (
        <div className="mt-grid">
          {[0, 1].map((i) => (
            <Skeleton key={i} variant="rounded" height={260} />
          ))}
        </div>
      ) : list.isError ? (
        <Alert
          severity="error"
          icon={<AlertCircle size={22} />}
          action={
            <Button color="inherit" size="small" onClick={() => void list.refetch()}>
              Try again
            </Button>
          }
        >
          {apiErrorMessage(list.error, 'Could not load your invitations.')}
        </Alert>
      ) : !list.data?.length ? (
        <Card className="mt-empty">
          <CardContent>
            <Typography variant="h6" component="h2">
              No invitations yet
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Clients see developers who are verified, available and have skill tags. Keep your profile and skills up to
              date to appear in more shortlists.
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-grid">
          {list.data.map((inv) => (
            <InvitationCard
              key={inv.invitationId}
              inv={inv}
              busy={respond.isPending}
              onRespond={(accept) => respond.mutate({ id: inv.invitationId, accept })}
            />
          ))}
        </div>
      )}
    </div>
  )
}

const InvitationCard: React.FC<{ inv: Invitation; busy: boolean; onRespond: (accept: boolean) => void }> = ({
  inv,
  busy,
  onRespond,
}) => {
  const st = STATUS[inv.status] ?? { label: inv.status, color: 'default' as const }
  const e = inv.estimate
  return (
    <Card className="mt-card" component="article" aria-label={inv.project.title}>
      <CardContent sx={{ flex: 1 }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 1, mb: 1 }}>
          <Typography variant="subtitle1" component="h2">
            {inv.project.title}
          </Typography>
          <Chip size="small" color={st.color} variant="outlined" label={st.label} />
        </Stack>
        <Typography variant="body2" color="text.secondary">
          From {inv.project.clientName} · {new Date(inv.invitedAt).toLocaleDateString()}
        </Typography>
        <Typography variant="body2" sx={{ mt: 2 }} className="mt-clamp">
          {inv.project.description}
        </Typography>

        {inv.project.deliverables.length > 0 && (
          <ul className="mt-reasons" style={{ marginTop: 16 }}>
            {inv.project.deliverables.slice(0, 4).map((d) => (
              <li key={d}>
                <Check size={18} />
                {d}
              </li>
            ))}
          </ul>
        )}

        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {inv.project.techRequirements.slice(0, 6).map((t) => (
            <Chip key={t} size="small" variant="outlined" label={t} />
          ))}
        </Stack>

        {e && (
          <div className="mt-facts" style={{ marginTop: 16 }}>
            <div>
              <span>AiM estimate</span>
              <strong>
                {formatMoney(e.minBudget, e.currency)} – {formatMoney(e.maxBudget, e.currency)}
              </strong>
            </div>
            <div>
              <span>Duration</span>
              <strong>
                {e.estimatedDaysMin}–{e.estimatedDaysMax} days
              </strong>
            </div>
          </div>
        )}
      </CardContent>
      {inv.status === 'INVITED' && (
        <CardActions sx={{ px: 2, pb: 2, gap: 1, justifyContent: 'flex-end' }}>
          <Button variant="outlined" startIcon={<X size={18} />} disabled={busy} onClick={() => onRespond(false)}>
            Decline
          </Button>
          <Button variant="contained" startIcon={<Handshake size={20} />} disabled={busy} onClick={() => onRespond(true)}>
            Accept and negotiate
          </Button>
        </CardActions>
      )}
    </Card>
  )
}

export default InvitationsPage
