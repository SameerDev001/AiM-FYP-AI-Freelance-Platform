import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Shortlist } from '../services/matching.service'

vi.mock('@clerk/react', () => ({ useAuth: () => ({ getToken: async () => 't' }) }))

const api = {
  shortlist: vi.fn(),
  refresh: vi.fn(),
  developer: vi.fn(),
  invite: vi.fn().mockResolvedValue({ invitationId: 'n1', status: 'INVITED' }),
  invitations: vi.fn(),
  respond: vi.fn().mockResolvedValue({ invitationId: 'n1', status: 'ACTIVE' }),
}
vi.mock('../services/matching.service', () => ({ matchingService: api }))

const { MatchesPage } = await import('../pages/client/matches/MatchesPage')
const { InvitationsPage } = await import('../pages/developer/InvitationsPage')

const dev = (over: Partial<Shortlist['developers'][number]> = {}): Shortlist['developers'][number] => ({
  developerId: 'd1',
  rank: 1,
  name: 'Ayesha Khan',
  headline: 'Full-stack developer in Lahore.',
  avatarUrl: null,
  skills: ['React', 'NestJS'],
  matchedSkills: ['react', 'nestjs'],
  available: true,
  rating: { average: 0, completedProjects: 0 },
  challenges: { passed: 0, attempted: 0 },
  activeProjects: 0,
  matchPercent: 78,
  skillCoverage: 1,
  reasons: ['Profile closely matches what your brief describes', 'Lists react, nestjs, which your brief needs'],
  isNewcomer: false,
  invitation: null,
  memberSince: new Date().toISOString(),
  ...over,
})

const shortlist = (over: Partial<Shortlist> = {}): Shortlist => ({
  projectId: 'p1',
  projectTitle: 'Clinic booking website',
  source: 'VECTOR',
  fallback: false,
  generatedAt: new Date().toISOString(),
  fairness: { shortlistSize: 5, maxEstablished: 3, newcomerPlaces: 1, capRelaxed: false },
  developers: [dev(), dev({ developerId: 'd2', name: 'Bilal Ahmed', isNewcomer: true, matchPercent: 64 })],
  ...over,
})

const renderAt = (ui: React.ReactElement, path = '/client/projects/p1/matches', pattern = '/client/projects/:id/matches') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={pattern} element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

describe('UC-04 client shortlist', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows ranked developers with reasons and the fairness note (FR-MAT-03/05)', async () => {
    api.shortlist.mockResolvedValue(shortlist())
    renderAt(<MatchesPage />)
    expect(await screen.findByRole('heading', { name: /developers for clinic booking website/i })).toBeInTheDocument()
    const ayesha = screen.getByRole('article', { name: 'Ayesha Khan' })
    expect(within(ayesha).getByText(/closely matches/i)).toBeInTheDocument()
    expect(within(ayesha).getByText('78%')).toBeInTheDocument()
    expect(within(screen.getByRole('article', { name: 'Bilal Ahmed' })).getByText(/new to aim/i)).toBeInTheDocument()
    expect(screen.getByText(/places are kept for developers who are newer to aim/i)).toBeInTheDocument()
  })

  it('labels the keyword fallback as unranked (FR-MAT-08)', async () => {
    api.shortlist.mockResolvedValue(shortlist({ source: 'KEYWORD', fallback: true, developers: [dev({ matchPercent: null })] }))
    renderAt(<MatchesPage />)
    expect(await screen.findByText(/it is not ranked/i)).toBeInTheDocument()
    expect(screen.queryByText('78%')).not.toBeInTheDocument()
  })

  it('opens the full profile and lets the client invite (FR-MAT-06/07)', async () => {
    api.shortlist.mockResolvedValue(shortlist())
    api.developer.mockResolvedValue({
      developerId: 'd1',
      name: 'Ayesha Khan',
      bio: 'I build booking systems.',
      avatarUrl: null,
      skills: ['React'],
      available: true,
      verified: true,
      memberSince: new Date().toISOString(),
      rating: { average: 0, completedProjects: 0 },
      activeProjects: 0,
      portfolio: [{ title: 'Salon bookings', description: 'Online booking for a salon', url: null }],
      challenges: [],
    })
    renderAt(<MatchesPage />)
    const ayesha = await screen.findByRole('article', { name: 'Ayesha Khan' })
    fireEvent.click(within(ayesha).getByRole('button', { name: /view profile/i }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Salon bookings')).toBeInTheDocument()
    expect(within(dialog).getByText(/contact details stay private/i)).toBeInTheDocument()
    fireEvent.click(within(dialog).getAllByRole('button', { name: /^close$/i })[0])

    fireEvent.click(within(ayesha).getByRole('button', { name: /invite to negotiate/i }))
    await waitFor(() => expect(api.invite).toHaveBeenCalledWith('p1', 'd1', 't'))
  })

  it('shows the invitation state instead of the button once invited', async () => {
    api.shortlist.mockResolvedValue(shortlist({ developers: [dev({ invitation: 'INVITED' })] }))
    renderAt(<MatchesPage />)
    expect(await screen.findByText(/invitation sent/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /invite to negotiate/i })).not.toBeInTheDocument()
  })
})

describe('UC-04 developer invitations', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the brief and estimate, and accepting opens negotiation', async () => {
    api.invitations.mockResolvedValue([
      {
        invitationId: 'n1',
        status: 'INVITED',
        invitedAt: new Date().toISOString(),
        project: {
          id: 'p1',
          title: 'Clinic booking website',
          description: 'Patients book appointments online.',
          deliverables: ['Patient booking screen'],
          techRequirements: ['React'],
          timeline: '6 weeks',
          clientName: 'Dr. Sana',
        },
        estimate: { minBudget: 742560, maxBudget: 1004640, currency: 'PKR', estimatedDaysMin: 23, estimatedDaysMax: 32 },
      },
    ])
    renderAt(<InvitationsPage />, '/developer/invitations', '/developer/invitations')
    const card = await screen.findByRole('article', { name: 'Clinic booking website' })
    expect(within(card).getByText(/from dr\. sana/i)).toBeInTheDocument()
    expect(within(card).getByText(/PKR 742,560/)).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: /accept and negotiate/i }))
    await waitFor(() => expect(api.respond).toHaveBeenCalledWith('n1', true, 't'))
  })
})
