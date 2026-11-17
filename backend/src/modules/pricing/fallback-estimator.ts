import type { BriefForEstimate, ModelEstimate } from '../../integrations/pricing/pricing-model.client.js';

/**
 * FR-CST-06 fallback: a simplified rule-based estimate used when the trained
 * pricing model is unavailable. It uses the same Pakistani market price bands
 * the model is trained on (ml/pricing-service/market_data/pk_market_ranges.csv),
 * so the numbers stay in the same range, and is clearly labelled FALLBACK.
 * All amounts are PKR.
 */

type Scope = 'basic' | 'standard' | 'advanced';
type Band = Record<Scope, [number, number]>;

/** PKR one-time build price bands per category (web). Keep in sync with pk_market_ranges.csv. */
const BANDS: Record<string, Band> = {
  website: { basic: [20_000, 70_000], standard: [35_000, 80_000], advanced: [80_000, 150_000] },
  ecommerce: { basic: [40_000, 75_000], standard: [60_000, 160_000], advanced: [250_000, 600_000] },
  booking: { basic: [40_000, 90_000], standard: [60_000, 160_000], advanced: [150_000, 450_000] },
  custom_app: { basic: [70_000, 170_000], standard: [120_000, 450_000], advanced: [250_000, 700_000] },
  pos_inventory: { basic: [35_000, 80_000], standard: [80_000, 200_000], advanced: [220_000, 420_000] },
  school: { basic: [120_000, 250_000], standard: [150_000, 400_000], advanced: [400_000, 750_000] },
  hotel: { basic: [80_000, 200_000], standard: [180_000, 400_000], advanced: [400_000, 900_000] },
  clinic: { basic: [90_000, 200_000], standard: [180_000, 450_000], advanced: [500_000, 1_200_000] },
  lms: { basic: [90_000, 220_000], standard: [180_000, 450_000], advanced: [450_000, 1_000_000] },
  crm: { basic: [150_000, 350_000], standard: [350_000, 800_000], advanced: [800_000, 1_500_000] },
  erp: { basic: [400_000, 800_000], standard: [800_000, 1_800_000], advanced: [1_500_000, 3_200_000] },
  marketplace: { basic: [150_000, 300_000], standard: [300_000, 700_000], advanced: [700_000, 1_500_000] },
};

const CATEGORY_WORDS: [string, string[]][] = [
  ['erp', ['erp', 'payroll', 'accounting', 'general ledger', 'procurement', 'manufacturing']],
  ['crm', ['crm', 'customer relationship', 'sales pipeline', 'lead management']],
  ['marketplace', ['marketplace', 'multi-vendor', 'multivendor', 'food delivery', 'rider']],
  ['hotel', ['hotel', 'guest house', 'guesthouse', 'resort', 'hostel', 'front desk', 'room assignment']],
  ['clinic', ['clinic', 'hospital', 'patient', 'doctor', 'pharmacy', 'medical']],
  ['lms', ['lms', 'learning management', 'e-learning', 'online course', 'quiz', 'lecture']],
  ['school', ['school', 'student', 'teacher', 'gradebook', 'timetable', 'principal', 'college']],
  ['pos_inventory', ['point of sale', 'pos', 'inventory', 'stock', 'barcode', 'cashier', 'warehouse']],
  ['ecommerce', ['e-commerce', 'ecommerce', 'online store', 'online shop', 'shopping cart', 'cart']],
  ['booking', ['booking', 'appointment', 'reservation', 'salon']],
  ['website', ['website', 'landing page', 'portfolio', 'company profile', 'blog']],
];

const CAPABILITIES: Record<string, { weight: number; words: string[] }> = {
  auth: { weight: 0, words: ['login', 'sign up', 'signup', 'register', 'authentication', 'role-based', 'role based'] },
  online_payments: { weight: 0.1, words: ['online payment', 'payment gateway', 'jazzcash', 'easypaisa', 'stripe', 'checkout'] },
  realtime: { weight: 0.15, words: ['real-time', 'real time', 'realtime', 'live tracking', 'live chat', 'push notification'] },
  ai_ml: { weight: 0.3, words: ['ai', 'artificial intelligence', 'machine learning', 'chatbot', 'recommendation engine'] },
  admin_panel: { weight: 0, words: ['admin panel', 'admin dashboard', 'administrator', 'back office'] },
  integrations: { weight: 0.08, words: ['third-party', 'third party', 'api integration', 'webhook', 'sms', 'whatsapp', 'fbr'] },
  maps_geo: { weight: 0.1, words: ['map', 'gps', 'geolocation', 'location tracking'] },
  messaging: { weight: 0.08, words: ['chat', 'messaging', 'inbox'] },
  reporting: { weight: 0, words: ['report', 'analytics', 'export', 'statistics'] },
};

const MOBILE = ['mobile app', 'android', 'ios', 'flutter', 'react native'];
const WEB = ['website', 'web app', 'web application', 'browser', 'web-based', 'web based', 'web portal'];
const PLATFORM_MULTIPLIER = { web: 1, mobile: 1.8, both: 2.4 } as const;

/** Mobile premium shrinks on large systems (100% at PKR 200k, 25% from PKR 2M), as in market.py. */
function platformFactor(platform: keyof typeof PLATFORM_MULTIPLIER, webPrice: number): number {
  const m = PLATFORM_MULTIPLIER[platform];
  const share =
    webPrice <= 200_000 ? 1 : webPrice >= 2_000_000 ? 0.25 : 1 - (0.75 * Math.log(webPrice / 200_000)) / Math.log(10);
  return 1 + (m - 1) * share;
}
const MULTI_BRANCH = ['multi-branch', 'multiple branches', 'multi-location', 'multiple hotels', 'multi-tenant', 'saas', 'multi-campus'];
const FILLER = /^(web( browser)? interface|user interface|deployment|documentation|testing|handover|hosting|training|setup)\b/i;
const BLENDED_RATE = { junior: 900, mid: 1500, senior: 2600 } as const;
const BAND_LOW = 0.8;
const BAND_HIGH = 1.25;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const has = (text: string, words: string[]) =>
  words.some((w) => new RegExp(`(?<![a-z0-9])${escape(w)}(?:s|es)?(?![a-z0-9])`).test(text));
const roundPkr = (n: number) => Math.round(n / 1000) * 1000;

function category(text: string, title: string): string {
  let best = 'custom_app';
  let bestScore = 0;
  for (const [cat, words] of CATEGORY_WORDS) {
    const generic = cat === 'booking' || cat === 'website';
    const hits = words.filter((w) => has(text, [w])).length + 2 * words.filter((w) => has(title, [w])).length;
    const score = (generic ? 1 : 2) * hits;
    if (score > bestScore) {
      best = cat;
      bestScore = score;
    }
  }
  return best;
}

export function fallbackEstimate(brief: BriefForEstimate): ModelEstimate {
  const text = [brief.title, brief.description, ...(brief.deliverables ?? []), ...(brief.techRequirements ?? []), brief.targetUsers ?? '']
    .join(' ')
    .toLowerCase();
  const cat = category(text, (brief.title ?? '').toLowerCase());
  const caps = Object.keys(CAPABILITIES).filter((c) => has(text, CAPABILITIES[c].words));
  const mobile = has(text, MOBILE);
  const platform = mobile && has(text, WEB) ? 'both' : mobile ? 'mobile' : 'web';

  const deliverables = (brief.deliverables ?? []).filter((d) => d.trim());
  const n = deliverables.filter((d) => !FILLER.test(d.trim())).length;
  const multiBranch = has(text, MULTI_BRANCH);
  const scope: Scope = multiBranch || n > 8 ? 'advanced' : n > 5 ? 'standard' : 'basic';
  const [min, max] = { basic: [3, 5], standard: [5, 8], advanced: [8, 12] }[scope];
  const extras = caps.reduce((s, c) => s + CAPABILITIES[c].weight, 0);
  const position = Math.min(1, Math.max(0, 0.65 * ((n - min) / (max - min)) + extras + (multiBranch ? 0.25 : 0)));

  const [lo, hi] = BANDS[cat][scope];
  const web = lo * (hi / lo) ** position;
  const price = web * platformFactor(platform, web);
  const point = roundPkr(price);
  const tier = caps.includes('ai_ml') || cat === 'erp' || price >= 700_000 ? 'senior' : price < 90_000 ? 'junior' : 'mid';
  const hours = price / BLENDED_RATE[tier];
  const team = hours <= 320 ? 1 : hours <= 900 ? 2 : 3;
  const days = Math.max(3, hours / (6 * team));

  // Line items by per-deliverable effort weight; costs add up exactly to the point budget.
  const weights = deliverables.map((d) => {
    if (FILLER.test(d.trim())) return 0.3;
    const lower = d.toLowerCase();
    return 1 + caps.reduce((s, c) => s + (has(lower, CAPABILITIES[c].words) ? CAPABILITIES[c].weight * 5 : 0), 0);
  });
  const totalW = weights.reduce((s, w) => s + w, 0) || 1;
  const costs = weights.map((w) => roundPkr((point * w) / totalW));
  if (costs.length) costs[weights.indexOf(Math.max(...weights))] += point - costs.reduce((s, c) => s + c, 0);
  const lineItems = deliverables.length
    ? deliverables.map((label, i) => ({
        label,
        cost: costs[i],
        days: Math.round(((days * weights[i]) / totalW) * 10) / 10,
        share: Math.round((weights[i] / totalW) * 10_000) / 10_000,
      }))
    : [{ label: 'Whole project', cost: point, days: Math.round(days * 10) / 10, share: 1 }];

  return {
    region: 'PK',
    currency: 'PKR',
    pakistanCalibrated: true,
    skillTier: tier,
    platform,
    category: cat,
    model: 'Rule-based fallback',
    minBudget: Math.min(point, roundPkr(price * BAND_LOW)),
    maxBudget: Math.max(point, roundPkr(price * BAND_HIGH)),
    pointBudget: point,
    estimatedDaysMin: Math.max(1, Math.floor(days * 0.85)),
    estimatedDaysMax: Math.ceil(days * 1.25),
    regionalMultiplier: 1.0,
    detectedCapabilities: caps,
    lineItems,
    modelTrainedAt: null,
  };
}
