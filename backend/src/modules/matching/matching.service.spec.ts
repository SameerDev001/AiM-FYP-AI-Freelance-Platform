import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { NegotiationStatus, ProjectStatus } from '@prisma/client';
import { MatchingService } from './matching.service.js';

const project = {
  id: 'p1',
  title: 'Clinic booking website',
  description: 'Patients book appointments online. React front end, NestJS API, PostgreSQL.',
  deliverables: ['Booking screen'],
  techRequirements: ['React', 'NestJS', 'PostgreSQL'],
  targetUsers: 'Clinics',
  isFrozen: true,
  status: ProjectStatus.SCOPED,
  costEstimate: { acknowledgedAt: new Date() },
};

const devUser = (id: string, name: string, skills: string[], impressions = 0) => ({
  id,
  createdAt: new Date(),
  profile: { name, skills, ratingAvg: 0, shortlistImpressions: impressions, bio: null, avatarUrl: null, available: true },
  portfolios: [],
  contractsAsDev: [],
});

describe('MatchingService (UC-04)', () => {
  let prisma: any;
  let ai: any;
  let stored: any[];
  let service: MatchingService;

  beforeEach(() => {
    stored = [];
    const devs = [
      devUser('d1', 'Ayesha', ['React', 'NestJS', 'PostgreSQL']),
      devUser('d2', 'Bilal', ['React']),
      devUser('d3', 'Hina', ['Swift']),
    ];
    prisma = {
      projectBrief: { findFirst: vi.fn().mockResolvedValue({ ...project }), update: vi.fn().mockReturnValue('update') },
      matchResult: {
        count: vi.fn().mockImplementation(() => Promise.resolve(stored.length)),
        deleteMany: vi.fn().mockReturnValue('delete'),
        createMany: vi.fn().mockImplementation(({ data }: any) => {
          stored = data.map((d: any) => ({ ...d, createdAt: new Date() }));
          return 'create';
        }),
        findMany: vi.fn().mockImplementation(() => Promise.resolve([...stored].sort((a, b) => a.rank - b.rank))),
        findUnique: vi.fn().mockImplementation(({ where }: any) =>
          Promise.resolve(stored.find((r) => r.developerId === where.projectId_developerId.developerId) ? { id: 'm' } : null),
        ),
      },
      profile: { updateMany: vi.fn().mockReturnValue('impressions'), findMany: vi.fn().mockResolvedValue([]) },
      user: {
        findMany: vi.fn().mockResolvedValue(devs),
        findUnique: vi.fn(),
      },
      negotiationSession: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn(),
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({ id: 'n1', status: NegotiationStatus.INVITED }),
        update: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'n1', status: data.status })),
      },
      $transaction: vi.fn().mockResolvedValue([]),
      $queryRaw: vi.fn(),
      $executeRaw: vi.fn(),
    };
    ai = { isConfigured: true, embed: vi.fn().mockResolvedValue(Array.from({ length: 1536 }, () => 0.01)) };
    const config = { get: vi.fn().mockReturnValue(undefined) } as any;
    service = new MatchingService(prisma, ai, { toView: (e: any) => e } as any, config);
  });

  it('refuses to match before the estimate is acknowledged (FR-CST-04)', async () => {
    prisma.projectBrief.findFirst.mockResolvedValue({ ...project, costEstimate: { acknowledgedAt: null } });
    await expect(service.shortlist('c1', 'p1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it("hides another client's project", async () => {
    prisma.projectBrief.findFirst.mockResolvedValue(null);
    await expect(service.shortlist('intruder', 'p1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('ranks by vector similarity and moves the project to MATCHING (FR-MAT-01/02)', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ ok: true }]) // brief has embedding
      .mockResolvedValueOnce([
        { userId: 'd1', sim: 0.82 },
        { userId: 'd2', sim: 0.61 },
        { userId: 'd3', sim: 0.4 },
      ]);
    const view = await service.shortlist('c1', 'p1');
    expect(view.source).toBe('VECTOR');
    expect(view.fallback).toBe(false);
    expect(view.developers.map((d) => d.developerId)).toEqual(['d1', 'd2', 'd3']);
    expect(view.developers[0].reasons.join(' ')).toMatch(/react/i);
    expect(prisma.projectBrief.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { status: ProjectStatus.MATCHING } });
    expect(prisma.profile.updateMany).toHaveBeenCalled(); // impressions recorded
  });

  it('falls back to an unranked keyword list when vectors are unavailable (FR-MAT-08)', async () => {
    ai.isConfigured = false;
    const view = await service.shortlist('c1', 'p1');
    expect(view.source).toBe('KEYWORD');
    expect(view.fallback).toBe(true);
    // alphabetical, only developers whose tags match the brief
    expect(view.developers.map((d) => d.name)).toEqual(['Ayesha', 'Bilal']);
    expect(view.developers.every((d) => d.matchPercent === null)).toBe(true);
  });

  it('falls back when the vector query fails', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ ok: true }]).mockRejectedValueOnce(new Error('index unavailable'));
    const view = await service.shortlist('c1', 'p1');
    expect(view.source).toBe('KEYWORD');
  });

  it('returns the stored shortlist without re-running unless asked', async () => {
    ai.isConfigured = false;
    await service.shortlist('c1', 'p1');
    prisma.matchResult.createMany.mockClear();
    await service.shortlist('c1', 'p1');
    expect(prisma.matchResult.createMany).not.toHaveBeenCalled();
    await service.shortlist('c1', 'p1', true);
    expect(prisma.matchResult.createMany).toHaveBeenCalled();
  });

  it('only lets the client invite shortlisted developers (FR-MAT-07, SSD-03)', async () => {
    ai.isConfigured = false;
    await service.shortlist('c1', 'p1');
    await expect(service.invite('c1', 'p1', 'd3')).rejects.toBeInstanceOf(ForbiddenException);
    const res = await service.invite('c1', 'p1', 'd1');
    expect(res.status).toBe(NegotiationStatus.INVITED);
    expect(prisma.negotiationSession.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { projectId: 'p1', clientId: 'c1', developerId: 'd1', status: NegotiationStatus.INVITED } }),
    );
  });

  it('limits open invitations per project', async () => {
    ai.isConfigured = false;
    await service.shortlist('c1', 'p1');
    prisma.negotiationSession.count.mockResolvedValue(3);
    await expect(service.invite('c1', 'p1', 'd1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lets a developer accept an invitation once', async () => {
    prisma.negotiationSession.findFirst.mockResolvedValue({ id: 'n1', status: NegotiationStatus.INVITED });
    expect((await service.respond('d1', 'n1', true)).status).toBe(NegotiationStatus.ACTIVE);
    prisma.negotiationSession.findFirst.mockResolvedValue({ id: 'n1', status: NegotiationStatus.ACTIVE });
    await expect(service.respond('d1', 'n1', false)).rejects.toBeInstanceOf(ConflictException);
  });

  it('builds the profile embedding text from skills, bio and portfolio', () => {
    const text = MatchingService.profileText({
      skills: ['React'],
      bio: 'Full-stack developer in Lahore.',
      portfolios: [{ title: 'Clinic app', description: 'Booking system' }],
    });
    expect(text).toContain('Skills: React');
    expect(text).toContain('Project: Clinic app');
  });
});
