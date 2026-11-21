import { randomUUID } from 'node:crypto';
import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NegotiationStatus, Role } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import { MatchingService } from './matching.service.js';

/**
 * Live UC-04 test against the real PostgreSQL + pgvector database: the HNSW
 * cosine query, the fairness policy, the shortlist tables and the invitation
 * hand-off. Embeddings are fixed test vectors (no AI API calls).
 *
 * Real developer rows that the run touches (lazy embeddings, impression
 * counters) are restored afterwards. Run explicitly:
 *   vitest run --config ./vitest.config.live.ts src/modules/matching/matching.live.spec.ts
 */

const DIM = 1536;
const vec = (weights: Record<number, number>) => {
  const v = Array.from({ length: DIM }, () => 0);
  for (const [i, w] of Object.entries(weights)) v[Number(i)] = w;
  return `[${v.join(',')}]`;
};
/** Unit-ish vector at a given cosine similarity to e0. */
const atSimilarity = (s: number) => vec({ 0: s, 1: Math.sqrt(1 - s * s) });

const tag = `uc04-live-${Date.now()}`;
const prisma = new PrismaService();
let reachable = true;

const ids = { client: randomUUID(), project: randomUUID(), devs: [] as string[] };
const devSpecs = [
  { name: 'Live Est A', sim: 0.99, impressions: 50 },
  { name: 'Live Est B', sim: 0.97, impressions: 50 },
  { name: 'Live Est C', sim: 0.95, impressions: 50 },
  { name: 'Live Est D', sim: 0.93, impressions: 50 },
  { name: 'Live New E', sim: 0.7, impressions: 0 },
  { name: 'Live New F', sim: 0.6, impressions: 0 },
];
let snapshot: { userId: string; embeddingStale: boolean; shortlistImpressions: number }[] = [];

// Real profiles that get lazily embedded get a vector orthogonal to the brief.
const fakeAi = { isConfigured: true, embed: async () => Array.from({ length: DIM }, (_, i) => (i === 1500 ? 1 : 0)), label: 'test' } as any;
const config = { get: () => undefined } as any;
const service = new MatchingService(prisma, fakeAi, new PricingService(prisma, {} as any, config), config);

describe.sequential('UC-04 matching against the live database', () => {
  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      reachable = false;
      return;
    }
    snapshot = await prisma.profile.findMany({
      where: { user: { role: Role.DEVELOPER } },
      select: { userId: true, embeddingStale: true, shortlistImpressions: true },
    });

    await prisma.user.create({
      data: {
        id: ids.client,
        role: Role.CLIENT,
        email: `${tag}-client@example.test`,
        isVerified: true,
        profile: { create: { name: 'Live Client' } },
      },
    });
    ids.devs = devSpecs.map(() => randomUUID());
    await Promise.all(devSpecs.map(async (d, i) => {
      const id = ids.devs[i];
      await prisma.user.create({
        data: {
          id,
          role: Role.DEVELOPER,
          email: `${tag}-dev${i}@example.test`,
          isVerified: true,
          profile: {
            create: {
              name: d.name,
              bio: 'React and NestJS developer.',
              skills: ['React', 'NestJS', 'PostgreSQL'],
              shortlistImpressions: d.impressions,
              embeddingStale: false,
            },
          },
        },
      });
      await prisma.$executeRaw`UPDATE "Profile" SET "embedding" = ${atSimilarity(d.sim)}::vector WHERE "userId" = ${id}`;
    }));

    await prisma.projectBrief.create({
      data: {
        id: ids.project,
        clientId: ids.client,
        title: `${tag} clinic booking`,
        description: 'A booking website for a clinic with a React front end and a NestJS API on PostgreSQL.',
        deliverables: ['Booking screen'],
        techRequirements: ['React', 'NestJS', 'PostgreSQL'],
        isFrozen: true,
        status: 'SCOPED',
        lockedAt: new Date(),
        costEstimate: {
          create: { minBudget: 2652, maxBudget: 3588, pointBudget: 3120, acknowledgedAt: new Date() },
        },
      },
    });
    await prisma.$executeRaw`UPDATE "ProjectBrief" SET "embedding" = ${vec({ 0: 1 })}::vector WHERE "id" = ${ids.project}`;
  }, 180_000);

  afterAll(async () => {
    if (!reachable) return;
    await prisma.negotiationSession.deleteMany({ where: { projectId: ids.project } });
    // A locked brief cannot be deleted (NFR-REL-05); lift the guard only for this test row.
    await prisma.$transaction([
      prisma.$executeRawUnsafe('ALTER TABLE "ProjectBrief" DISABLE TRIGGER project_brief_immutable'),
      prisma.projectBrief.deleteMany({ where: { id: ids.project } }),
      prisma.$executeRawUnsafe('ALTER TABLE "ProjectBrief" ENABLE TRIGGER project_brief_immutable'),
    ]);
    await prisma.user.deleteMany({ where: { id: { in: [ids.client, ...ids.devs] } } });
    // Restore real developer rows this run touched.
    for (const s of snapshot) {
      await prisma.profile.update({
        where: { userId: s.userId },
        data: { shortlistImpressions: s.shortlistImpressions, embeddingStale: s.embeddingStale },
      });
      if (s.embeddingStale) await prisma.$executeRaw`UPDATE "Profile" SET "embedding" = NULL WHERE "userId" = ${s.userId}`;
    }
    await prisma.$disconnect();
  }, 180_000);

  it('ranks by pgvector cosine similarity and keeps places for newer developers', async (ctx) => {
    if (!reachable) ctx.skip();
    const view = await service.shortlist(ids.client, ids.project, true);
    expect(view.source).toBe('VECTOR');
    const names = view.developers.map((d) => d.name);
    // FR-MAT-03: at most 3 of 5 places for developers above the visibility threshold
    expect(names.filter((n) => n.startsWith('Live Est'))).toEqual(['Live Est A', 'Live Est B', 'Live Est C']);
    expect(names).toEqual(expect.arrayContaining(['Live New E', 'Live New F']));
    expect(names).not.toContain('Live Est D');
    expect(view.developers.find((d) => d.name === 'Live New E')?.isNewcomer).toBe(true);
    expect(view.developers[0].reasons.join(' ')).toMatch(/closely matches/i);

    const project = await prisma.projectBrief.findUnique({ where: { id: ids.project }, select: { status: true } });
    expect(project?.status).toBe('MATCHING');
    const a = await prisma.profile.findUnique({ where: { userId: ids.devs[0] }, select: { shortlistImpressions: true } });
    expect(a?.shortlistImpressions).toBe(51);
  });

  it('serves the full profile and the invitation hand-off', async (ctx) => {
    if (!reachable) ctx.skip();
    const devE = ids.devs[4];
    const profile = await service.developerProfile(ids.client, ids.project, devE);
    expect(profile.name).toBe('Live New E');
    expect(profile).not.toHaveProperty('email');

    const inv = await service.invite(ids.client, ids.project, devE);
    expect(inv.status).toBe(NegotiationStatus.INVITED);
    const again = await service.invite(ids.client, ids.project, devE);
    expect(again.invitationId).toBe(inv.invitationId);

    const list = await service.invitations(devE);
    expect(list[0].project.title).toContain(tag);
    expect(list[0].estimate?.currency).toBe('PKR');

    const res = await service.respond(devE, inv.invitationId, true);
    expect(res.status).toBe(NegotiationStatus.ACTIVE);
  });
});
