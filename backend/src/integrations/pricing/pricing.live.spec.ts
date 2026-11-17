import { describe, it, expect, beforeAll } from 'vitest';
import { PricingModelClient, type BriefForEstimate } from './pricing-model.client.js';

/**
 * Live contract test between the NestJS client and the running Python pricing
 * service (ml/pricing-service, port 8001). Skipped automatically when the
 * service is not reachable. Run explicitly:
 *   vitest run src/integrations/pricing/pricing.live.spec.ts
 */

const URL = process.env.PRICING_SERVICE_URL ?? 'http://localhost:8001';
const config = {
  get: (k: string) => ({ PRICING_SERVICE_URL: URL, PRICING_TIMEOUT_MS: 15_000 } as Record<string, unknown>)[k],
} as any;

async function serviceUp(): Promise<boolean> {
  try {
    const res = await fetch(`${URL}/health`, { signal: AbortSignal.timeout(2_000) });
    return res.ok;
  } catch {
    return false;
  }
}

const brief: BriefForEstimate = {
  title: 'Dental clinic booking',
  description:
    'A web application with patient accounts and login, online payment checkout with card, and an admin dashboard to manage dentists.',
  deliverables: ['Patient booking screen', 'Doctor calendar', 'Admin dashboard to manage dentists', 'Payment checkout page'],
  techRequirements: ['React', 'NestJS', 'PostgreSQL'],
  milestones: [{ title: 'Booking' }],
  targetUsers: 'Clinics',
};

let up = false;
beforeAll(async () => {
  up = await serviceUp();
});

describe('PricingModelClient live contract', () => {
  it('reports the model as healthy', async ({ skip }) => {
    if (!up) return skip();
    const client = new PricingModelClient(config);
    expect(await client.isHealthy()).toBe(true);
  });

  it('returns a well-formed estimate for a real brief', async ({ skip }) => {
    if (!up) return skip();
    const client = new PricingModelClient(config);
    const e = await client.predict(brief);

    expect(e.currency).toBe('USD');
    expect(e.pakistanCalibrated).toBe(true);
    expect(e.minBudget).toBeLessThanOrEqual(e.pointBudget);
    expect(e.pointBudget).toBeLessThanOrEqual(e.maxBudget);
    expect(e.estimatedDaysMin).toBeLessThanOrEqual(e.estimatedDaysMax);
    expect(e.detectedCapabilities).toEqual(expect.arrayContaining(['auth', 'payments', 'admin_dashboard']));
    expect(e.lineItems).toHaveLength(brief.deliverables.length);
    const sum = e.lineItems.reduce((s, li) => s + li.cost, 0);
    expect(Math.abs(sum - e.pointBudget) / e.pointBudget).toBeLessThan(0.02);
    console.log(`[live] ${brief.title}: $${e.minBudget}-$${e.maxBudget}, ${e.estimatedDaysMin}-${e.estimatedDaysMax}d, tier ${e.skillTier}`);
  });
});
