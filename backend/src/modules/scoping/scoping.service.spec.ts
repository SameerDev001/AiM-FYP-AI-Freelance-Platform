import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ScopingService, type ScopingEvent } from './scoping.service.js';
import { AiUnavailableError } from '../../integrations/openai/openai.service.js';
import { PLACEHOLDER_TITLE } from './brief-scoring.js';

const baseProject = {
  id: 'p1',
  clientId: 'c1',
  title: PLACEHOLDER_TITLE,
  description: '',
  deliverables: [] as string[],
  timeline: null as string | null,
  techRequirements: [] as string[],
  targetUsers: null as string | null,
  milestones: null,
  fieldCoverage: null,
  missingInfo: [] as string[],
  completenessScore: 0,
  scopingMode: 'AI',
  status: 'DRAFT',
  isFrozen: false,
  briefHash: null,
  lockedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const goodExtraction = {
  title: 'Clinic booking app',
  description:
    "Patients of a dental clinic book appointments online by choosing a free time slot with one of two dentists. The clinic owner is notified of every booking, and doctors manage their own calendar. The site works on phones and in a web browser, and patients can pay by card at checkout.",
  deliverables: ['Booking screen', 'Doctor calendar', 'SMS reminders'],
  timeline: '6 weeks',
  techRequirements: ['Web app', 'Works on Android phones'],
  targetUsers: 'Clinics',
  milestones: [{ title: 'Booking flow', acceptanceCriteria: ['Patient can book a slot'] }],
  coverage: { title: 1, description: 1, deliverables: 1, timeline: 1, techRequirements: 1 },
  missingInfo: [],
  confidence: 0.9,
};

describe('ScopingService (UC-02)', () => {
  let prisma: any;
  let ai: any;
  let service: ScopingService;
  let events: ScopingEvent[];
  const emit = (e: ScopingEvent) => events.push(e);

  beforeEach(() => {
    events = [];
    prisma = {
      projectBrief: {
        findFirst: vi.fn().mockResolvedValue({ ...baseProject }),
        update: vi.fn().mockImplementation(({ data }: any) => ({ ...baseProject, ...data })),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn(),
        delete: vi.fn(),
      },
      scopingMessage: {
        create: vi.fn().mockImplementation(({ data }: any) => ({ id: 'm', createdAt: new Date(), ...data })),
        findMany: vi.fn().mockResolvedValue([]),
      },
      $executeRaw: vi.fn(),
    };
    ai = {
      isConfigured: true,
      generateJson: vi.fn().mockResolvedValue(goodExtraction),
      streamText: vi.fn(async function* () {
        yield 'Thanks! ';
        yield 'Anything else?';
      }),
      embed: vi.fn().mockResolvedValue(Array.from({ length: 1536 }, () => 0.01)),
    };
    service = new ScopingService(prisma, ai);
  });

  it('updates the brief, computes the score and streams the reply', async () => {
    await service.sendMessage('c1', 'p1', 'I need a clinic booking app', emit);
    expect(events.map((e) => e.event)).toEqual(['message', 'brief', 'delta', 'delta', 'done']);
    const brief = events[1].data as any;
    expect(brief.completenessScore).toBe(100);
    expect(brief.canLock).toBe(true);
    expect((events[4].data as any).content).toBe('Thanks! Anything else?');
    expect((events[4].data as any).aiGenerated).toBe(true);
  });

  it('keeps the brief unchanged on a low-confidence extraction', async () => {
    ai.generateJson.mockResolvedValue({ ...goodExtraction, confidence: 0.1 });
    await service.sendMessage('c1', 'p1', 'hello?', emit);
    expect(prisma.projectBrief.update).not.toHaveBeenCalled();
    expect((events[1].data as any).completenessScore).toBe(0);
  });

  it('switches to fallback mode when the AI is unavailable (FR-SCP-08)', async () => {
    ai.generateJson.mockRejectedValue(new AiUnavailableError('down', 'request-failed'));
    await service.sendMessage('c1', 'p1', 'hi', emit);
    expect(events.map((e) => e.event)).toEqual(['message', 'fallback']);
    expect(prisma.scopingMessage.create).toHaveBeenCalledTimes(1);
  });

  it('uses fallback immediately when no API key is configured', async () => {
    ai.isConfigured = false;
    await service.sendMessage('c1', 'p1', 'hi', emit);
    expect(events.map((e) => e.event)).toEqual(['message', 'fallback']);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it('hides projects owned by other clients', async () => {
    prisma.projectBrief.findFirst.mockResolvedValue(null);
    await expect(service.get('someone-else', 'p1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses to lock below the 80% threshold (FR-SCP-04)', async () => {
    prisma.projectBrief.findFirst.mockResolvedValue({ ...baseProject, title: 'App', completenessScore: 60 });
    await expect(service.lock('c1', 'p1')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.projectBrief.updateMany).not.toHaveBeenCalled();
  });

  it('locks a complete brief with a hash and stores the embedding', async () => {
    const ready = { ...baseProject, ...goodExtraction, completenessScore: 92 };
    prisma.projectBrief.findFirst.mockResolvedValueOnce(ready).mockResolvedValueOnce({ ...ready, isFrozen: true });
    const result = await service.lock('c1', 'p1');
    const data = prisma.projectBrief.updateMany.mock.calls[0][0].data;
    expect(data.isFrozen).toBe(true);
    expect(data.status).toBe('SCOPED');
    expect(data.briefHash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.embedded).toBe(true);
    expect(prisma.$executeRaw).toHaveBeenCalled();
  });

  it('still locks when the embedding fails', async () => {
    const ready = { ...baseProject, ...goodExtraction, completenessScore: 92 };
    prisma.projectBrief.findFirst.mockResolvedValue(ready);
    ai.embed.mockRejectedValue(new AiUnavailableError('x', 'request-failed'));
    const result = await service.lock('c1', 'p1');
    expect(result.embedded).toBe(false);
  });

  it('blocks edits and messages once locked (FR-SCP-07)', async () => {
    prisma.projectBrief.findFirst.mockResolvedValue({ ...baseProject, isFrozen: true });
    await expect(service.updateBrief('c1', 'p1', { title: 'New' })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.assertCanMessage('c1', 'p1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('re-scores manually edited fields and marks fallback-form briefs as MANUAL', async () => {
    const view = await service.updateBrief('c1', 'p1', {
      title: 'Clinic booking app',
      deliverables: ['Booking', 'Calendar', 'Reminders'],
      timeline: '6 weeks',
      techRequirements: ['Web', 'Android'],
      description: Array(45).fill('word').join(' '),
      source: 'FALLBACK_FORM',
    });
    expect(view.completenessScore).toBe(100);
    expect(prisma.projectBrief.update.mock.calls[0][0].data.scopingMode).toBe('MANUAL');
  });

  describe('importing a guest-trial conversation', () => {
    const turns = [
      { role: 'assistant' as const, content: 'Hi! Tell me about your project.' },
      { role: 'user' as const, content: 'A booking site for my clinic' },
      { role: 'assistant' as const, content: 'Which payment methods?' },
    ];
    beforeEach(() => {
      prisma.projectBrief.create.mockImplementation(({ data }: any) => ({
        ...baseProject,
        id: 'new',
        clientId: data.clientId,
        scopingMode: data.scopingMode,
      }));
    });

    it('saves the conversation in order, then rebuilds and scores the brief from it', async () => {
      const view = await service.importConversation('c1', turns);

      const data = prisma.projectBrief.create.mock.calls[0][0].data;
      expect(data.clientId).toBe('c1');
      const saved = data.scopingMessages.create;
      expect(saved.map((m: any) => m.role)).toEqual(['ASSISTANT', 'USER', 'ASSISTANT']);
      const times = saved.map((m: any) => m.createdAt.getTime());
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      expect(new Set(times).size).toBe(3);

      // The score comes from the server's own extraction, never from the browser.
      expect(ai.generateJson).toHaveBeenCalledTimes(1);
      expect(ai.generateJson.mock.calls[0][0].input).toEqual(turns);
      expect(view.completenessScore).toBe(100);
      expect(view.title).toBe('Clinic booking app');
    });

    it('keeps the project and chat when the AI is down, so the client can carry on', async () => {
      ai.generateJson.mockRejectedValue(new AiUnavailableError('down', 'request-failed'));
      const view = await service.importConversation('c1', turns);
      expect(prisma.projectBrief.create).toHaveBeenCalledTimes(1);
      expect(view.completenessScore).toBe(0);
    });

    it('does not call the AI in manual mode', async () => {
      ai.isConfigured = false;
      const view = await service.importConversation('c1', turns);
      expect(ai.generateJson).not.toHaveBeenCalled();
      expect(view.scopingMode).toBe('MANUAL');
    });

    it('refuses a conversation where the visitor never spoke', async () => {
      await expect(service.importConversation('c1', [turns[0]])).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.projectBrief.create).not.toHaveBeenCalled();
    });

    it('trims and caps what it saves', async () => {
      const long = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), content: '  x'.repeat(1500) + i }));
      await service.importConversation('c1', long);
      const saved = prisma.projectBrief.create.mock.calls[0][0].data.scopingMessages.create;
      expect(saved).toHaveLength(16);
      expect(saved.every((m: any) => m.content.length <= 2000)).toBe(true);
    });
  });
});
