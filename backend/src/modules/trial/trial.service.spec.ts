import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TrialService, type TrialEvent } from './trial.service.js';
import { AiUnavailableError } from '../../integrations/ai/ai-provider.interface.js';
import { PLACEHOLDER_TITLE } from '../scoping/brief-scoring.js';

const goodExtraction = {
  title: 'Clinic booking website',
  description:
    "Patients of a dental clinic book appointments online by choosing a free time slot with one of two dentists. The clinic owner is notified of every booking, and doctors manage their own calendar. The site works on phones and in a web browser, and patients can pay by card at checkout.",
  deliverables: ['Booking screen', 'Doctor calendar', 'Card checkout'],
  timeline: '6 weeks',
  techRequirements: ['Works on phones', 'Card payments'],
  targetUsers: 'Patients of one clinic',
  milestones: [{ title: 'Booking flow', acceptanceCriteria: ['A patient can book a slot'] }],
  coverage: { title: 1, description: 1, deliverables: 1, timeline: 1, techRequirements: 1 },
  missingInfo: [],
  confidence: 0.9,
};

const estimate = {
  currency: 'PKR',
  minBudget: 700_000,
  maxBudget: 1_000_000,
  pointBudget: 850_000,
  estimatedDaysMin: 20,
  estimatedDaysMax: 30,
};

const user = (content: string) => ({ role: 'user' as const, content });
const assistant = (content: string) => ({ role: 'assistant' as const, content });

describe('TrialService (guest trial)', () => {
  let ai: any;
  let pricing: any;
  let events: TrialEvent[];
  let config: Record<string, number>;
  const emit = (e: TrialEvent) => events.push(e);
  const make = () => new TrialService(ai, pricing, { get: (k: string) => config[k] } as any);

  beforeEach(() => {
    events = [];
    config = { TRIAL_MAX_MESSAGES: 3, TRIAL_IP_HOURLY_LIMIT: 4, TRIAL_DAILY_LIMIT: 10, PKR_PER_USD: 280 };
    ai = {
      isConfigured: true,
      generateJson: vi.fn().mockResolvedValue(goodExtraction),
      streamText: vi.fn().mockImplementation(async function* () {
        yield 'Got it. ';
        yield 'What payment methods?';
      }),
    };
    pricing = { predict: vi.fn().mockResolvedValue(estimate) };
  });

  it('streams the brief, the reply and a rough estimate, in that order', async () => {
    await make().run([user('A booking site for my clinic')], '1.1.1.1', emit);

    expect(events.map((e) => e.event)).toEqual(['brief', 'delta', 'delta', 'done', 'estimate']);
    const brief = events[0].data as any;
    expect(brief.title).toBe('Clinic booking website');
    expect(brief.completenessScore).toBe(100);
    expect(brief.canLock).toBe(false);
    const done = events.find((e) => e.event === 'done')!.data as any;
    expect(done.content).toBe('Got it. What payment methods?');
    expect(done.aiGenerated).toBe(true);
    expect(events[4].data).toMatchObject({ currency: 'PKR', pointBudget: 850_000 });
  });

  it('shows the estimate in rupees, rounded, converted at the configured rate', async () => {
    pricing.predict.mockResolvedValue({
      currency: 'USD',
      minBudget: 3152.71,
      maxBudget: 4265.43,
      pointBudget: 3709.07,
      estimatedDaysMin: 31,
      estimatedDaysMax: 42,
    });
    await make().run([user('A booking site')], '1.1.1.1', emit);
    expect(events.find((e) => e.event === 'estimate')!.data).toEqual({
      currency: 'PKR',
      minBudget: 880_000, // 3,152.71 x 280 = 882,759 -> nearest 10,000
      maxBudget: 1_190_000, // 4,265.43 x 280 = 1,194,320
      pointBudget: 1_040_000, // 3,709.07 x 280 = 1,038,540
      estimatedDaysMin: 31,
      estimatedDaysMax: 42,
    });
  });

  it('only estimates once there is a title and at least two deliverables', async () => {
    ai.generateJson.mockResolvedValue({ ...goodExtraction, deliverables: ['Booking screen'] });
    await make().run([user('A booking site')], '1.1.1.1', emit);
    expect(pricing.predict).not.toHaveBeenCalled();
    expect(events.some((e) => e.event === 'estimate')).toBe(false);

    ai.generateJson.mockResolvedValue({ ...goodExtraction, title: '' });
    events = [];
    await make().run([user('something')], '1.1.1.2', emit);
    expect(pricing.predict).not.toHaveBeenCalled();
  });

  it('keeps going without an estimate when the pricing model is down', async () => {
    pricing.predict.mockRejectedValue(new Error('pricing offline'));
    await make().run([user('A booking site')], '1.1.1.1', emit);
    expect(events.map((e) => e.event)).toEqual(['brief', 'delta', 'delta', 'done']);
  });

  it('shows an empty brief when the model is unsure, and still replies', async () => {
    ai.generateJson.mockResolvedValue({ ...goodExtraction, confidence: 0.1 });
    await make().run([user('hello?')], '1.1.1.1', emit);
    const brief = events[0].data as any;
    expect(brief.title).toBe(PLACEHOLDER_TITLE);
    expect(brief.completenessScore).toBe(0);
    expect(events.some((e) => e.event === 'done')).toBe(true);
  });

  it('refuses more than the free number of messages, before calling the AI', async () => {
    const turns = [user('1'), assistant('a'), user('2'), assistant('b'), user('3'), assistant('c'), user('4')];
    await make().run(turns, '1.1.1.1', emit);
    expect(events).toEqual([{ event: 'fallback', data: expect.objectContaining({ reason: 'limit' }) }]);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it('rejects a conversation that does not end with the visitor speaking', async () => {
    await make().run([user('hi'), assistant('hello')], '1.1.1.1', emit);
    expect(events[0]).toMatchObject({ event: 'fallback', data: { reason: 'invalid' } });
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it('tells the assistant when this is the last free message', async () => {
    const turns = [user('1'), assistant('a'), user('2'), assistant('b'), user('3')];
    await make().run(turns, '1.1.1.1', emit);
    expect(ai.streamText.mock.calls[0][0].instructions).toMatch(/last free message/i);

    ai.streamText.mockClear();
    await make().run([user('1')], '1.1.1.9', emit);
    expect(ai.streamText.mock.calls[0][0].instructions).not.toMatch(/last free message/i);
  });

  it('limits each visitor per hour', async () => {
    const svc = make();
    for (let i = 0; i < 4; i++) await svc.run([user(`m${i}`)], '9.9.9.9', emit);
    events = [];
    await svc.run([user('one more')], '9.9.9.9', emit);
    expect(events).toEqual([{ event: 'fallback', data: expect.objectContaining({ reason: 'rate' }) }]);
    // Another visitor is unaffected.
    events = [];
    await svc.run([user('hi')], '8.8.8.8', emit);
    expect(events[0].event).toBe('brief');
  });

  it('stops everyone at the daily cap to protect the AI quota', async () => {
    config.TRIAL_IP_HOURLY_LIMIT = 100;
    const svc = make();
    for (let i = 0; i < 10; i++) await svc.run([user(`m${i}`)], `10.0.0.${i}`, emit);
    events = [];
    ai.generateJson.mockClear();
    await svc.run([user('late')], '10.0.1.1', emit);
    expect(events).toEqual([{ event: 'fallback', data: expect.objectContaining({ reason: 'busy' }) }]);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it('falls back politely when no AI is configured', async () => {
    ai.isConfigured = false;
    await make().run([user('hi')], '1.1.1.1', emit);
    expect(events[0]).toMatchObject({ event: 'fallback', data: { reason: 'not-configured' } });
  });

  it('falls back politely when the AI fails', async () => {
    ai.generateJson.mockRejectedValue(new AiUnavailableError('down', 'request-failed'));
    await make().run([user('hi')], '1.1.1.1', emit);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event: 'fallback', data: { reason: 'request-failed' } });
  });
});
