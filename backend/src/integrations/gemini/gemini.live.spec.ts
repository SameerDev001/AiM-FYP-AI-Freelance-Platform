import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { GeminiService } from './gemini.service.js';
import {
  BRIEF_EXTRACTION_SCHEMA,
  extractionInstructions,
  replyInstructions,
  type BriefExtraction,
} from '../../modules/scoping/scoping.prompts.js';
import { completenessScore, normalizeCoverage, type BriefFields } from '../../modules/scoping/brief-scoring.js';
import type { ChatTurn } from '../ai/ai-provider.interface.js';

/** Load backend/.env so the key is available when run outside the Nest app. */
function loadEnv(): Record<string, string> {
  try {
    const envPath = join(dirname(fileURLToPath(import.meta.url)), '../../../.env');
    const map: Record<string, string> = {};
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = /^([A-Z_]+)=(.*)$/.exec(line);
      if (m) map[m[1]] = m[2].trim();
    }
    return map;
  } catch {
    return {};
  }
}

const env = { ...loadEnv(), ...process.env } as Record<string, string>;
const config = { get: (k: string) => env[k] } as any;
const hasKey = Boolean(env.GEMINI_API_KEY);

const EMPTY: BriefFields = {
  title: 'Untitled project',
  description: '',
  deliverables: [],
  timeline: null,
  techRequirements: [],
  targetUsers: null,
};

const CONVERSATION: ChatTurn[] = [
  {
    role: 'user',
    content:
      'I run a small dental clinic in Faisalabad. I want a website where patients can see available slots and book an appointment online, and I get notified by SMS. Should work on phones.',
  },
  { role: 'assistant', content: 'Got it. Roughly how many dentists, and do you need patient login or just a booking form?' },
  { role: 'user', content: 'Two dentists. A simple booking form is fine, no login. I would like it done in about 5 weeks.' },
];

// Live calls to the free Gemini tier; skipped automatically when no key is set.
describe.skipIf(!hasKey)('GeminiService live (UC-02)', () => {
  let gemini: GeminiService;
  beforeAll(() => {
    gemini = new GeminiService(config);
  });

  it('is configured from the .env key', () => {
    expect(gemini.isConfigured).toBe(true);
    expect(gemini.label).toContain('gemini');
  });

  it('extracts a structured brief and the score crosses the lock threshold', async () => {
    const x = await gemini.generateJson<BriefExtraction>({
      instructions: extractionInstructions(EMPTY, []),
      input: CONVERSATION,
      schemaName: 'project_brief',
      schema: BRIEF_EXTRACTION_SCHEMA,
    });
    expect(x.title.toLowerCase()).toMatch(/book|appointment|clinic|dental/);
    expect(x.deliverables.length).toBeGreaterThanOrEqual(1);
    expect(typeof x.confidence).toBe('number');

    const brief: BriefFields = {
      title: x.title || EMPTY.title,
      description: x.description,
      deliverables: x.deliverables,
      timeline: x.timeline,
      techRequirements: x.techRequirements,
      targetUsers: x.targetUsers,
    };
    const score = completenessScore(normalizeCoverage(brief, x.coverage));
    // A clear 3-message brief should be substantially complete.
    expect(score).toBeGreaterThanOrEqual(60);
    console.log(`[live] extracted "${x.title}" — score ${score}%, confidence ${x.confidence}`);
  }, 60_000);

  it('streams a plain-language follow-up reply', async () => {
    let reply = '';
    for await (const t of gemini.streamText({
      instructions: replyInstructions({ brief: EMPTY, score: 20, gaps: ['Deliverables (missing)'], missingInfo: [] }),
      input: CONVERSATION,
    })) {
      reply += t;
    }
    expect(reply.trim().length).toBeGreaterThan(0);
    console.log(`[live] reply: ${reply.trim().slice(0, 120)}`);
  }, 60_000);

  // A detailed brief with a correction: every specific must survive, the correction must win,
  // and the budget must stay out of the brief (pricing is a separate step).
  const DETAILED: ChatTurn[] = [
    {
      role: 'user',
      content:
        'I sell handmade clothes from Lahore. I want an online store with a product catalogue, a shopping cart, ' +
        'checkout with JazzCash and Easypaisa, order tracking for customers, and an admin panel where I add products ' +
        'and see orders. The site must be in Urdu and English. I want an Android and iPhone app too. My budget is about 300,000 rupees.',
    },
    { role: 'assistant', content: 'Thanks! When do you need it, and should the apps do everything the website does?' },
    {
      role: 'user',
      content: 'Actually, skip the iPhone app, Android only. Same features as the website. I need it before Eid, in about 8 weeks.',
    },
  ];

  it('keeps every detail the client gave, applies corrections and leaves out the budget', async () => {
    const x = await gemini.generateJson<BriefExtraction>({
      instructions: extractionInstructions(EMPTY, []),
      input: DETAILED,
      schemaName: 'project_brief',
      schema: BRIEF_EXTRACTION_SCHEMA,
    });
    const all = [x.title, x.description, ...x.deliverables, ...x.techRequirements, x.timeline ?? '', x.targetUsers ?? '']
      .join(' | ')
      .toLowerCase();
    for (const detail of ['jazzcash', 'easypaisa', 'urdu', 'cart', 'tracking', 'admin', 'android']) {
      expect(all, `missing "${detail}"`).toContain(detail);
    }
    expect(all, 'the dropped iPhone app came back').not.toMatch(/iphone app|ios app/);
    expect(all, 'budget leaked into the brief').not.toMatch(/300,?000|budget/);
    expect(x.timeline ?? '').toMatch(/8 weeks|eid/i);
    expect(x.deliverables.length).toBeGreaterThanOrEqual(5);
    console.log(`[live] detailed: "${x.title}", ${x.deliverables.length} deliverables: ${x.deliverables.join('; ')}`);
  }, 60_000);

  it('replies in the agreed shape: short recap, at most two bullet questions, no em dashes', async () => {
    let reply = '';
    for await (const t of gemini.streamText({
      instructions: replyInstructions({
        brief: { ...EMPTY, title: 'Handmade clothes store', description: 'Online store with JazzCash checkout.' },
        score: 45,
        gaps: ['Estimated timeline (missing)'],
        missingInfo: ['How many products the catalogue will hold'],
      }),
      input: DETAILED.slice(0, 1),
    })) {
      reply += t;
    }
    const text = reply.trim();
    const bullets = text.split('\n').filter((l) => /^\s*[-*]\s+/.test(l));
    expect(text.split(/\s+/).length).toBeLessThanOrEqual(130);
    expect(bullets.length).toBeGreaterThanOrEqual(1);
    expect(bullets.length).toBeLessThanOrEqual(2);
    expect(text).not.toContain('—');
    expect(text).not.toMatch(/^#/m);
    console.log(`[live] shaped reply:\n${text}`);
  }, 60_000);

  it('returns a normalized 1536-dimension embedding', async () => {
    const vec = await gemini.embed('Dental clinic appointment booking website with SMS reminders');
    expect(vec).toHaveLength(1536);
    const mag = Math.sqrt(vec.reduce((s, x) => s + x * x, 0));
    expect(mag).toBeCloseTo(1, 2);
  }, 60_000);
});
