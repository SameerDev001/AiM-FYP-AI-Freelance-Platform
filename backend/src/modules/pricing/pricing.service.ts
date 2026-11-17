import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EstimateSource, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import {
  PricingModelClient,
  PricingUnavailableError,
  type BriefForEstimate,
  type ModelEstimate,
} from '../../integrations/pricing/pricing-model.client.js';
import { fallbackEstimate } from './fallback-estimator.js';

const estimateSelect = {
  id: true,
  projectId: true,
  minBudget: true,
  maxBudget: true,
  pointBudget: true,
  currency: true,
  estimatedDaysMin: true,
  estimatedDaysMax: true,
  regionalMultiplier: true,
  skillTier: true,
  detectedCapabilities: true,
  lineItems: true,
  source: true,
  modelTrainedAt: true,
  notes: true,
  acknowledgedAt: true,
  createdAt: true,
} satisfies Prisma.CostEstimateSelect;

type EstimateRow = Prisma.CostEstimateGetPayload<{ select: typeof estimateSelect }>;

const briefSelect = {
  id: true,
  title: true,
  description: true,
  deliverables: true,
  techRequirements: true,
  milestones: true,
  targetUsers: true,
  isFrozen: true,
} satisfies Prisma.ProjectBriefSelect;

type BriefRow = Prisma.ProjectBriefGetPayload<{ select: typeof briefSelect }>;

export type EstimateView = ReturnType<PricingService['toView']>;

/**
 * UC-03 Regional Cost & Duration Estimation. Generates a PKR estimate from
 * AiM's own pricing model, trained on Pakistani market prices, once a brief is
 * locked (FR-CST-01), stores it, and
 * records the client's acknowledgement (FR-CST-04). Falls back to a rule-based
 * estimate if the model service is unavailable (FR-CST-06).
 */
@Injectable()
export class PricingService {
  private readonly logger = new Logger(PricingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly model: PricingModelClient,
    private readonly config: ConfigService,
  ) {}

  /** Rupees per US dollar, only for showing old v1 (USD) estimates. The model prices in PKR. */
  private get pkrPerUsd(): number {
    return Number(this.config.get('PKR_PER_USD')) || 280;
  }

  toView(e: EstimateRow) {
    // The current model prices in PKR. Rows from the retired v1 model are USD
    // and are converted for display until they are recomputed.
    const rate = e.currency === 'USD' ? this.pkrPerUsd : 1;
    const pkr = (n: number) => Math.round(n * rate);
    const items = (e.lineItems ?? []) as Array<{ label: string; cost: number; days: number; share: number }>;
    return {
      projectId: e.projectId,
      minBudget: pkr(Number(e.minBudget)),
      maxBudget: pkr(Number(e.maxBudget)),
      pointBudget: e.pointBudget === null ? null : pkr(Number(e.pointBudget)),
      currency: e.currency === 'USD' ? 'PKR' : e.currency,
      exchangeRate: e.currency === 'USD' ? { from: 'USD', to: 'PKR', rate } : null,
      estimatedDaysMin: e.estimatedDaysMin,
      estimatedDaysMax: e.estimatedDaysMax,
      regionalMultiplier: Number(e.regionalMultiplier),
      skillTier: e.skillTier,
      detectedCapabilities: e.detectedCapabilities,
      lineItems: items.map((li) => ({ ...li, cost: pkr(li.cost) })),
      source: e.source,
      modelTrainedAt: e.modelTrainedAt,
      notes: e.notes,
      acknowledgedAt: e.acknowledgedAt,
      pakistanCalibrated: true,
      // FR-CST-05: informational only, never binding.
      binding: false,
      createdAt: e.createdAt,
    };
  }

  /** Load a locked brief the client owns, or throw. */
  private async ownedLockedBrief(clientId: string, projectId: string) {
    const project = await this.prisma.projectBrief.findFirst({
      where: { id: projectId, clientId },
      select: briefSelect,
    });
    if (!project) throw new NotFoundException('Project not found.');
    if (!project.isFrozen) {
      throw new BadRequestException('Lock the project brief before generating a cost estimate.');
    }
    return project;
  }

  /**
   * Estimates from the retired v1 model were priced in USD from global
   * freelance rates and came out several times too high for Pakistan (a simple
   * hotel system at ~PKR 9 lac). They are recomputed by the current model,
   * which prices in PKR from Pakistani market data.
   */
  private isLegacy(e: { currency: string }): boolean {
    return e.currency === 'USD';
  }

  private briefForEstimate(project: BriefRow): BriefForEstimate {
    return {
      title: project.title,
      description: project.description,
      deliverables: project.deliverables,
      techRequirements: project.techRequirements,
      milestones: (project.milestones as { title: string }[] | null) ?? [],
      targetUsers: project.targetUsers,
    };
  }

  /** Run the trained model, or the rule-based fallback if it is down (FR-CST-06). */
  private async compute(projectId: string, brief: BriefForEstimate) {
    let estimate: ModelEstimate;
    let source: EstimateSource;
    let notes: string | null = null;
    try {
      estimate = await this.model.predict(brief);
      source = EstimateSource.MODEL;
    } catch (err) {
      if (!(err instanceof PricingUnavailableError)) throw err;
      this.logger.warn(`Pricing model unavailable for ${projectId}; using fallback estimate.`);
      estimate = fallbackEstimate(brief);
      source = EstimateSource.FALLBACK;
      notes = 'Simplified estimate: the AI pricing model was temporarily unavailable.';
    }
    return {
      minBudget: estimate.minBudget,
      maxBudget: estimate.maxBudget,
      pointBudget: estimate.pointBudget,
      currency: estimate.currency,
      estimatedDaysMin: estimate.estimatedDaysMin,
      estimatedDaysMax: estimate.estimatedDaysMax,
      regionalMultiplier: estimate.regionalMultiplier,
      skillTier: estimate.skillTier,
      detectedCapabilities: estimate.detectedCapabilities,
      lineItems: estimate.lineItems as unknown as Prisma.InputJsonValue,
      source,
      modelTrainedAt: estimate.modelTrainedAt,
      notes,
    };
  }

  /**
   * FR-CST-01/02/03: generate (or return the existing) estimate for a locked
   * brief. Idempotent — one estimate per project.
   */
  async generate(clientId: string, projectId: string): Promise<EstimateView> {
    const project = await this.ownedLockedBrief(clientId, projectId);
    const existing = await this.prisma.costEstimate.findUnique({
      where: { projectId },
      select: estimateSelect,
    });
    if (existing && !this.isLegacy(existing)) return this.toView(existing);

    if (existing) return this.replaceLegacy(project);

    const data = await this.compute(projectId, this.briefForEstimate(project));
    const created = await this.prisma.costEstimate.upsert({
      where: { projectId },
      create: { projectId, ...data },
      update: {}, // race: another request created it first -> keep theirs
      select: estimateSelect,
    });
    return this.toView(created);
  }

  /**
   * Replace a v1 estimate with the current model's. The client acknowledged
   * different numbers, so they must acknowledge the corrected one again (FR-CST-04).
   */
  private async replaceLegacy(project: BriefRow): Promise<EstimateView> {
    const data = await this.compute(project.id, this.briefForEstimate(project));
    this.logger.log(`Recomputed legacy USD estimate for ${project.id}.`);
    const refreshed = await this.prisma.costEstimate.update({
      where: { projectId: project.id },
      data: { ...data, acknowledgedAt: null },
      select: estimateSelect,
    });
    return this.toView(refreshed);
  }

  /**
   * The estimate as a matched developer sees it. Access is checked by the
   * caller. A v1 estimate is recomputed first, so the developer and the client
   * see the same corrected numbers.
   */
  async viewForMatchedDeveloper(projectId: string): Promise<EstimateView | null> {
    const estimate = await this.prisma.costEstimate.findUnique({ where: { projectId }, select: estimateSelect });
    if (!estimate || !this.isLegacy(estimate)) return estimate ? this.toView(estimate) : null;
    const project = await this.prisma.projectBrief.findUnique({ where: { id: projectId }, select: briefSelect });
    if (!project?.isFrozen) return this.toView(estimate);
    return this.replaceLegacy(project);
  }

  async get(clientId: string, projectId: string): Promise<EstimateView | null> {
    await this.ownedLockedBrief(clientId, projectId);
    const estimate = await this.prisma.costEstimate.findUnique({ where: { projectId }, select: estimateSelect });
    if (estimate && this.isLegacy(estimate)) return this.generate(clientId, projectId);
    return estimate ? this.toView(estimate) : null;
  }

  /** FR-CST-04: record the client's explicit acknowledgement before matching. */
  async acknowledge(clientId: string, projectId: string): Promise<EstimateView> {
    await this.ownedLockedBrief(clientId, projectId);
    const estimate = await this.prisma.costEstimate.findUnique({ where: { projectId }, select: { acknowledgedAt: true } });
    if (!estimate) throw new BadRequestException('Generate the cost estimate before acknowledging it.');

    const updated = await this.prisma.costEstimate.update({
      where: { projectId },
      data: { acknowledgedAt: estimate.acknowledgedAt ?? new Date() },
      select: estimateSelect,
    });
    return this.toView(updated);
  }

  async modelHealthy(): Promise<boolean> {
    return this.model.isHealthy();
  }
}
