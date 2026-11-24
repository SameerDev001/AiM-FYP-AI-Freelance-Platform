import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdminService } from './admin.service.js';

describe('AdminService', () => {
  let prisma: any;
  let pricing: any;
  let ai: any;
  let service: AdminService;

  beforeEach(() => {
    prisma = {
      user: { count: vi.fn() },
      projectBrief: { count: vi.fn() },
      costEstimate: { count: vi.fn() },
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    // user.count resolves in call order: total, clients, developers, admins
    prisma.user.count
      .mockResolvedValueOnce(42)
      .mockResolvedValueOnce(30)
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(2);
    // projectBrief.count: projects, locked
    prisma.projectBrief.count.mockResolvedValueOnce(15).mockResolvedValueOnce(9);
    // costEstimate.count: estimates, acknowledged
    prisma.costEstimate.count.mockResolvedValueOnce(7).mockResolvedValueOnce(4);
    pricing = { modelHealthy: vi.fn().mockResolvedValue(true) };
    ai = { isConfigured: true };
    service = new AdminService(prisma, pricing, ai);
  });

  it('aggregates real counts and service health', async () => {
    const s = await service.getStats();
    expect(s.users).toBe(42);
    expect(s.clients).toBe(30);
    expect(s.developers).toBe(10);
    expect(s.admins).toBe(2);
    expect(s.projects).toBe(15);
    expect(s.lockedProjects).toBe(9);
    expect(s.estimates).toBe(7);
    expect(s.acknowledgedEstimates).toBe(4);
    expect(s.services).toEqual({ api: true, database: true, pricingModel: true, aiScoping: true });
  });

  it('reports the database as down when the probe fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection refused'));
    const s = await service.getStats();
    expect(s.services.database).toBe(false);
    // other metrics still resolve
    expect(s.users).toBe(42);
  });

  it('reflects an offline pricing model and unconfigured AI', async () => {
    pricing.modelHealthy.mockResolvedValue(false);
    ai.isConfigured = false;
    const s = await service.getStats();
    expect(s.services.pricingModel).toBe(false);
    expect(s.services.aiScoping).toBe(false);
  });
});
