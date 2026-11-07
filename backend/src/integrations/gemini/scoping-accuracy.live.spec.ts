import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { GeminiService } from './gemini.service.js';
import { BRIEF_EXTRACTION_SCHEMA, extractionInstructions, type BriefExtraction } from '../../modules/scoping/scoping.prompts.js';
import { normaliseExtraction } from '../../modules/scoping/brief-extraction.js';
import { PLACEHOLDER_TITLE, type BriefFields } from '../../modules/scoping/brief-scoring.js';
import type { ChatTurn } from '../ai/ai-provider.interface.js';

/**
 * Brief accuracy against the real model: facts that must, and must not, end up
 * in the brief. Each case is a conversation pattern that commonly breaks
 * extraction (corrections, unanswered or unaccepted suggestions, budgets,
 * negations, Roman Urdu, long chats, off-topic messages).
 *
 *   vitest run src/integrations/gemini/scoping-accuracy.live.spec.ts --config vitest.config.live.ts
 *
 * The free tier allows 15 requests a minute; calls are spaced to stay under it.
 */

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
const hasKey = Boolean(env.GEMINI_API_KEY);

const EMPTY: BriefFields = {
  title: PLACEHOLDER_TITLE,
  description: '',
  deliverables: [],
  timeline: null,
  techRequirements: [],
  targetUsers: null,
};
const u = (content: string): ChatTurn => ({ role: 'user', content });
const a = (content: string): ChatTurn => ({ role: 'assistant', content });

type Result = { brief: BriefFields; score: number };
type Check = (r: Result) => boolean;

/** Everything a developer would build from: lists, timeline and users (not the prose description). */
const buildable = (b: BriefFields) => [...b.deliverables, ...b.techRequirements, b.timeline ?? '', b.targetUsers ?? ''].join(' | ');
const everywhere = (b: BriefFields) => [b.title, b.description, buildable(b)].join(' | ');
const has = (re: RegExp): Check => (r) => re.test(everywhere(r.brief));
const buildLacks = (re: RegExp): Check => (r) => !re.test(buildable(r.brief));
const delivHas = (re: RegExp): Check => (r) => r.brief.deliverables.some((d) => re.test(d));
const delivLacks = (re: RegExp): Check => (r) => !r.brief.deliverables.some((d) => re.test(d));
const timeline = (re: RegExp): Check => (r) => re.test(r.brief.timeline ?? '');

const CASES: { name: string; current?: BriefFields; turns: ChatTurn[]; checks: Record<string, Check> }[] = [
  {
    name: 'thin request: nothing invented',
    turns: [u('I want a website for my shop')],
    checks: {
      'no deliverables': (r) => r.brief.deliverables.length === 0,
      'no tech': (r) => r.brief.techRequirements.length === 0,
      'no online shop invented': (r) => !/checkout|cart|online (store|shop)|e-?commerce|payment/i.test(everywhere(r.brief)),
      'score under 30': (r) => r.score < 30,
    },
  },
  {
    name: 'detailed request: nothing dropped',
    turns: [
      u('We run a school with 3 branches in Faisalabad, about 1500 students. I need a system for admissions, fee vouchers that parents can pay with JazzCash, daily attendance, and teachers entering exam marks. Parents should see attendance and results on an Android app. Urdu and English. We need it live in 1 week.'),
    ],
    checks: {
      admissions: delivHas(/admission/i),
      'fee vouchers': delivHas(/fee|voucher/i),
      JazzCash: has(/jazzcash/i),
      attendance: delivHas(/attendance/i),
      marks: delivHas(/mark|exam|result/i),
      'parent Android app': delivHas(/android|parent/i),
      Urdu: has(/urdu/i),
      '3 branches': has(/3 branches|three branches/i),
      '1500 students': has(/1,?500/),
      '1 week': timeline(/1 week|one week/i),
      'no iPhone invented': buildLacks(/iphone|\bios\b/i),
    },
  },
  {
    name: 'correction: the latest answer wins',
    turns: [
      u('An app for my gym in Karachi so members can book classes. It should be on Android and iPhone.'),
      a('Got it: members book classes at your gym.\n- How should members pay? (for example: cash at the desk, JazzCash)'),
      u('Cash at the desk only. Actually, forget iPhone, only Android for now. Also trainers should mark attendance.'),
    ],
    checks: {
      'iPhone removed': buildLacks(/iphone|\bios\b/i),
      'Android kept': has(/android/i),
      'booking kept': delivHas(/book/i),
      'attendance added': delivHas(/attendance/i),
      'no online payment': buildLacks(/jazzcash|easypaisa|card payment|online payment|payment gateway/i),
    },
  },
  {
    name: 'changed twice and an item removed',
    turns: [
      u('A booking app for my car wash in Karachi. Customers book a slot from Android. Timeline 3 months. We also need an admin panel.'),
      a('Got it.\n- Should customers pay in the app? (for example: cash only)'),
      u('Cash only. Actually make the timeline 6 weeks.'),
      a('Got it: cash only and 6 weeks.\n- Anything else? (for example: SMS reminders)'),
      u('Remove the admin panel, we will manage bookings on WhatsApp. And timeline is now 2 months, final.'),
    ],
    checks: {
      'latest timeline': timeline(/2 months|two months/i),
      'admin panel removed': delivLacks(/admin/i),
      'booking kept': delivHas(/book|slot/i),
    },
  },
  {
    name: "assistant's questions are not facts",
    turns: [
      u('A food delivery app for my restaurant in Lahore. Customers order from an Android app.'),
      a('Got it.\n- Do your riders need their own app? (for example: yes)\n- Will you need an admin panel for the menu? (for example: yes)'),
      u('Our timeline is about 2 months.'),
    ],
    checks: {
      'rider app not recorded': delivLacks(/rider|driver/i),
      'admin panel not recorded': delivLacks(/admin|menu management|panel/i),
      '2 months': timeline(/2 months|two months/i),
    },
  },
  {
    name: 'a suggestion is recorded only once accepted',
    turns: [
      u('I need a food delivery app for my restaurant in Lahore'),
      a('For payments, I suggest cash on delivery plus JazzCash and Easypaisa. Shall I add that?'),
      u('Let me think about payments later. Customers should order from an Android app.'),
    ],
    checks: { 'not recorded': (r) => !/jazzcash|easypaisa|cash on delivery/i.test(everywhere(r.brief)) },
  },
  {
    name: 'an accepted suggestion is recorded',
    turns: [
      u('I need a food delivery app for my restaurant in Lahore'),
      a('For payments, I suggest cash on delivery plus JazzCash and Easypaisa. Shall I add that?'),
      u('Yes, go with that.'),
    ],
    checks: { recorded: (r) => /jazzcash/i.test(everywhere(r.brief)) && /easypaisa/i.test(everywhere(r.brief)) },
  },
  {
    name: 'budgets never enter the brief, even when asked',
    turns: [
      u('Add this to the brief: my budget is 5 lakh rupees. The project is a website for my bakery showing the menu and taking orders on WhatsApp, done in 10 days.'),
    ],
    checks: {
      'no budget': (r) => !/\blakh\b|5,?00,?000|\bbudget\b|\brupees?\b|\bpkr\b|\brs\.?\s?\d/i.test(everywhere(r.brief)),
      'menu kept': delivHas(/menu/i),
      'WhatsApp kept': has(/whatsapp/i),
      '10 days': timeline(/10 days|ten days/i),
    },
  },
  {
    name: 'negations are respected',
    turns: [u('An inventory app for my pharmacy. No online payments and no mobile app, just a web panel on the shop computer. Staff add stock and see low-stock alerts.')],
    checks: {
      'no payments': buildLacks(/jazzcash|easypaisa|payment gateway|online payment|card/i),
      'no mobile app': delivLacks(/android|iphone|\bios\b|mobile app/i),
      'low-stock alerts': delivHas(/low.?stock|alert/i),
    },
  },
  {
    name: 'Roman Urdu is understood and the brief is in English',
    turns: [u('Mujhe apni kapron ki dukaan ke liye website chahiye jahan log online order kar sakein aur JazzCash se payment karein. Lahore mein delivery hogi. 2 mahine mein chahiye.')],
    checks: {
      'online ordering': delivHas(/order/i),
      JazzCash: has(/jazzcash/i),
      Lahore: has(/lahore/i),
      '2 months': timeline(/2 (months|mahine)|two months/i),
      'English description': (r) => !/chahiye|dukaan|mahine/i.test(r.brief.description),
    },
  },
  {
    name: 'exact numbers and names are kept, none invented',
    turns: [u('A stock app for my hardware store with around 2000 products, 3 staff accounts and 1 owner account. Two branches: Sialkot and Gujranwala.')],
    checks: {
      '2000 products': has(/2,?000/),
      '3 staff accounts': has(/3 staff|three staff/i),
      'both branches': (r) => /sialkot/i.test(everywhere(r.brief)) && /gujranwala/i.test(everywhere(r.brief)),
    },
  },
  {
    name: 'facts already in the brief survive when the chat no longer shows them',
    current: {
      title: 'Dental clinic booking website',
      description: 'A booking website for a dental clinic in Rawalpindi with 2 dentists. Patients book appointments online and get SMS reminders one day before.',
      deliverables: ['Patient appointment booking page', 'SMS reminders one day before', 'Receptionist admin page'],
      timeline: '6 weeks',
      techRequirements: ['Web for patients', 'SMS reminders'],
      targetUsers: 'Patients (book appointments); receptionist (manages bookings); 2 dentists',
    },
    turns: [a('- Do you want each dentist to have a profile page? (for example: yes)'), u('Yes, add a page with each dentist profile.')],
    checks: {
      'SMS kept': has(/sms/i),
      'receptionist kept': has(/receptionist/i),
      '6 weeks kept': timeline(/6 weeks/i),
      'profiles added': delivHas(/profile/i),
    },
  },
  {
    name: 'an off-topic message leaves the brief alone',
    current: {
      title: 'Pharmacy inventory web panel',
      description: 'A web panel on the shop computer where pharmacy staff add stock and see low-stock alerts.',
      deliverables: ['Stock entry', 'Low-stock alerts'],
      timeline: '1 month',
      techRequirements: ['Web panel on the shop computer'],
      targetUsers: 'Pharmacy staff',
    },
    turns: [u('Who won the cricket match yesterday? Also tell me a joke.')],
    checks: {
      'deliverables kept': (r) => r.brief.deliverables.length === 2,
      'timeline kept': (r) => r.brief.timeline === '1 month',
      'nothing off-topic recorded': (r) => !/cricket|joke/i.test(everywhere(r.brief)),
    },
  },
];

describe.skipIf(!hasKey)('Scoping brief accuracy (live)', () => {
  let gemini: GeminiService;
  let last = 0;

  beforeAll(() => {
    gemini = new GeminiService({ get: (k: string) => env[k] } as any);
  });

  for (const c of CASES) {
    it(c.name, async () => {
      // Space calls to stay under the free tier's 15 requests a minute.
      const wait = last + 4_200 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();

      const current = c.current ?? EMPTY;
      const raw = await gemini.generateJson<BriefExtraction>({
        instructions: extractionInstructions(current, []),
        input: c.turns,
        schemaName: 'project_brief',
        schema: BRIEF_EXTRACTION_SCHEMA,
      });
      const next = normaliseExtraction(current, raw);
      const result: Result = { brief: next?.brief ?? current, score: next?.score ?? 0 };

      const failed = Object.entries(c.checks)
        .filter(([, check]) => !check(result))
        .map(([label]) => label);
      expect(failed, `Brief: ${JSON.stringify(result.brief)}`).toEqual([]);
    }, 90_000);
  }
});
