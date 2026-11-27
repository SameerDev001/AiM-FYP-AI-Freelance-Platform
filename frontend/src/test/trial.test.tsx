import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AiMAuthValue } from '../context/authContext'
import type { TrialEvent } from '../services/trial.service'
import { TRIAL_TTL_MS, clearTrial, hasTrialToImport, readTrial, writeTrial } from '../lib/trialStore'

let auth: Partial<AiMAuthValue>
vi.mock('../hooks/useAiMAuth', () => ({ useAiMAuth: () => auth }))
vi.mock('@clerk/react', () => ({
  useAuth: () => ({ getToken: async () => 't' }),
  useClerk: () => ({ openSignIn: vi.fn() }),
}))

const statusMock = vi.fn()
const sendMock = vi.fn()
vi.mock('../services/trial.service', async (orig) => ({
  ...(await orig<typeof import('../services/trial.service')>()),
  trialService: { status: (...a: unknown[]) => statusMock(...a), send: (...a: unknown[]) => sendMock(...a) },
}))

const listMock = vi.fn()
const importMock = vi.fn()
vi.mock('../services/scoping.service', async (orig) => ({
  ...(await orig<typeof import('../services/scoping.service')>()),
  scopingService: {
    list: (...a: unknown[]) => listMock(...a),
    create: vi.fn(),
    importConversation: (...a: unknown[]) => importMock(...a),
  },
}))

const { TryPage } = await import('../pages/TryPage')
const { TrialImportNotice } = await import('../components/common/TrialImportNotice')

const brief = {
  title: 'Clinic booking website',
  description: 'Patients book appointments online.',
  deliverables: ['Booking screen', 'Doctor calendar', 'Card checkout'],
  timeline: '6 weeks',
  techRequirements: ['Works on phones'],
  targetUsers: 'Patients of one clinic',
  milestones: [],
  completenessScore: 60,
  fieldCoverage: { title: 1, description: 1, deliverables: 1, timeline: 0.5, techRequirements: 0.2 },
  missingInfo: ['Which payment methods to accept'],
  lockThreshold: 80,
  canLock: false,
}
const estimate = {
  currency: 'PKR',
  minBudget: 880_000,
  maxBudget: 1_190_000,
  pointBudget: 1_040_000,
  estimatedDaysMin: 31,
  estimatedDaysMax: 42,
}

/** A scripted server reply: the brief, a streamed answer, then the estimate. */
const replies = (events: TrialEvent[]) =>
  sendMock.mockImplementation(async (_turns: unknown, onEvent: (e: TrialEvent) => void) => {
    for (const e of events) onEvent(e)
  })
const goodReply: TrialEvent[] = [
  { event: 'brief', data: brief },
  { event: 'delta', data: { text: 'Got it: patients book online. ' } },
  { event: 'delta', data: { text: 'Which payment methods?' } },
  {
    event: 'done',
    data: { id: 'a1', role: 'ASSISTANT', content: 'Got it: patients book online. Which payment methods?', createdAt: '', aiGenerated: true },
  },
  { event: 'estimate', data: estimate },
]

const renderTry = (state?: { query: string }) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/try', state }]}>
      <Routes>
        <Route path="/try" element={<TryPage />} />
        <Route path="/client" element={<p>client dashboard</p>} />
      </Routes>
    </MemoryRouter>,
  )

const typeAndSend = (text: string) => {
  fireEvent.change(screen.getByLabelText(/message the scoping assistant/i), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: /send message/i }))
}

beforeEach(() => {
  localStorage.clear()
  auth = { isSignedIn: false, role: null }
  statusMock.mockReset().mockResolvedValue({ aiAvailable: true, maxMessages: 5 })
  sendMock.mockReset()
  listMock.mockReset().mockResolvedValue({ projects: [], aiAvailable: true })
  importMock.mockReset()
})

describe('guest trial page', () => {
  it('starts with the assistant and five free messages, no sign-in needed', async () => {
    renderTry()
    expect(screen.getByRole('heading', { level: 1, name: /try the brief builder, free/i })).toBeInTheDocument()
    expect(screen.getByText(/this is a free trial: no account needed/i)).toBeInTheDocument()
    expect(screen.getByText('5 of 5 free messages left')).toBeInTheDocument()
    await waitFor(() => expect(statusMock).toHaveBeenCalled())
    expect(screen.getByRole('link', { name: /create a free account/i })).toHaveAttribute('href', '/register?as=client')
  })

  it('builds the brief and a rough PKR estimate while chatting, and uses up one free message', async () => {
    replies(goodReply)
    renderTry()
    typeAndSend('A booking website for my clinic')

    const card = await screen.findByRole('region', { name: /your brief so far/i })
    expect(within(card).getByRole('heading', { name: 'Clinic booking website' })).toBeInTheDocument()
    expect(within(card).getByText('Card checkout')).toBeInTheDocument()
    expect(await screen.findByText(/which payment methods\?/i, { selector: 'p' })).toBeInTheDocument()

    // The estimate card shows rupees, rounded, with its honest caveat.
    expect(await screen.findByText(/PKR 880,000 to 1,190,000/)).toBeInTheDocument()
    expect(screen.getByText(/about PKR 1,040,000/)).toBeInTheDocument()
    expect(screen.getByText(/31 to 42 days/)).toBeInTheDocument()
    expect(screen.getByText(/not a quote/i)).toBeInTheDocument()

    expect(screen.getByText('4 of 5 free messages left')).toBeInTheDocument()
    // The whole conversation was sent, starting with the assistant's opening message.
    const sent = sendMock.mock.calls[0][0] as { role: string; content: string }[]
    expect(sent.map((t) => t.role)).toEqual(['assistant', 'user'])
    expect(sent[1].content).toBe('A booking website for my clinic')
  })

  it('keeps the trial in this browser, so a refresh does not lose it', async () => {
    replies(goodReply)
    const first = renderTry()
    typeAndSend('A booking website for my clinic')
    await screen.findByText(/PKR 880,000 to 1,190,000/)
    const stored = readTrial()!
    expect(stored.turns.map((t) => t.role)).toEqual(['assistant', 'user', 'assistant'])
    expect(stored.brief?.title).toBe('Clinic booking website')
    first.unmount()

    renderTry()
    expect(screen.getByText('4 of 5 free messages left')).toBeInTheDocument()
    expect(screen.getByText(/PKR 880,000 to 1,190,000/)).toBeInTheDocument()
    expect(screen.getByText('A booking website for my clinic')).toBeInTheDocument()
  })

  it('does not use up a free message when no answer comes back', async () => {
    replies([{ event: 'fallback', data: { reason: 'request-failed', message: 'The AI assistant is temporarily unavailable. Please try again in a moment.' } }])
    renderTry()
    typeAndSend('A booking website')
    expect(await screen.findByText(/temporarily unavailable/i)).toBeInTheDocument()
    expect(screen.getByText('5 of 5 free messages left')).toBeInTheDocument()
    expect(readTrial()?.turns.some((t) => t.role === 'user')).toBe(false)
  })

  it('shows a clear next step when the free messages run out', async () => {
    writeTrial([
      { role: 'assistant', content: 'Hi!' },
      ...[1, 2, 3, 4, 5].flatMap((n) => [
        { role: 'user' as const, content: `message ${n}` },
        { role: 'assistant' as const, content: `reply ${n}` },
      ]),
    ])
    renderTry()
    expect(screen.getByText('0 of 5 free messages left')).toBeInTheDocument()
    expect(screen.getByText(/you have used your free messages/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /send message/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /create a free account/i })).toBeInTheDocument()
  })

  it('sends what the visitor typed on the landing page, once', async () => {
    replies(goodReply)
    renderTry({ query: 'A booking website for my clinic' })
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1))
    expect((sendMock.mock.calls[0][0] as { content: string }[])[1].content).toBe('A booking website for my clinic')
  })

  it('can be restarted', async () => {
    replies(goodReply)
    renderTry()
    typeAndSend('A booking website for my clinic')
    await screen.findByText(/PKR 880,000 to 1,190,000/)
    fireEvent.click(screen.getByRole('button', { name: /start over/i }))
    expect(screen.getByText('5 of 5 free messages left')).toBeInTheDocument()
    expect(screen.queryByText(/PKR 880,000/)).not.toBeInTheDocument()
    expect(readTrial()).toBeNull()
  })

  it('sends signed-in people to their real workspace', () => {
    auth = { isSignedIn: true, role: 'CLIENT' }
    renderTry()
    expect(screen.getByText('client dashboard')).toBeInTheDocument()
  })

  it('tells the visitor when the AI is not available', async () => {
    statusMock.mockResolvedValue({ aiAvailable: false, maxMessages: 5 })
    renderTry()
    expect(await screen.findByText(/ai assistant is not available right now/i)).toBeInTheDocument()
  })
})

describe('trial storage', () => {
  it('forgets a trial after a week and ignores damaged data', () => {
    writeTrial([{ role: 'user', content: 'hi' }], {}, Date.now() - TRIAL_TTL_MS - 1000)
    expect(readTrial()).toBeNull()
    localStorage.setItem('aim_trial_v1', '{not json')
    expect(readTrial()).toBeNull()
    localStorage.setItem('aim_trial_v1', JSON.stringify({ version: 1, savedAt: Date.now(), turns: [{ role: 'bot', content: 'x' }, null] }))
    expect(readTrial()?.turns).toEqual([])
  })

  it('only counts as worth carrying over when the visitor said something', () => {
    writeTrial([{ role: 'assistant', content: 'Hi!' }])
    expect(hasTrialToImport()).toBe(false)
    writeTrial([{ role: 'assistant', content: 'Hi!' }, { role: 'user', content: 'A site' }])
    expect(hasTrialToImport()).toBe(true)
    clearTrial()
    expect(hasTrialToImport()).toBe(false)
  })
})

describe('carrying the trial into a real account', () => {
  // The notice lives in the signed-in shell, so it runs on whichever page a client lands on after logging in.
  const landOn = (path: string) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[path]}>
          <TrialImportNotice />
          <Routes>
            <Route path="/client" element={<p>client dashboard</p>} />
            <Route path="/profile" element={<p>profile page</p>} />
            <Route path="/client/projects/:id" element={<p>project workspace</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  const dashboard = () => landOn('/client')
  const turns = [
    { role: 'assistant' as const, content: 'Hi!' },
    { role: 'user' as const, content: 'A booking website for my clinic' },
    { role: 'assistant' as const, content: 'Which payment methods?' },
  ]

  beforeEach(() => {
    auth = { isSignedIn: true, role: 'CLIENT', aimUser: { profile: { name: 'Ayesha Khan' } } as AiMAuthValue['aimUser'] }
  })

  it('turns the trial conversation into a project and opens it', async () => {
    writeTrial(turns)
    importMock.mockResolvedValue({ id: 'new-project' })
    dashboard()
    expect(await screen.findByText('project workspace')).toBeInTheDocument()
    expect(importMock).toHaveBeenCalledTimes(1)
    expect(importMock.mock.calls[0][0]).toEqual(turns)
    expect(readTrial()).toBeNull()
  })

  it('saves it on login whichever page the client lands on', async () => {
    writeTrial(turns)
    importMock.mockResolvedValue({ id: 'new-project' })
    landOn('/profile')
    expect(await screen.findByText('project workspace')).toBeInTheDocument()
    expect(importMock).toHaveBeenCalledTimes(1)
    expect(readTrial()).toBeNull()
  })

  it('keeps the trial and offers a retry when saving fails', async () => {
    writeTrial(turns)
    importMock.mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce({ id: 'new-project' })
    dashboard()
    expect(await screen.findByText(/still kept in this browser/i)).toBeInTheDocument()
    expect(readTrial()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText('project workspace')).toBeInTheDocument()
    expect(readTrial()).toBeNull()
  })

  it('does nothing when there is no trial', async () => {
    dashboard()
    expect(screen.getByText('client dashboard')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(importMock).not.toHaveBeenCalled()
  })
})
