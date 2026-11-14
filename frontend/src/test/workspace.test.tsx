import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ProjectBrief } from '../services/scoping.service'
import type { AiMAuthValue } from '../context/authContext'

let auth: Partial<AiMAuthValue>
vi.mock('../hooks/useAiMAuth', () => ({ useAiMAuth: () => auth }))
const ssoMock = vi.fn().mockResolvedValue({ error: null })
const signInPassword = vi.fn().mockResolvedValue({ error: null })
const signInFinalize = vi.fn().mockResolvedValue({ error: null })
const signUpPassword = vi.fn().mockResolvedValue({ error: null })
const sendEmailCode = vi.fn().mockResolvedValue({ error: null })
const verifyEmailCode = vi.fn().mockResolvedValue({ error: null })
const signUpFinalize = vi.fn().mockResolvedValue({ error: null })
vi.mock('@clerk/react', () => ({
  useAuth: () => ({ getToken: async () => 't' }),
  useSignUp: () => ({
    signUp: {
      password: signUpPassword,
      status: 'complete',
      verifications: { sendEmailCode, verifyEmailCode },
      finalize: signUpFinalize,
    },
  }),
  useClerk: () => ({ openUserProfile: vi.fn(), openSignIn: vi.fn() }),
  useSignIn: () => ({ signIn: { sso: ssoMock, password: signInPassword, status: 'complete', finalize: signInFinalize } }),
}))

const updateProfileMock = vi.fn().mockResolvedValue({})
vi.mock('../services/auth.service', async (orig) => ({
  ...(await orig<typeof import('../services/auth.service')>()),
  authService: { updateProfile: (...a: unknown[]) => updateProfileMock(...a) },
}))

const listMock = vi.fn()
vi.mock('../services/scoping.service', async (orig) => ({
  ...(await orig<typeof import('../services/scoping.service')>()),
  scopingService: { list: (...a: unknown[]) => listMock(...a), create: vi.fn() },
}))

const { ClientDashboardPage } = await import('../pages/client/ClientDashboardPage')
const { OnboardingPage } = await import('../pages/auth/OnboardingPage')
const { LoginPage } = await import('../pages/auth/LoginPage')
const { RegisterPage } = await import('../pages/auth/RegisterPage')
const { HomeGate } = await import('../components/auth/HomeGate')

const brief = (over: Partial<ProjectBrief>): ProjectBrief => ({
  id: 'p',
  title: 'Untitled',
  description: '',
  deliverables: [],
  timeline: null,
  techRequirements: [],
  targetUsers: null,
  milestones: [],
  completenessScore: 30,
  fieldCoverage: null,
  missingInfo: [],
  scopingMode: 'AI',
  status: 'DRAFT',
  isFrozen: false,
  briefHash: null,
  lockedAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  lockThreshold: 80,
  canLock: false,
  ...over,
})

const wrap = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )

describe('Client projects: search and filters', () => {
  beforeEach(() => {
    auth = { aimUser: null }
    listMock.mockResolvedValue({
      aiAvailable: true,
      projects: [
        brief({ id: 'a', title: 'Clinic booking app', techRequirements: ['React'], completenessScore: 40 }),
        brief({ id: 'b', title: 'Online clothing store', completenessScore: 90 }),
        brief({ id: 'c', title: 'Sales dashboard', isFrozen: true, status: 'SCOPED', completenessScore: 95 }),
      ],
    })
  })

  it('filters by status tab and shows counts', async () => {
    wrap(<ClientDashboardPage />)
    await screen.findByText('Clinic booking app')
    const tabs = screen.getByRole('tablist', { name: /filter projects/i })
    expect(within(tabs).getByRole('tab', { name: /ready to lock/i })).toHaveTextContent('1')

    fireEvent.click(within(tabs).getByRole('tab', { name: /^locked/i }))
    // The "next step" card above the list may feature a project too, so look in the list only.
    const projects = screen.getByRole('region', { name: /your projects/i })
    expect(within(projects).getByText('Sales dashboard')).toBeInTheDocument()
    expect(within(projects).queryByText('Clinic booking app')).not.toBeInTheDocument()
  })

  it('searches title and tech, and offers to clear when nothing matches', async () => {
    wrap(<ClientDashboardPage />)
    await screen.findByText('Clinic booking app')
    const box = screen.getByRole('searchbox', { name: /search your projects/i })
    const projects = screen.getByRole('region', { name: /your projects/i })

    fireEvent.change(box, { target: { value: 'react' } })
    expect(within(projects).getByText('Clinic booking app')).toBeInTheDocument()
    expect(within(projects).queryByText('Online clothing store')).not.toBeInTheDocument()

    fireEvent.change(box, { target: { value: 'zzz' } })
    expect(within(projects).getByText(/no projects match/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /clear filters/i }))
    expect(within(projects).getByText('Online clothing store')).toBeInTheDocument()
  })

  it('puts the most useful next step first: a brief that is ready to lock', async () => {
    wrap(<ClientDashboardPage />)
    const next = await screen.findByRole('region', { name: /online clothing store/i })
    expect(within(next).getByText(/ready to lock/i)).toBeInTheDocument()
    expect(within(next).getByRole('link', { name: /review and lock/i })).toHaveAttribute('href', '/client/projects/b')
  })

  it('counts projects at each stage and filters the list from the journey strip', async () => {
    wrap(<ClientDashboardPage />)
    await screen.findByText('Clinic booking app')
    const journey = screen.getByRole('navigation', { name: /projects at each stage/i })
    expect(within(journey).getByRole('button', { name: /^scoping: 1 project/i })).toBeEnabled()
    expect(within(journey).getByRole('button', { name: /^matching: 0 projects/i })).toBeDisabled()

    fireEvent.click(within(journey).getByRole('button', { name: /^estimated: 1 project/i }))
    const projects = screen.getByRole('region', { name: /your projects/i })
    expect(within(projects).getByText('Sales dashboard')).toBeInTheDocument()
    expect(within(projects).queryByText('Clinic booking app')).not.toBeInTheDocument()
  })
})

describe('Onboarding (one screen, one request)', () => {
  const sync = vi.fn()
  const signOut = vi.fn()
  const clerkUser = (verified = true, metadataRole?: string) =>
    ({
      fullName: 'Ayesha Khan',
      firstName: 'Ayesha',
      unsafeMetadata: metadataRole ? { role: metadataRole } : {},
      primaryEmailAddress: {
        emailAddress: 'ayesha@example.pk',
        verification: { status: verified ? 'verified' : 'unverified' },
      },
      reload: vi.fn(),
    }) as unknown as AiMAuthValue['clerkUser']

  const renderOnboarding = () =>
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/client" element={<p>client workspace</p>} />
          <Route path="/developer" element={<p>developer workspace</p>} />
        </Routes>
      </MemoryRouter>,
    )

  beforeEach(() => {
    sessionStorage.clear()
    sync.mockReset().mockResolvedValue({ role: 'CLIENT' })
    signOut.mockReset()
    auth = {
      aimUser: null,
      clerkUser: clerkUser(),
      syncOrCreateUser: sync as unknown as AiMAuthValue['syncOrCreateUser'],
      signOut: signOut as unknown as AiMAuthValue['signOut'],
    }
  })

  it('asks for the account type when none was chosen at sign-up, without sending anything', () => {
    renderOnboarding()
    expect(screen.getByRole('heading', { name: /finish setting up your account/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/display name/i)).toHaveValue('Ayesha Khan')

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))

    expect(screen.getByText(/choose whether you want to hire or to work/i)).toBeInTheDocument()
    expect(sync).not.toHaveBeenCalled()
  })

  it('sends everything in one request and lands in the client workspace', async () => {
    renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: /i want to hire/i }))
    fireEvent.change(screen.getByLabelText(/city/i), { target: { value: '  Lahore ' } })
    fireEvent.click(screen.getByRole('button', { name: /continue as client/i }))

    expect(await screen.findByText('client workspace')).toBeInTheDocument()
    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledWith({
      role: 'CLIENT',
      name: 'Ayesha Khan',
      bio: undefined,
      phone: undefined,
      location: 'Lahore',
      skills: undefined,
    })
  })

  it('preselects the role chosen at sign-up and sends developer skills as tags', async () => {
    auth = { ...auth, clerkUser: clerkUser(true, 'DEVELOPER') }
    sync.mockResolvedValue({ role: 'DEVELOPER' })
    renderOnboarding()

    fireEvent.change(screen.getByLabelText(/skills/i), { target: { value: 'React, NestJS,, ' } })
    fireEvent.click(screen.getByRole('button', { name: /continue as developer/i }))

    expect(await screen.findByText('developer workspace')).toBeInTheDocument()
    expect(sync).toHaveBeenCalledWith(expect.objectContaining({ role: 'DEVELOPER', skills: ['React', 'NestJS'] }))
  })

  it('asks a developer with an unverified email to verify first, without sending anything', () => {
    auth = { ...auth, clerkUser: clerkUser(false, 'DEVELOPER') }
    renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: /continue as developer/i }))

    expect(screen.getByText(/verify your email to join as a developer/i)).toBeInTheDocument()
    expect(sync).not.toHaveBeenCalled()
  })

  it('shows field errors next to the field, not after a request', () => {
    renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: /i want to hire/i }))
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: 'call me' } })
    fireEvent.click(screen.getByRole('button', { name: /continue as client/i }))

    expect(screen.getByText(/7.20 digits/i)).toBeInTheDocument()
    expect(sync).not.toHaveBeenCalled()
  })

  it('shows the server error and lets the user try again', async () => {
    sync.mockRejectedValueOnce({ response: { status: 503, data: { message: 'Could not reach the sign-in service.' } } })
    renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: /i want to hire/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue as client/i }))

    expect(await screen.findByText(/could not reach the sign-in service/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /continue as client/i })).toBeEnabled()
  })

  it('lets someone on the wrong account sign out', () => {
    renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: /not you\? sign out/i }))
    expect(signOut).toHaveBeenCalledWith('/login')
  })

  it('sends an existing account straight to its workspace', () => {
    auth = { ...auth, aimUser: { role: 'CLIENT' } as AiMAuthValue['aimUser'] }
    renderOnboarding()
    expect(screen.getByText('client workspace')).toBeInTheDocument()
  })
})

describe('Account details and access', () => {
  beforeEach(() => {
    updateProfileMock.mockClear()
    ssoMock.mockClear()
    auth = {
      aimUser: null,
      refetchUser: vi.fn(),
      clerkUser: {
        fullName: 'Bilal Ahmed',
        unsafeMetadata: { role: 'DEVELOPER' },
        primaryEmailAddress: { emailAddress: 'bilal@example.pk', verification: { status: 'verified' } },
      } as unknown as AiMAuthValue['clerkUser'],
      syncOrCreateUser: vi.fn().mockResolvedValue({ role: 'DEVELOPER' }) as unknown as AiMAuthValue['syncOrCreateUser'],
    }
  })

  // City, phone and skills during onboarding are covered by
  // "Onboarding (one screen, one request)" above: they now go in the sync request.

  it('signs in with email and password, or hands off to GitHub', async () => {
    wrap(<LoginPage />)
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'ayesha@example.pk' } })
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'correct horse' } })
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }))
    await waitFor(() => expect(signInFinalize).toHaveBeenCalled())
    expect(signInPassword).toHaveBeenCalledWith({ emailAddress: 'ayesha@example.pk', password: 'correct horse' })

    fireEvent.click(screen.getByRole('button', { name: /continue with github/i }))
    expect(ssoMock).toHaveBeenCalledWith(
      expect.objectContaining({ strategy: 'oauth_github', redirectUrl: '/onboarding', redirectCallbackUrl: '/sso-callback' }),
    )
  })

  it('signs up with email and password, then verifies the emailed code', async () => {
    render(
      <MemoryRouter initialEntries={['/register?as=developer']}>
        <RegisterPage />
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Bilal Ahmed Khan' } })
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'bilal@example.pk' } })
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'longenough1' } })
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'different1' } })
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
    expect(screen.getByText(/passwords don't match/i)).toBeInTheDocument()
    expect(signUpPassword).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'longenough1' } })
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
    await screen.findByRole('heading', { name: /check your email/i })
    expect(signUpPassword).toHaveBeenCalledWith({
      emailAddress: 'bilal@example.pk',
      password: 'longenough1',
      firstName: 'Bilal',
      lastName: 'Ahmed Khan',
      unsafeMetadata: { role: 'DEVELOPER' },
    })
    expect(sendEmailCode).toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/verification code/i), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: /verify and continue/i }))
    await waitFor(() => expect(signUpFinalize).toHaveBeenCalled())
    expect(verifyEmailCode).toHaveBeenCalledWith({ code: '123456' })
  })

  it('sends signed-in users from the marketing page to their dashboard', () => {
    auth = { isSignedIn: true, isLoading: false, role: 'CLIENT', needsOnboarding: false }
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomeGate />} />
          <Route path="/client" element={<p>client dashboard</p>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('client dashboard')).toBeInTheDocument()
  })
})

describe('Dashboard layout', () => {
  it('gives signed-in users a sidebar dashboard instead of the marketing header and footer', async () => {
    const { RootLayout } = await import('../layouts/RootLayout')
    auth = {
      isSignedIn: true,
      isLoading: false,
      role: 'CLIENT',
      needsOnboarding: false,
      aimUser: { email: 'ayesha@example.pk', role: 'CLIENT', profile: { name: 'Ayesha Khan' } } as unknown as AiMAuthValue['aimUser'],
      clerkUser: null,
      refetchUser: vi.fn(),
      signOut: vi.fn(),
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/client']}>
          <Routes>
            <Route path="/" element={<RootLayout />}>
              <Route path="client" element={<p>projects page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    // The dashboard shell is lazy-loaded, and jsdom has no wide viewport, so wait for the
    // modal (phone) drawer variant and open it first.
    fireEvent.click(await screen.findByRole('button', { name: /open navigation/i }))
    const side = await screen.findByRole('complementary', { name: /dashboard/i })
    expect(within(side).getByRole('link', { name: /projects/i })).toHaveAttribute('aria-current', 'page')
    expect(within(side).getByText('Negotiations')).toBeInTheDocument()
    expect(screen.getByText('projects page')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /post a project/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    expect(screen.getByRole('menuitem', { name: /sign out/i })).toBeInTheDocument()
  })
})
