import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChallengeStatus, NegotiationStatus, ProjectStatus, Role } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { AI_PROVIDER, type AiProvider } from '../../integrations/ai/ai-provider.interface.js';
import { PricingService } from '../pricing/pricing.service.js';
import {
  applyFairness,
  briefTerms,
  byScore,
  reasonsFor,
  scoreCandidate,
  scoreSkills,
  type MatchCandidate,
} from './matching.engine.js';

/** UC-E03 step 2: raw semantic candidates fetched before reranking. */
const VECTOR_POOL = 50;
/** Most profiles embedded in one shortlist run (keeps a run within a few seconds). */
const EMBED_BATCH = 25;
/** FR-MAT-08 fallback list length. */
const FALLBACK_LIMIT = 20;
/** Open invitations a client may have per project. */
const MAX_OPEN_INVITES = 3;

type Source = 'VECTOR' | 'KEYWORD';

/**
 * UC-04 Developer Vector Matching and Fair Discovery (Assistive AI: the client
 * makes the final choice, FR-MAT-07). Ranks verified, available developers by
 * semantic fit (pgvector), skill coverage and track record, applies the
 * fairness policy, and hands off to negotiation via an invitation.
 */
@Injectable()
export class MatchingService {
  private readonly logger = new Logger(MatchingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
    private readonly pricing: PricingService,
    private readonly config: ConfigService,
  ) {}

  private get options() {
    const num = (k: string, d: number) => {
      const v = Number(this.config.get(k));
      return Number.isFinite(v) && v > 0 ? v : d;
    };
    return {
      size: num('MATCHING_SHORTLIST_SIZE', 5),
      maxEstablishedShare: Math.min(1, num('MATCHING_MAX_ESTABLISHED_SHARE', 0.6)),
      visibilityThreshold: num('MATCHING_VISIBILITY_THRESHOLD', 20),
      requireChallenge: String(this.config.get('MATCHING_REQUIRE_CHALLENGE')) === 'true',
    };
  }

  // ---------------------------------------------------------------- client side

  /** Project the client owns, locked, with an acknowledged estimate (FR-CST-04). */
  private async matchableProject(clientId: string, projectId: string) {
    const project = await this.prisma.projectBrief.findFirst({
      where: { id: projectId, clientId },
      select: {
        id: true,
        title: true,
        description: true,
        deliverables: true,
        techRequirements: true,
        targetUsers: true,
        isFrozen: true,
        status: true,
        costEstimate: { select: { acknowledgedAt: true } },
      },
    });
    if (!project) throw new NotFoundException('Project not found.');
    if (!project.isFrozen) throw new BadRequestException('Lock the project brief before finding developers.');
    if (!project.costEstimate?.acknowledgedAt) {
      throw new BadRequestException('Acknowledge the cost estimate before finding developers.');
    }
    return project;
  }

  /** Stored shortlist, generating it the first time (or when `refresh` is set). */
  async shortlist(clientId: string, projectId: string, refresh = false) {
    const project = await this.matchableProject(clientId, projectId);
    const existing = await this.prisma.matchResult.count({ where: { projectId } });
    let capRelaxed = false;
    if (refresh || existing === 0) capRelaxed = await this.generate(project);
    return this.view(projectId, project.title, capRelaxed);
  }

  private async generate(project: Awaited<ReturnType<MatchingService['matchableProject']>>): Promise<boolean> {
    const opts = this.options;
    const terms = briefTerms(project);
    const candidates = await this.eligibleCandidates(opts.requireChallenge);

    let source: Source = 'KEYWORD';
    let ranked: ReturnType<typeof scoreCandidate>[] = [];

    if (candidates.length && this.ai.isConfigured && (await this.briefHasEmbedding(project.id))) {
      try {
        await this.refreshEmbeddings(candidates.map((c) => c.userId));
        const sims = await this.similarities(project.id, candidates.map((c) => c.userId));
        if (sims.size) {
          source = 'VECTOR';
          ranked = candidates
            .filter((c) => sims.has(c.userId))
            .map((c) => scoreCandidate({ ...c, semantic: sims.get(c.userId)! }, terms, true))
            .sort(byScore);
        }
      } catch (err: any) {
        this.logger.warn(`Vector matching unavailable for ${project.id}, using keyword fallback: ${err?.message}`);
      }
    }

    let rows: {
      developerId: string;
      rank: number;
      matchScore: number;
      fairnessAdjustedScore: number;
      semanticScore: number | null;
      skillCoverage: number;
      matchedSkills: string[];
      reasons: string[];
      isNewcomer: boolean;
      source: Source;
    }[];
    let capRelaxed = false;

    if (source === 'VECTOR') {
      const fair = applyFairness(ranked, opts);
      capRelaxed = fair.capRelaxed;
      rows = fair.picks.map((p) => ({
        developerId: p.userId,
        rank: p.rank,
        matchScore: p.score,
        fairnessAdjustedScore: p.fairnessScore,
        semanticScore: p.semantic,
        skillCoverage: p.skillCoverage,
        matchedSkills: p.matchedSkills,
        reasons: reasonsFor(p, true),
        isNewcomer: p.isNewcomer,
        source,
      }));
    } else {
      // FR-MAT-08: keyword skill-tag filter, unranked (alphabetical), labelled as fallback.
      rows = candidates
        .map((c) => ({ c, ...scoreSkills(c.skills, terms) }))
        .filter((x) => x.matched.length > 0)
        .sort((a, b) => a.c.name.localeCompare(b.c.name))
        .slice(0, FALLBACK_LIMIT)
        .map((x, i) => ({
          developerId: x.c.userId,
          rank: i + 1,
          matchScore: 0,
          fairnessAdjustedScore: 0,
          semanticScore: null,
          skillCoverage: x.coverage,
          matchedSkills: x.matched,
          reasons: [`Lists ${x.matched.slice(0, 4).join(', ')}, which your brief needs`],
          isNewcomer: false,
          source,
        }));
    }

    await this.prisma.$transaction([
      this.prisma.matchResult.deleteMany({ where: { projectId: project.id } }),
      this.prisma.matchResult.createMany({ data: rows.map((r) => ({ ...r, projectId: project.id })) }),
      // FR-MAT-03: record exposure so the fairness policy has history to work with.
      this.prisma.profile.updateMany({
        where: { userId: { in: rows.map((r) => r.developerId) } },
        data: { shortlistImpressions: { increment: 1 } },
      }),
      ...(project.status === ProjectStatus.SCOPED
        ? [this.prisma.projectBrief.update({ where: { id: project.id }, data: { status: ProjectStatus.MATCHING } })]
        : []),
    ]);
    return capRelaxed;
  }

  /**
   * Verified developers who are available, have skill tags, and (when the
   * challenge gate is on, FR-MAT-04 / FR-PRT-05) a passed portfolio challenge
   * or a completed project.
   */
  private async eligibleCandidates(requireChallenge: boolean): Promise<MatchCandidate[]> {
    const devs = await this.prisma.user.findMany({
      where: {
        role: Role.DEVELOPER,
        isVerified: true,
        profile: { is: { available: true, NOT: { skills: { isEmpty: true } } } },
      },
      select: {
        id: true,
        profile: { select: { name: true, skills: true, ratingAvg: true, shortlistImpressions: true } },
        portfolios: { select: { challenges: { select: { status: true } } } },
        contractsAsDev: { select: { status: true } },
      },
    });

    return devs
      .map((d) => {
        const challenges = d.portfolios.flatMap((p) => p.challenges);
        const passed = challenges.filter((c) => c.status === ChallengeStatus.PASSED).length;
        const completed = d.contractsAsDev.filter((c) => c.status === 'COMPLETED').length;
        const active = d.contractsAsDev.filter((c) => c.status === 'ACTIVE').length;
        return {
          userId: d.id,
          name: d.profile?.name ?? 'Developer',
          skills: d.profile?.skills ?? [],
          semantic: null,
          ratingAvg: d.profile?.ratingAvg ?? 0,
          ratedProjects: completed,
          passedChallenges: passed,
          activeProjects: active,
          impressions: d.profile?.shortlistImpressions ?? 0,
        };
      })
      .filter((c) => !requireChallenge || c.passedChallenges > 0 || c.ratedProjects > 0);
  }

  private async briefHasEmbedding(projectId: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT ("embedding" IS NOT NULL) AS ok FROM "ProjectBrief" WHERE "id" = ${projectId}`;
    return Boolean(rows[0]?.ok);
  }

  /** Text used to embed a developer profile. */
  static profileText(p: { skills: string[]; bio: string | null; portfolios: { title: string; description: string }[] }) {
    return [
      p.skills.length ? `Skills: ${p.skills.join(', ')}` : '',
      p.bio ? `About: ${p.bio}` : '',
      ...p.portfolios.map((x) => `Project: ${x.title}. ${x.description}`),
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 6000);
  }

  /** Embed profiles that changed since their last embedding (lazily, in a bounded batch). */
  private async refreshEmbeddings(userIds: string[]) {
    const stale = await this.prisma.profile.findMany({
      where: { userId: { in: userIds }, embeddingStale: true },
      select: { userId: true, skills: true, bio: true, user: { select: { portfolios: { select: { title: true, description: true } } } } },
      take: EMBED_BATCH,
    });
    for (const p of stale) {
      const text = MatchingService.profileText({ skills: p.skills, bio: p.bio, portfolios: p.user.portfolios });
      if (!text) continue;
      const vector = await this.ai.embed(text);
      if (vector.length !== 1536) throw new Error(`profile embedding has ${vector.length} dimensions`);
      await this.prisma.$executeRaw`
        UPDATE "Profile" SET "embedding" = ${`[${vector.join(',')}]`}::vector, "embeddingStale" = false
        WHERE "userId" = ${p.userId}`;
    }
  }

  /** UC-E03 steps 1–2: cosine similarity over the HNSW index, top 50. */
  private async similarities(projectId: string, userIds: string[]): Promise<Map<string, number>> {
    const rows = await this.prisma.$queryRaw<{ userId: string; sim: number }[]>`
      SELECT p."userId", 1 - (p."embedding" <=> b."embedding") AS sim
      FROM "Profile" p, "ProjectBrief" b
      WHERE b."id" = ${projectId}
        AND p."embedding" IS NOT NULL
        AND p."userId" = ANY(${userIds}::text[])
      ORDER BY p."embedding" <=> b."embedding"
      LIMIT ${VECTOR_POOL}`;
    return new Map(rows.map((r) => [r.userId, Number(r.sim)]));
  }

  /** FR-MAT-05: shortlist entries with skill tags, availability, rating and challenge record. */
  private async view(projectId: string, projectTitle: string, capRelaxed = false) {
    const results = await this.prisma.matchResult.findMany({ where: { projectId }, orderBy: { rank: 'asc' } });
    const ids = results.map((r) => r.developerId);
    const [users, invites] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          createdAt: true,
          profile: { select: { name: true, bio: true, avatarUrl: true, skills: true, available: true, ratingAvg: true } },
          portfolios: { select: { challenges: { select: { status: true } } } },
          contractsAsDev: { select: { status: true } },
        },
      }),
      this.prisma.negotiationSession.findMany({
        where: { projectId, developerId: { in: ids } },
        select: { developerId: true, status: true },
      }),
    ]);
    const byId = new Map(users.map((u) => [u.id, u]));
    const inviteBy = new Map(invites.map((i) => [i.developerId, i.status]));
    const opts = this.options;
    const source = (results[0]?.source as Source | undefined) ?? 'VECTOR';

    return {
      projectId,
      projectTitle,
      source,
      fallback: source === 'KEYWORD',
      generatedAt: results[0]?.createdAt ?? null,
      fairness: {
        shortlistSize: opts.size,
        maxEstablished: Math.floor(opts.size * opts.maxEstablishedShare),
        newcomerPlaces: results.filter((r) => r.isNewcomer).length,
        capRelaxed,
      },
      developers: results
        .filter((r) => byId.has(r.developerId))
        .map((r) => {
          const u = byId.get(r.developerId)!;
          const challenges = u.portfolios.flatMap((p) => p.challenges);
          const completed = u.contractsAsDev.filter((c) => c.status === 'COMPLETED').length;
          return {
            developerId: r.developerId,
            rank: r.rank,
            name: u.profile?.name ?? 'Developer',
            headline: firstSentence(u.profile?.bio),
            avatarUrl: u.profile?.avatarUrl ?? null,
            skills: u.profile?.skills ?? [],
            matchedSkills: r.matchedSkills,
            available: u.profile?.available ?? true,
            rating: { average: u.profile?.ratingAvg ?? 0, completedProjects: completed },
            challenges: {
              passed: challenges.filter((c) => c.status === ChallengeStatus.PASSED).length,
              attempted: challenges.length,
            },
            activeProjects: u.contractsAsDev.filter((c) => c.status === 'ACTIVE').length,
            matchPercent: source === 'VECTOR' ? Math.round(Math.max(0, Math.min(1, r.matchScore)) * 100) : null,
            skillCoverage: r.skillCoverage,
            reasons: r.reasons,
            isNewcomer: r.isNewcomer,
            invitation: inviteBy.get(r.developerId) ?? null,
            memberSince: u.createdAt,
          };
        }),
    };
  }

  /** FR-MAT-06: full public profile of a shortlisted developer (no contact details, NFR-PRIV-03). */
  async developerProfile(clientId: string, projectId: string, developerId: string) {
    await this.matchableProject(clientId, projectId);
    const listed = await this.prisma.matchResult.findUnique({
      where: { projectId_developerId: { projectId, developerId } },
      select: { id: true },
    });
    if (!listed) throw new ForbiddenException('This developer is not on your shortlist for this project.');

    const u = await this.prisma.user.findUnique({
      where: { id: developerId },
      select: {
        createdAt: true,
        isVerified: true,
        profile: { select: { name: true, bio: true, avatarUrl: true, skills: true, available: true, ratingAvg: true } },
        portfolios: {
          select: { title: true, description: true, url: true, challenges: { select: { challengeText: true, status: true } } },
          orderBy: { createdAt: 'desc' },
        },
        contractsAsDev: { select: { status: true } },
      },
    });
    if (!u) throw new NotFoundException('Developer not found.');
    return {
      developerId,
      name: u.profile?.name ?? 'Developer',
      bio: u.profile?.bio ?? null,
      avatarUrl: u.profile?.avatarUrl ?? null,
      skills: u.profile?.skills ?? [],
      available: u.profile?.available ?? true,
      verified: u.isVerified,
      memberSince: u.createdAt,
      rating: {
        average: u.profile?.ratingAvg ?? 0,
        completedProjects: u.contractsAsDev.filter((c) => c.status === 'COMPLETED').length,
      },
      activeProjects: u.contractsAsDev.filter((c) => c.status === 'ACTIVE').length,
      portfolio: u.portfolios.map((p) => ({ title: p.title, description: p.description, url: p.url })),
      challenges: u.portfolios.flatMap((p) => p.challenges.map((c) => ({ title: c.challengeText, status: c.status }))),
    };
  }

  /** SSD-03 sendNegotiationInvite: the client picks a shortlisted developer (FR-MAT-07). */
  async invite(clientId: string, projectId: string, developerId: string) {
    await this.matchableProject(clientId, projectId);
    const listed = await this.prisma.matchResult.findUnique({
      where: { projectId_developerId: { projectId, developerId } },
      select: { id: true },
    });
    if (!listed) throw new ForbiddenException('You can only invite developers from this project’s shortlist.');

    const existing = await this.prisma.negotiationSession.findUnique({
      where: { projectId_developerId: { projectId, developerId } },
      select: { id: true, status: true },
    });
    if (existing) {
      if (existing.status === NegotiationStatus.DECLINED) {
        throw new ConflictException('This developer declined the invitation for this project.');
      }
      return { invitationId: existing.id, status: existing.status };
    }

    const open = await this.prisma.negotiationSession.count({
      where: { projectId, status: { in: [NegotiationStatus.INVITED, NegotiationStatus.ACTIVE] } },
    });
    if (open >= MAX_OPEN_INVITES) {
      throw new BadRequestException(`You can have up to ${MAX_OPEN_INVITES} open invitations per project.`);
    }

    const session = await this.prisma.negotiationSession.create({
      data: { projectId, clientId, developerId, status: NegotiationStatus.INVITED },
      select: { id: true, status: true },
    });
    return { invitationId: session.id, status: session.status };
  }

  // ------------------------------------------------------------- developer side

  /** Invitations a developer received, with the brief and estimate (FR-CST: developers may view it once matched). */
  async invitations(developerId: string) {
    const sessions = await this.prisma.negotiationSession.findMany({
      where: { developerId, status: { in: [NegotiationStatus.INVITED, NegotiationStatus.ACTIVE, NegotiationStatus.DECLINED] } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        createdAt: true,
        project: {
          select: {
            id: true,
            title: true,
            description: true,
            deliverables: true,
            techRequirements: true,
            timeline: true,
            client: { select: { profile: { select: { name: true } } } },
            costEstimate: true,
          },
        },
      },
    });
    // v1 (USD) estimates are recomputed first, so the developer sees current PKR prices.
    const estimates = await Promise.all(
      sessions.map((s) => {
        const e = s.project.costEstimate;
        if (!e) return null;
        return e.currency === 'USD' ? this.pricing.viewForMatchedDeveloper(s.project.id) : this.pricing.toView(e);
      }),
    );
    return sessions.map((s, i) => ({
      invitationId: s.id,
      status: s.status,
      invitedAt: s.createdAt,
      project: {
        id: s.project.id,
        title: s.project.title,
        description: s.project.description,
        deliverables: s.project.deliverables,
        techRequirements: s.project.techRequirements,
        timeline: s.project.timeline,
        clientName: s.project.client.profile?.name ?? 'A client',
      },
      estimate: estimates[i],
    }));
  }

  /** Developer accepts (opens the private negotiation, UC-05) or declines. */
  async respond(developerId: string, invitationId: string, accept: boolean) {
    const s = await this.prisma.negotiationSession.findFirst({
      where: { id: invitationId, developerId },
      select: { id: true, status: true },
    });
    if (!s) throw new NotFoundException('Invitation not found.');
    if (s.status !== NegotiationStatus.INVITED) {
      throw new ConflictException('You have already responded to this invitation.');
    }
    const updated = await this.prisma.negotiationSession.update({
      where: { id: s.id },
      data: { status: accept ? NegotiationStatus.ACTIVE : NegotiationStatus.DECLINED },
      select: { id: true, status: true },
    });
    return { invitationId: updated.id, status: updated.status };
  }
}

function firstSentence(bio?: string | null): string | null {
  if (!bio) return null;
  const s = bio.trim().split(/(?<=[.!?])\s/)[0];
  return s.length > 140 ? `${s.slice(0, 137)}…` : s;
}
