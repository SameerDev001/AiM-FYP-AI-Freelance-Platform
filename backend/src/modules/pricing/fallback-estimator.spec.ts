import { describe, it, expect } from 'vitest';
import { fallbackEstimate } from './fallback-estimator.js';
import type { BriefForEstimate } from '../../integrations/pricing/pricing-model.client.js';

const brief = (over: Partial<BriefForEstimate> = {}): BriefForEstimate => ({
  title: 'Clinic booking',
  description: 'A web app with login accounts, payment checkout, and an admin dashboard for dentists.',
  deliverables: ['Booking screen', 'Payment checkout', 'Admin dashboard'],
  techRequirements: ['React', 'NestJS'],
  milestones: [],
  targetUsers: 'Clinics',
  ...over,
});

describe('fallbackEstimate (FR-CST-06)', () => {
  it('detects capabilities from the brief text', () => {
    const e = fallbackEstimate(brief());
    expect(e.detectedCapabilities).toEqual(expect.arrayContaining(['auth', 'online_payments', 'admin_panel']));
  });

  it('keeps min <= point <= max and days ordered', () => {
    const e = fallbackEstimate(brief());
    expect(e.minBudget).toBeLessThanOrEqual(e.pointBudget);
    expect(e.pointBudget).toBeLessThanOrEqual(e.maxBudget);
    expect(e.estimatedDaysMin).toBeLessThanOrEqual(e.estimatedDaysMax);
  });

  it('returns a line item per deliverable summing to the point budget (FR-CST-02)', () => {
    const e = fallbackEstimate(brief());
    expect(e.lineItems).toHaveLength(3);
    const sum = e.lineItems.reduce((s, li) => s + li.cost, 0);
    expect(sum).toBe(e.pointBudget);
  });

  it('costs more with more scope', () => {
    const small = fallbackEstimate(brief({ deliverables: ['One screen'], description: 'A simple web app.' }));
    const big = fallbackEstimate(brief({ deliverables: Array.from({ length: 10 }, (_, i) => `Screen ${i}`) }));
    expect(big.pointBudget).toBeGreaterThan(small.pointBudget);
  });

  it('prices a simple hotel system at Pakistani market rates, not lakhs too high', () => {
    const e = fallbackEstimate({
      title: 'Hotel Management System',
      description:
        'A hotel management system to help hotel staff manage bookings, room assignments, and guest check-ins via a web browser. ' +
        'It includes tracking reservations, check-in details, room assignments, and payment checks.',
      deliverables: ['Check-in details module', 'Reservation tracking features', 'Room assignment module', 'Payment check feature', 'Web browser interface'],
      techRequirements: ['Web browser based application'],
      milestones: [],
      targetUsers: 'Hotel staff and administrators',
    });
    expect(e.category).toBe('hotel');
    expect(e.pointBudget).toBeGreaterThanOrEqual(60_000);
    expect(e.maxBudget).toBeLessThanOrEqual(400_000);
    expect(e.detectedCapabilities).not.toContain('online_payments');
  });

  it('prices a multi-branch ERP far above a small website', () => {
    const site = fallbackEstimate(brief({ title: 'Company profile website', description: 'A simple website.', deliverables: ['Home page', 'Contact form'] }));
    const erp = fallbackEstimate(
      brief({
        title: 'Company ERP',
        description: 'ERP with multiple branches: accounting, payroll, inventory and procurement.',
        deliverables: Array.from({ length: 10 }, (_, i) => `Module ${i}`),
      }),
    );
    expect(site.pointBudget).toBeLessThan(100_000);
    expect(erp.pointBudget).toBeGreaterThan(1_500_000);
  });

  it('is labelled Pakistan-calibrated PKR', () => {
    const e = fallbackEstimate(brief());
    expect(e.currency).toBe('PKR');
    expect(e.pakistanCalibrated).toBe(true);
    expect(e.modelTrainedAt).toBeNull();
  });
});
