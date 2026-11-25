import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Invitation } from '../services/matching.service'
import type { CostEstimate } from '../services/pricing.service'

vi.mock('@clerk/react', () => ({ useAuth: () => ({ getToken: async () => 't' }) }))
vi.mock('../hooks/useAiMAuth', () => ({
  useAiMAuth: () => ({
    refetchUser: vi.fn(),
    aimUser: {
      id: 'u',
      clerkId: 'c',
      email: 'dev@example.com',
      role: 'DEVELOPER',
      isVerified: true,
      profile: {
        id: 'p',
        userId: 'u',
        name: 'Jawad Khan',
        bio: 'Full-Stack Developer (MERN)',
        avatarUrl: null,
        skills: ['React', 'Node.js', 'MongoDB'],
        phone: null,
        location: 'Lahore',
        ratingAvg: 0,
        available: true,
      },
    },
  }),
}))

const estimate = (min: number, max: number, point: number): CostEstimate =>
  ({
    minBudget: min,
    maxBudget: max,
    pointBudget: point,
    currency: 'PKR',
    estimatedDaysMin: 10,
    estimatedDaysMax: 18,
    lineItems: [
      { label: 'Room booking', cost: point * 0.6, days: 6, share: 0.6 },
      { label: 'Admin panel', cost: point * 0.4, days: 4, share: 0.4 },
    ],
  }) as CostEstimate

const invite = (id: string, status: Invitation['status'], title: string, est: CostEstimate | null): Invitation => ({
  invitationId: id,
  status,
  invitedAt: new Date().toISOString(),
  project: {
    id,
    title,
    description: 'A booking system for a small hotel.',
    deliverables: ['Room booking', 'Admin panel'],
    techRequirements: ['React', 'Node.js', 'PostgreSQL', 'Web browser based application'],
    timeline: '1 month',
    clientName: 'Sameer Ali',
  },
  estimate: est,
})

const invitationsMock = vi.fn()
vi.mock('../services/matching.service', async (orig) => ({
  ...(await orig<typeof import('../services/matching.service')>()),
  matchingService: { invitations: (...a: unknown[]) => invitationsMock(...a) },
}))

const { DeveloperDashboardPage } = await import('../pages/developer/DeveloperDashboardPage')
const { ProfilePreview } = await import('../pages/developer/ProfilePreview')
const { isKnownSkill, matchSkills } = await import('../components/profile/profileSuggestions')

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <DeveloperDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )

describe('developer dashboard', () => {
  beforeEach(() => localStorage.clear())

  it('matches brief requirements to profile skills, including short forms', () => {
    const hits = matchSkills(['ReactJS', 'Node.js backend', 'Java', 'PostgreSQL'], ['React', 'node', 'JavaScript'])
    expect([...hits]).toEqual(['ReactJS', 'Node.js backend'])
  })

  it('tells real skills apart from descriptions in tech requirements', () => {
    expect(isKnownSkill('Node.js backend')).toBe(true)
    expect(isKnownSkill('postgres')).toBe(true)
    expect(isKnownSkill('Web browser based application')).toBe(false)
  })

  const panelOf = (row: HTMLElement) => document.getElementById(row.getAttribute('aria-controls')!)!

  it('lists invitations by what needs an answer, opening the new one with its estimate and skill fit', async () => {
    invitationsMock.mockResolvedValue([
      invite('a', 'AGREED', 'School Portal', estimate(136000, 210000, 170000)),
      invite('b', 'INVITED', 'Hotel Management System', estimate(91000, 142000, 112000)),
      invite('c', 'DECLINED', 'Old Shop Website', null),
    ])
    renderPage()
    const hotel = await screen.findByRole('button', { name: /Hotel Management System/ })
    const school = screen.getByRole('button', { name: /School Portal/ })
    expect(hotel.compareDocumentPosition(school) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(hotel).getByText('New')).toBeInTheDocument()

    // The waiting invitation opens by itself; the agreed one stays closed.
    expect(hotel).toHaveAttribute('aria-expanded', 'true')
    expect(school).toHaveAttribute('aria-expanded', 'false')
    const panel = panelOf(hotel)
    expect(within(panel).getByRole('img', { name: 'Range PKR 91,000 to PKR 142,000' })).toBeInTheDocument()
    expect(within(panel).getByText('2 of 3 on your profile')).toBeInTheDocument()
    expect(within(panel).getByText('Web browser based application')).toHaveClass('is-note')
    expect(within(panel).getAllByRole('listitem').map((li) => li.textContent)).toContain('01Room booking')
    expect(within(panel).getByRole('list', { name: 'Where the money goes' })).toHaveTextContent('Admin panel')
    expect(within(panel).getByRole('link', { name: /read and respond/i })).toBeInTheDocument()

    // Closed ones wait behind a toggle.
    expect(screen.queryByRole('button', { name: /Old Shop Website/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 closed invitation' }))
    expect(screen.getByRole('button', { name: /Old Shop Website/ })).toBeInTheDocument()

    const glance = screen.getByRole('region', { name: /at a glance/i })
    expect(within(glance).getByText('PKR 112,000')).toBeInTheDocument()
  })

  it('opening a row clears its New tag and remembers it, without moving it', async () => {
    invitationsMock.mockResolvedValue([
      invite('b', 'INVITED', 'Hotel Management System', estimate(91000, 142000, 112000)),
      invite('d', 'INVITED', 'Clinic App', estimate(150000, 230000, 190000)),
    ])
    renderPage()
    const clinic = await screen.findByRole('button', { name: /Clinic App/ })
    fireEvent.click(clinic)
    expect(clinic).toHaveAttribute('aria-expanded', 'true')
    expect(within(clinic).queryByText('New')).toBeNull()
    expect(JSON.parse(localStorage.getItem('aim.dev.seenInvitations') ?? '[]')).toEqual(['d'])
    const rows = screen.getAllByRole('button', { name: /Hotel Management System|Clinic App/ })
    expect(rows[1]).toBe(clinic)
  })

  it('explains what happens next when there are no invitations', async () => {
    invitationsMock.mockResolvedValue([])
    renderPage()
    expect(await screen.findByRole('heading', { name: 'No invitations yet' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /at a glance/i })).getByText('None yet')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Profile checklist' })).toHaveAttribute('aria-valuenow', '6')
  })
})

describe('profile preview', () => {
  const renderPreview = (avatarUrl: string | null) =>
    render(
      <MemoryRouter>
        <ProfilePreview
          name="Jawad"
          headline="React Native Developer"
          avatarUrl={avatarUrl}
          location="Faisalabad"
          rating={0}
          skills={['Mobile App Development', 'UI/UX Design', 'GraphQL', 'Next.js', 'React', 'Odoo']}
          verified
          available
        />
      </MemoryRouter>,
    )

  it('shows the initial when the photo fails to load', () => {
    const { container } = renderPreview('https://example.com/broken.png')
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('J')).toBeInTheDocument()
  })

  it('groups skills by kind and shows real facts, without a heading', () => {
    renderPreview(null)
    expect(screen.queryByText(/how clients see you/i)).toBeNull()
    expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/profile')
    const skills = screen.getByLabelText('Your skills')
    expect(within(skills).getByText('Frontend').parentElement).toHaveTextContent('Next.jsReact')
    expect(within(skills).getByText('Other').parentElement).toHaveTextContent('Odoo')
    expect(screen.getByText('Faisalabad')).toBeInTheDocument()
    expect(screen.getByText('None yet')).toBeInTheDocument()
    expect(screen.getByText('6')).toBeInTheDocument()
    expect(screen.getByText('Available for work')).toBeInTheDocument()
  })
})
