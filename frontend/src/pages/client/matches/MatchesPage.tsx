import React, { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material'
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Check,
  ExternalLink,
  Handshake,
  RefreshCw,
  Users,
  X,
} from '../../../components/icons'
import { matchingService, type ShortlistDeveloper } from '../../../services/matching.service'
import { apiErrorMessage } from '../../../lib/validation'
import './matches.css'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

const ratingLine = (r: { average: number; completedProjects: number }) =>
  r.completedProjects > 0 && r.average > 0
    ? `Rated ${r.average.toFixed(1)} across ${r.completedProjects} project${r.completedProjects > 1 ? 's' : ''}`
    : 'No client ratings yet'

const challengeLine = (c: { passed: number; attempted: number }) =>
  c.passed > 0 ? `Passed ${c.passed} portfolio challenge${c.passed > 1 ? 's' : ''}` : 'No portfolio challenges yet'

const INVITE_LABEL: Record<string, string> = {
  INVITED: 'Invitation sent',
  ACTIVE: 'Accepted, negotiating',
  DECLINED: 'Declined',
  AGREED: 'Price agreed',
  FAILED: 'No agreement',
}

/**
 * UC-04 client view: the ranked shortlist (Assistive AI). The client reads why
 * each developer was picked, opens full profiles, and decides whom to invite.
 */
export const MatchesPage: React.FC = () => {
  const { id = '' } = useParams()
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  const [profileOf, setProfileOf] = useState<ShortlistDeveloper | null>(null)

  const token = async () => {
    const t = await getToken()
    if (!t) throw new Error('Your session has expired. Please sign in again.')
    return t
  }

  const shortlist = useQuery({
    queryKey: ['matching', id],
    queryFn: async () => matchingService.shortlist(id, await token()),
    refetchOnWindowFocus: false,
    retry: 1,
  })

  const refresh = useMutation({
    mutationFn: async () => matchingService.refresh(id, await token()),
    onSuccess: (data) => queryClient.setQueryData(['matching', id], data),
  })

  const invite = useMutation({
    mutationFn: async (developerId: string) => matchingService.invite(id, developerId, await token()),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['matching', id] }),
  })

  if (shortlist.isLoading) {
    return (
      <div className="mt-page">
        <Skeleton variant="text" width={280} height={48} />
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          Comparing your brief with developer profiles…
        </Typography>
        <div className="mt-grid">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={280} />
          ))}
        </div>
      </div>
    )
  }

  if (shortlist.isError || !shortlist.data) {
    return (
      <div className="mt-page">
        <Alert severity="error" icon={<AlertCircle size={22} />} sx={{ mb: 2 }}>
          {apiErrorMessage(shortlist.error, 'The shortlist could not be loaded.')}
        </Alert>
        <Button component={Link} to={`/client/projects/${id}/estimate`} variant="outlined" startIcon={<ArrowLeft size={18} />}>
          Back to the estimate
        </Button>
      </div>
    )
  }

  const s = shortlist.data
  const invitedCount = s.developers.filter((d) => d.invitation && d.invitation !== 'DECLINED').length

  return (
    <div className="mt-page">
      <Button component={Link} to={`/client/projects/${id}/estimate`} startIcon={<ArrowLeft size={18} />} sx={{ ml: -1.5, mb: 1 }}>
        Back to the estimate
      </Button>

      <header className="mt-head">
        <div>
          <Typography variant="h4" component="h1">
            Developers for {s.projectTitle}
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mt: 1, maxWidth: 680 }}>
            Ranked by how well each profile fits your brief, the skills it covers, and their track record. You choose who
            to invite. Nobody is contacted until you do.
          </Typography>
        </div>
        <Button
          variant="outlined"
          startIcon={<RefreshCw size={18} />}
          onClick={() => refresh.mutate()}
          disabled={refresh.isPending}
        >
          {refresh.isPending ? 'Refreshing…' : 'Refresh shortlist'}
        </Button>
      </header>

      {s.fallback && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          The AI ranking is unavailable right now, so this is a plain list of developers whose skill tags match your brief,
          in alphabetical order. It is not ranked.
        </Alert>
      )}
      {!s.fallback && s.developers.length > 0 && (
        <Alert severity="info" icon={<Users size={22} />} sx={{ mb: 2 }}>
          Up to {s.fairness.shortlistSize - s.fairness.maxEstablished} of {s.fairness.shortlistSize} places are kept for
          developers who are newer to AiM, so the same few profiles don&apos;t take every shortlist.
          {s.fairness.capRelaxed && ' There were not enough newer developers for this brief, so more established ones fill those places.'}
        </Alert>
      )}
      {refresh.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {apiErrorMessage(refresh.error, 'Could not refresh the shortlist.')}
        </Alert>
      )}
      {invite.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {apiErrorMessage(invite.error, 'Could not send the invitation.')}
        </Alert>
      )}

      {s.developers.length === 0 ? (
        <Card className="mt-empty">
          <CardContent>
            <Typography variant="h6" component="h2">
              No developers match this brief yet
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              We only list developers who are verified, open to work and have skill tags on their profile. Try refreshing
              later as more developers join.
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-grid">
          {s.developers.map((d) => (
            <Card key={d.developerId} className="mt-card" component="article" aria-label={d.name}>
              <CardContent sx={{ flex: 1 }}>
                <div className="mt-card__top">
                  <Avatar src={d.avatarUrl ?? undefined} sx={{ width: 52, height: 52 }}>
                    {initials(d.name)}
                  </Avatar>
                  <div className="mt-card__who">
                    <Typography variant="subtitle1" component="h2" sx={{ lineHeight: 1.3 }}>
                      {d.name}
                    </Typography>
                    {d.headline && (
                      <Typography variant="body2" color="text.secondary" className="mt-clamp">
                        {d.headline}
                      </Typography>
                    )}
                  </div>
                  {d.matchPercent !== null && (
                    <Tooltip title="Combined fit: brief similarity, skill coverage and track record">
                      <span className="mt-score" style={{ '--p': d.matchPercent } as React.CSSProperties}>
                        <span>{d.matchPercent}%</span>
                      </span>
                    </Tooltip>
                  )}
                </div>

                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', my: 2 }}>
                  {d.isNewcomer && <Chip size="small" color="info" label="New to AiM" />}
                  <Chip
                    size="small"
                    variant="outlined"
                    color={d.available ? 'success' : 'default'}
                    label={d.available ? 'Available' : 'Busy'}
                  />
                  {d.activeProjects > 0 && (
                    <Chip size="small" variant="outlined" label={`${d.activeProjects} active project${d.activeProjects > 1 ? 's' : ''}`} />
                  )}
                </Stack>

                <ul className="mt-reasons">
                  {d.reasons.map((r) => (
                    <li key={r}>
                      <Check size={18} />
                      {r}
                    </li>
                  ))}
                </ul>

                <div className="mt-skills">
                  {d.skills.slice(0, 8).map((sk) => {
                    const hit = d.matchedSkills.some((m) => m === sk.toLowerCase() || sk.toLowerCase().includes(m))
                    return (
                      <Chip
                        key={sk}
                        size="small"
                        label={sk}
                        variant={hit ? 'filled' : 'outlined'}
                        color={hit ? 'secondary' : 'default'}
                      />
                    )
                  })}
                </div>

                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
                  {ratingLine(d.rating)} · {challengeLine(d.challenges)}
                </Typography>
              </CardContent>

              <CardActions sx={{ px: 2, pb: 2, gap: 1, flexWrap: 'wrap' }}>
                <Button variant="text" onClick={() => setProfileOf(d)}>
                  View profile
                </Button>
                <Box sx={{ flex: 1 }} />
                {d.invitation ? (
                  <Chip
                    icon={d.invitation === 'DECLINED' ? <X size={16} /> : <BadgeCheck size={16} />}
                    color={d.invitation === 'DECLINED' ? 'default' : 'success'}
                    variant="outlined"
                    label={INVITE_LABEL[d.invitation] ?? d.invitation}
                  />
                ) : (
                  <Button
                    variant="contained"
                    startIcon={<Handshake size={20} />}
                    disabled={invite.isPending || invitedCount >= 3}
                    onClick={() => invite.mutate(d.developerId)}
                  >
                    Invite to negotiate
                  </Button>
                )}
              </CardActions>
            </Card>
          ))}
        </div>
      )}

      {s.developers.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 3 }}>
          You can have up to 3 open invitations at a time. A developer who accepts moves on to the private price
          negotiation, where neither side sees the other&apos;s budget.
        </Typography>
      )}

      {profileOf && (
        <DeveloperProfileDialog projectId={id} dev={profileOf} onClose={() => setProfileOf(null)} getToken={token} />
      )}
    </div>
  )
}

/** FR-MAT-06: the full profile, without contact details (NFR-PRIV-03). */
const DeveloperProfileDialog: React.FC<{
  projectId: string
  dev: ShortlistDeveloper
  onClose: () => void
  getToken: () => Promise<string>
}> = ({ projectId, dev, onClose, getToken }) => {
  const profile = useQuery({
    queryKey: ['matching', projectId, 'developer', dev.developerId],
    queryFn: async () => matchingService.developer(projectId, dev.developerId, await getToken()),
  })
  const p = profile.data

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="mt-profile-title" scroll="paper">
      <DialogTitle id="mt-profile-title" sx={{ display: 'flex', alignItems: 'center', gap: 2, pr: 7 }}>
        <Avatar src={dev.avatarUrl ?? undefined} sx={{ width: 48, height: 48 }}>
          {initials(dev.name)}
        </Avatar>
        <span>
          {dev.name}
          {p?.verified && (
            <Chip size="small" color="success" variant="outlined" icon={<BadgeCheck size={16} />} label="Verified" sx={{ ml: 1 }} />
          )}
        </span>
        <IconButton aria-label="Close" onClick={onClose} sx={{ position: 'absolute', right: 12, top: 12 }}>
          <X size={22} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {profile.isLoading ? (
          <Stack spacing={1}>
            <Skeleton variant="text" />
            <Skeleton variant="text" />
            <Skeleton variant="rounded" height={80} />
          </Stack>
        ) : profile.isError || !p ? (
          <Alert severity="error">{apiErrorMessage(profile.error, 'Could not load this profile.')}</Alert>
        ) : (
          <Stack spacing={2.5}>
            {p.bio && <Typography variant="body1">{p.bio}</Typography>}
            <div>
              <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
                Skills
              </Typography>
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                {p.skills.map((s) => (
                  <Chip key={s} size="small" variant="outlined" label={s} />
                ))}
              </Stack>
            </div>
            <div className="mt-facts">
              <div>
                <span>Availability</span>
                <strong>{p.available ? 'Open to new work' : 'Busy'}</strong>
              </div>
              <div>
                <span>Track record</span>
                <strong>{ratingLine(p.rating)}</strong>
              </div>
              <div>
                <span>Active projects</span>
                <strong>{p.activeProjects}</strong>
              </div>
              <div>
                <span>On AiM since</span>
                <strong>{new Date(p.memberSince).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
              </div>
            </div>
            <div>
              <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
                Portfolio
              </Typography>
              {p.portfolio.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No portfolio items yet.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {p.portfolio.map((item) => (
                    <div key={item.title} className="mt-portfolio">
                      <strong>{item.title}</strong>
                      <Typography variant="body2" color="text.secondary">
                        {item.description}
                      </Typography>
                      {item.url && (
                        <a href={item.url} target="_blank" rel="noreferrer">
                          View <ExternalLink size={14} />
                        </a>
                      )}
                    </div>
                  ))}
                </Stack>
              )}
            </div>
            <div>
              <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
                Portfolio challenges
              </Typography>
              {p.challenges.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No portfolio challenges attempted yet.
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {p.challenges.map((c, i) => (
                    <Stack key={i} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <Chip
                        size="small"
                        label={c.status === 'PASSED' ? 'Passed' : c.status === 'FAILED' ? 'Not passed' : 'In review'}
                        color={c.status === 'PASSED' ? 'success' : 'default'}
                        variant="outlined"
                      />
                      <Typography variant="body2">{c.title}</Typography>
                    </Stack>
                  ))}
                </Stack>
              )}
            </div>
            <Typography variant="caption" color="text.secondary">
              Contact details stay private. You talk to developers through AiM once they accept your invitation.
            </Typography>
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}

export default MatchesPage
