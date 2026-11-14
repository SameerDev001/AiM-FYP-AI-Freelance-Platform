import React from 'react'
import { describe, it, expect } from 'vitest'
import { render as rtlRender, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { parseSseBlock, type ProjectBrief } from '../services/scoping.service'
import { BriefPanel } from '../pages/client/scoping/BriefPanel'
import { ChatPanel } from '../pages/client/scoping/ChatPanel'
import { within } from '@testing-library/react'

// BriefPanel renders a <Link>, so tests need a router context.
const render = (ui: React.ReactElement) => rtlRender(<MemoryRouter>{ui}</MemoryRouter>)

const brief = (over: Partial<ProjectBrief> = {}): ProjectBrief => ({
  id: 'p1',
  title: 'Clinic booking app',
  description: 'Patients book appointments online.',
  deliverables: ['Booking screen'],
  timeline: '6 weeks',
  techRequirements: ['Web app'],
  targetUsers: null,
  milestones: [],
  completenessScore: 60,
  fieldCoverage: { title: 1, description: 0.5, deliverables: 0.45, timeline: 1, techRequirements: 0.7 },
  missingInfo: ['More detail on deliverables'],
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

const noop = () => {}
const token = async () => 't'

describe('UC-02 scoping UI', () => {
  it('parses server-sent event blocks', () => {
    expect(parseSseBlock('event: delta\ndata: {"text":"Hi"}')).toEqual({ event: 'delta', data: { text: 'Hi' } })
    expect(parseSseBlock(': keep-alive')).toBeNull()
    expect(parseSseBlock('event: delta\ndata: {broken')).toBeNull()
  })

  it('disables locking below the threshold and lists the gaps (FR-SCP-04/05)', () => {
    render(<BriefPanel project={brief()} getToken={token} onChange={noop} onEdit={noop} onDeleted={noop} />)
    expect(screen.getByRole('button', { name: /review & lock/i })).toBeDisabled()
    expect(screen.getByText('More detail on deliverables')).toBeInTheDocument()
    expect(screen.getByText(/drafted by ai/i)).toBeInTheDocument()
  })

  it('requires explicit confirmation in the review step before locking (FR-SCP-06)', () => {
    render(
      <BriefPanel project={brief({ completenessScore: 92, canLock: true })} getToken={token} onChange={noop} onEdit={noop} onDeleted={noop} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /review & lock/i }))
    const lockBtn = screen.getByRole('button', { name: /^lock brief$/i })
    expect(lockBtn).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(lockBtn).toBeEnabled()
  })

  it('shows a locked brief as read-only with its fingerprint', () => {
    render(
      <BriefPanel
        project={brief({ isFrozen: true, status: 'SCOPED', briefHash: 'a'.repeat(64), lockedAt: new Date().toISOString() })}
        getToken={token}
        onChange={noop}
        onEdit={noop}
        onDeleted={noop}
      />,
    )
    expect(screen.queryByRole('button', { name: /edit brief/i })).not.toBeInTheDocument()
    expect(screen.getByText(/fingerprint aaaaaaaa/i)).toBeInTheDocument()
  })

  it('shows the live brief in the chat under the answer it came from', () => {
    const messages = [
      { id: 'a1', role: 'ASSISTANT' as const, content: 'Hi! Tell me about your project.', createdAt: '', aiGenerated: true },
      { id: 'u1', role: 'USER' as const, content: 'A booking site for my dental clinic', createdAt: '', aiGenerated: false },
    ]
    render(
      <ChatPanel
        messages={messages}
        notes={{ u1: 'Brief updated: 60% (+60)' }}
        streaming={null}
        sending={false}
        disabled={false}
        error={null}
        lockedNote={null}
        onSend={noop}
        onStop={noop}
        project={brief({ targetUsers: 'Patients of one clinic', deliverables: ['Booking screen', 'Admin panel'] })}
        snapshotAfter="u1"
      />,
    )
    const card = screen.getByRole('region', { name: /your brief so far/i })
    expect(within(card).getByRole('heading', { name: 'Clinic booking app' })).toBeInTheDocument()
    expect(within(card).getByText('Patients of one clinic')).toBeInTheDocument()
    expect(within(card).getByText('Deliverables (2)')).toBeInTheDocument()
    expect(within(card).getByText('Admin panel')).toBeInTheDocument()
    expect(within(card).getByText(/more detail on deliverables/i)).toBeInTheDocument()
    expect(within(card).getByRole('progressbar', { name: /brief completeness/i })).toHaveAttribute('aria-valuenow', '60')
    expect(within(card).getByText('(+60)', { exact: false })).toBeInTheDocument()
  })

  it('shows a one-line update instead of the full card when the brief is already on screen', () => {
    const messages = [
      { id: 'a1', role: 'ASSISTANT' as const, content: 'Hi! Tell me about your project.', createdAt: '', aiGenerated: true },
      { id: 'u1', role: 'USER' as const, content: 'A booking site for my dental clinic', createdAt: '', aiGenerated: false },
    ]
    render(
      <ChatPanel
        messages={messages}
        notes={{ u1: 'Brief updated: 60% (+60)' }}
        streaming={null}
        sending={false}
        disabled={false}
        error={null}
        lockedNote={null}
        onSend={noop}
        onStop={noop}
        project={brief({ deliverables: ['Booking screen', 'Admin panel'] })}
        snapshotAfter="u1"
        compactSnapshot
      />,
    )
    expect(screen.queryByRole('region', { name: /your brief so far/i })).not.toBeInTheDocument()
    const update = screen.getByRole('status')
    expect(update).toHaveTextContent('Brief updated: 60% (+60)')
    expect(update).toHaveTextContent('2 deliverables')
    expect(update).toHaveTextContent('1 thing still needed')
  })

  it('formats assistant replies as paragraphs, bullet questions and bold text, not raw markdown', () => {
    const reply = [
      'Got it: a **booking site** for your clinic.',
      '',
      '- Should patients pay online? (for example: card or JazzCash)',
      '- Do you need SMS reminders? (for example: yes, a day before)',
    ].join('\n')
    render(
      <ChatPanel
        messages={[{ id: 'a1', role: 'ASSISTANT', content: reply, createdAt: '', aiGenerated: true }]}
        streaming={null}
        sending={false}
        disabled={false}
        error={null}
        lockedNote={null}
        onSend={noop}
        onStop={noop}
      />,
    )
    expect(screen.getByText('booking site').tagName).toBe('STRONG')
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Should patients pay online? (for example: card or JazzCash)',
      'Do you need SMS reminders? (for example: yes, a day before)',
    ])
    expect(document.body.textContent).not.toContain('**')
    expect(screen.getByRole('button', { name: /send message/i })).toBeInTheDocument()
  })
})
