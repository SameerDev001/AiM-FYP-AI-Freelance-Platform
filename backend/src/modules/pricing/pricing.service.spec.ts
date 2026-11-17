import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PricingService } from './pricing.service.js';
import { PricingUnavailableError, type ModelEstimate } from '../../integrations/pricing/pricing-model.client.js';

const lockedBrief = {
  id: 'p1',
  title: 'Clinic booking',
  description: 'A web app with login, payment and admin dashboard.',
  deliverables: ['Booking', 'Payment', 'Admin'],
  techRequirements: ['React'],
  milestones: [],
  targetUsers: 'Clinics',
  isFrozen: true,
};

const modelEstimate: ModelEstimate = {
  region: 'PK',
  currency: 'PKR',
  pakistanCalibrated: true,
  skillTier: 'mid',
  platform: 'web',
  category: 'clinic',
  model: 'Random forest',
  minBudget: 150_000,
  maxBudget: 240_000,
  pointBudget: 190_000,
  estimatedDaysMin: 23,
  estimatedDaysMax: 32,
  regionalMultiplier: 1.0,
  detectedCapabilities: ['auth', 'payments', 'admin_dashboard'],
  lineItems: [{ label: 'Booking', cost: 63_000, days: 8, share: 0.33 }],
  modelTrainedAt: '2026-11-17T17:31:53Z',
};

function rowFromCreate(data: any) {
  return {
    projectId: data.projectId,
    minBudget: data.minBudget,
    maxBudget: data.maxBudget,
    pointBudget: data.pointBudget,
    currency: data.currency,
    estimatedDaysMin: data.estimatedDaysMin,
    estimatedDaysMax: data.estimatedDaysMax,
    regionalMultiplier: data.regionalMultiplier,
    skillTier: data.skillTier,
    detectedCapabilities: data.detectedCapabilities,
    lineItems: data.lineItems,
    source: data.source,
    modelTrainedAt: data.modelTrainedAt,
    notes: data.notes ?? null,
    acknowledgedAt: null,
    createdAt: new Date(),
  };
}

describe('PricingService (UC-03)', () => {
  let prisma: any;
  let model: any;
  let service: PricingService;

  beforeEach(() => {
    prisma = {
      projectBrief: { findFirst: vi.fn().mockResolvedValue({ ...lockedBrief }) },
      costEstimate: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockImplementation(({ create }: any) => rowFromCreate(create)),
        update: vi.fn().mockImplementation(({ data }: any) => ({ ...rowFromCreate({ projectId: 'p1', ...modelEstimate }), acknowledgedAt: data.acknowledgedAt })),
      },
    };
    model = { predict: vi.fn().mockResolvedValue(modelEstimate), isHealthy: vi.fn().mockResolvedValue(true) };
    service = new PricingService(prisma, model, { get: vi.fn().mockReturnValue('280') } as any);
  });

  it('generates and stores a MODEL estimate for a locked brief', async () => {
    const view = await service.generate('c1', 'p1');
    expect(model.predict).toHaveBeenCalled();
    expect(view.source).toBe('MODEL');
    // The model prices in PKR directly: no conversion.
    expect(view.currency).toBe('PKR');
    expect(view.minBudget).toBe(150_000);
    expect(view.lineItems[0].cost).toBe(63_000);
    expect(view.exchangeRate).toBeNull();
    expect(prisma.costEstimate.upsert.mock.calls[0][0].create.currency).toBe('PKR');
    expect(view.binding).toBe(false);
    expect(view.pakistanCalibrated).toBe(true);
    expect(prisma.costEstimate.upsert.mock.calls[0][0].create.source).toBe('MODEL');
  });

  it('refuses to estimate a brief that is not locked (FR-CST-01)', async () => {
    prisma.projectBrief.findFirst.mockResolvedValue({ ...lockedBrief, isFrozen: false });
    await expect(service.generate('c1', 'p1')).rejects.toBeInstanceOf(BadRequestException);
    expect(model.predict).not.toHaveBeenCalled();
  });

  it("hides another client's project", async () => {
    prisma.projectBrief.findFirst.mockResolvedValue(null);
    await expect(service.generate('intruder', 'p1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('falls back to a rule-based estimate when the model is unavailable (FR-CST-06)', async () => {
    model.predict.mockRejectedValue(new PricingUnavailableError('down'));
    const view = await service.generate('c1', 'p1');
    expect(view.source).toBe('FALLBACK');
    expect(view.pointBudget).toBeGreaterThan(0);
    expect(prisma.costEstimate.upsert.mock.calls[0][0].create.notes).toMatch(/temporarily unavailable/i);
  });

  it('returns the existing estimate without re-predicting (idempotent)', async () => {
    prisma.costEstimate.findUnique.mockResolvedValue(rowFromCreate({ projectId: 'p1', ...modelEstimate, source: 'MODEL' }));
    const view = await service.generate('c1', 'p1');
    expect(model.predict).not.toHaveBeenCalled();
    expect(view.source).toBe('MODEL');
  });

  it('recomputes an estimate left by the retired USD model and asks for a fresh acknowledgement', async () => {
    prisma.costEstimate.findUnique.mockResolvedValue({
      ...rowFromCreate({ projectId: 'p1', ...modelEstimate, currency: 'USD', minBudget: 2565, maxBudget: 3471, pointBudget: 3018 }),
      acknowledgedAt: new Date('2026-11-20T12:00:00Z'),
    });
    prisma.costEstimate.update.mockImplementation(({ data }: any) => rowFromCreate({ projectId: 'p1', ...data }));
    const view = await service.generate('c1', 'p1');
    expect(model.predict).toHaveBeenCalled();
    const data = prisma.costEstimate.update.mock.calls[0][0].data;
    expect(data.currency).toBe('PKR');
    expect(data.acknowledgedAt).toBeNull();
    expect(view.pointBudget).toBe(190_000);
    expect(view.exchangeRate).toBeNull();
  });

  it('reading a legacy USD estimate also recomputes it', async () => {
    prisma.costEstimate.findUnique.mockResolvedValue(rowFromCreate({ projectId: 'p1', ...modelEstimate, currency: 'USD', pointBudget: 3018 }));
    prisma.costEstimate.update.mockImplementation(({ data }: any) => rowFromCreate({ projectId: 'p1', ...data }));
    const view = await service.get('c1', 'p1');
    expect(model.predict).toHaveBeenCalled();
    expect(view?.currency).toBe('PKR');
  });

  it('a matched developer sees the recomputed PKR estimate, not the converted USD one', async () => {
    prisma.projectBrief.findUnique = vi.fn().mockResolvedValue({ ...lockedBrief });
    prisma.costEstimate.findUnique.mockResolvedValue(rowFromCreate({ projectId: 'p1', ...modelEstimate, currency: 'USD', pointBudget: 3018 }));
    prisma.costEstimate.update.mockImplementation(({ data }: any) => rowFromCreate({ projectId: 'p1', ...data }));
    const view = await service.viewForMatchedDeveloper('p1');
    expect(model.predict).toHaveBeenCalled();
    expect(view?.exchangeRate).toBeNull();
    expect(view?.pointBudget).toBe(modelEstimate.pointBudget);
  });

  it('a matched developer gets a current estimate as stored', async () => {
    prisma.costEstimate.findUnique.mockResolvedValue(rowFromCreate({ projectId: 'p1', ...modelEstimate }));
    const view = await service.viewForMatchedDeveloper('p1');
    expect(model.predict).not.toHaveBeenCalled();
    expect(view?.minBudget).toBe(modelEstimate.minBudget);
  });

  it('records acknowledgement (FR-CST-04)', async () => {
    prisma.costEstimate.findUnique.mockResolvedValue({ acknowledgedAt: null });
    const view = await service.acknowledge('c1', 'p1');
    expect(view.acknowledgedAt).toBeTruthy();
    expect(prisma.costEstimate.update).toHaveBeenCalled();
  });

  it('acknowledging twice keeps the first timestamp', async () => {
    const first = new Date('2026-01-01T00:00:00Z');
    prisma.costEstimate.findUnique.mockResolvedValue({ acknowledgedAt: first });
    await service.acknowledge('c1', 'p1');
    expect(prisma.costEstimate.update.mock.calls[0][0].data.acknowledgedAt).toEqual(first);
  });

  it('rejects acknowledging before an estimate exists', async () => {
    prisma.costEstimate.findUnique.mockResolvedValue(null);
    await expect(service.acknowledge('c1', 'p1')).rejects.toBeInstanceOf(BadRequestException);
  });
});
