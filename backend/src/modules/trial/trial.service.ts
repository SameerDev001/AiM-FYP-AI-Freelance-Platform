import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  AI_PROVIDER,
  AiUnavailableError,
  type AiProvider,
  type ChatTurn,
} from '../../integrations/ai/ai-provider.interface.js';
import { PricingModelClient } from '../../integrations/pricing/pricing-model.client.js';
import { normaliseExtraction } from '../scoping/brief-extraction.js';
import {
  LOCK_THRESHOLD,
  PLACEHOLDER_TITLE,
  coverageGaps,
  heuristicCoverage,
  type BriefFields,
  type FieldCoverage,
  type Milestone,
} from '../scoping/brief-scoring.js';
import {
  BRIEF_EXTRACTION_SCHEMA,
  extractionInstructions,
  replyContext,
  replyInstructions,
  type BriefExtraction,
  type ReplyContext,
} from '../scoping/scoping.prompts.js';

/** The brief as a guest sees it. Same shape the signed-in workspace uses, minus anything stored. */
export interface TrialBrief extends BriefFields {
  milestones: Milestone[];
  completenessScore: number;
  fieldCoverage: FieldCoverage;
  missingInfo: string[];
  lockThreshold: number;
  canLock: false;
}

export interface TrialEstimate {
  currency: string;
  minBudget: number;
  maxBudget: number;
  pointBudget: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
}

export type TrialEvent =
  | { event: 'brief'; data: TrialBrief }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: { id: string; role: 'ASSISTANT'; content: string; createdAt: string; aiGenerated: true } }
  | { event: 'estimate'; data: TrialEstimate }
  | { event: 'fallback'; data: { reason: string; message: string } };

const EMPTY_BRIEF: BriefFields = {
  title: PLACEHOLDER_TITLE,
  description: '',
  deliverables: [],
  timeline: null,
  techRequirements: [],
  targetUsers: null,
};

const HOUR_MS = 3_600_000;
/** Guest estimates are rounded to this step: it is a rough figure, not a quote. */
const ROUGH_STEP_PKR = 10_000;

/**
 * Guest trial: the real scoping assistant for visitors who have not signed up.
 *
 * Nothing about a guest is stored: the browser sends the conversation so far,
 * the server answers, and that is all. The abuse limits are:
 *  - TRIAL_MAX_MESSAGES free messages per trial,
 *  - TRIAL_IP_HOURLY_LIMIT messages per visitor per hour,
 *  - TRIAL_DAILY_LIMIT messages per day across everyone (protects the AI quota).
 */
@Injectable()
export class TrialService {
  private readonly logger = new Logger(TrialService.name);
  readonly maxMessages: number;
  private readonly dailyLimit: number;
  private readonly ipHourlyLimit: number;
  private readonly pkrPerUsd: number;

  private day = '';
  private usedToday = 0;
  private readonly perIp = new Map<string, { count: number; resetAt: number }>();

  constructor(
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
    private readonly pricing: PricingModelClient,
    config: ConfigService,
  ) {
    this.maxMessages = config.get<number>('TRIAL_MAX_MESSAGES') ?? 5;
    this.dailyLimit = config.get<number>('TRIAL_DAILY_LIMIT') ?? 300;
    this.ipHourlyLimit = config.get<number>('TRIAL_IP_HOURLY_LIMIT') ?? 20;
    this.pkrPerUsd = Number(config.get('PKR_PER_USD')) || 280;
  }

  get aiAvailable(): boolean {
    return this.ai.isConfigured;
  }

  /** True if this visitor may send another message now. Counts the message when it returns true. */
  private allow(ip: string): 'ok' | 'visitor' | 'daily' {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.usedToday = 0;
    }
    if (this.usedToday >= this.dailyLimit) return 'daily';

    for (const [key, v] of this.perIp) if (v.resetAt <= now) this.perIp.delete(key);
    const entry = this.perIp.get(ip) ?? { count: 0, resetAt: now + HOUR_MS };
    if (entry.count >= this.ipHourlyLimit) return 'visitor';
    entry.count++;
    this.perIp.set(ip, entry);
    this.usedToday++;
    return 'ok';
  }

  /** One trial turn: update the brief from the whole conversation, then stream the assistant's reply. */
  async run(turns: ChatTurn[], ip: string, emit: (e: TrialEvent) => void, signal?: AbortSignal): Promise<void> {
    const userTurns = turns.filter((t) => t.role === 'user').length;
    if (turns.length === 0 || turns[turns.length - 1].role !== 'user' || userTurns === 0) {
      emit({ event: 'fallback', data: { reason: 'invalid', message: 'Send a message to start your brief.' } });
      return;
    }
    if (userTurns > this.maxMessages) {
      emit({
        event: 'fallback',
        data: { reason: 'limit', message: 'You have used all your free messages. Create a free account to keep going.' },
      });
      return;
    }
    if (!this.ai.isConfigured) {
      emit({ event: 'fallback', data: { reason: 'not-configured', message: 'The AI assistant is not available right now.' } });
      return;
    }
    const gate = this.allow(ip);
    if (gate !== 'ok') {
      emit({
        event: 'fallback',
        data: {
          reason: gate === 'daily' ? 'busy' : 'rate',
          message:
            gate === 'daily'
              ? 'The free trial has reached its limit for today. Please try again tomorrow, or create a free account.'
              : 'You have reached the hourly limit for the free trial. Please try again later, or create a free account.',
        },
      });
      return;
    }

    // 1. Update the brief from the conversation.
    let brief: BriefFields = EMPTY_BRIEF;
    let view: TrialBrief | null = null;
    let context: ReplyContext | undefined;
    try {
      const extraction = await this.ai.generateJson<BriefExtraction>({
        instructions: extractionInstructions(EMPTY_BRIEF, []),
        input: turns,
        schemaName: 'project_brief',
        schema: BRIEF_EXTRACTION_SCHEMA,
        signal,
      });
      context = replyContext(extraction);
      const next = normaliseExtraction(EMPTY_BRIEF, extraction);
      if (next) {
        brief = next.brief;
        view = {
          ...next.brief,
          milestones: next.milestones,
          completenessScore: next.score,
          fieldCoverage: next.coverage,
          missingInfo: next.missingInfo,
          lockThreshold: LOCK_THRESHOLD,
          canLock: false,
        };
      }
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof AiUnavailableError) {
        emit({ event: 'fallback', data: { reason: err.reason, message: 'The AI assistant is temporarily unavailable. Please try again in a moment.' } });
        return;
      }
      throw err;
    }
    // The model was unsure about this message: show an empty brief, the reply asks again.
    view ??= {
      ...EMPTY_BRIEF,
      milestones: [],
      completenessScore: 0,
      fieldCoverage: heuristicCoverage(EMPTY_BRIEF),
      missingInfo: [],
      lockThreshold: LOCK_THRESHOLD,
      canLock: false,
    };
    emit({ event: 'brief', data: view });

    // Rough cost from AiM's own pricing model, started now and shown when it is ready.
    const estimate = this.estimate(view);

    // 2. Stream the assistant's next message.
    let reply = '';
    try {
      for await (const text of this.ai.streamText({
        instructions: replyInstructions({
          brief,
          score: view.completenessScore,
          gaps: coverageGaps(view.fieldCoverage),
          missingInfo: view.missingInfo,
          context,
          trial: { remaining: this.maxMessages - userTurns },
        }),
        input: turns,
        signal,
      })) {
        reply += text;
        emit({ event: 'delta', data: { text } });
      }
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      if (!reply) {
        emit({ event: 'fallback', data: { reason: err.reason, message: 'The AI assistant is temporarily unavailable. Please try again in a moment.' } });
        return;
      }
    }
    if (signal?.aborted) return;
    if (reply.trim()) {
      emit({
        event: 'done',
        data: { id: randomUUID(), role: 'ASSISTANT', content: reply.trim(), createdAt: new Date().toISOString(), aiGenerated: true },
      });
    }

    const est = await estimate;
    if (est && !signal?.aborted) emit({ event: 'estimate', data: est });
  }

  /** Needs a title and at least two deliverables to say anything useful; never throws. */
  private async estimate(view: TrialBrief): Promise<TrialEstimate | null> {
    if (view.title === PLACEHOLDER_TITLE || view.deliverables.length < 2) return null;
    try {
      const e = await this.pricing.predict({
        title: view.title,
        description: view.description,
        deliverables: view.deliverables,
        techRequirements: view.techRequirements,
        milestones: view.milestones,
        targetUsers: view.targetUsers,
      });
      // The model works in USD; guests see PKR, rounded because this is only a rough figure.
      const rate = e.currency === 'USD' ? this.pkrPerUsd : 1;
      const pkr = (n: number) => Math.round((n * rate) / ROUGH_STEP_PKR) * ROUGH_STEP_PKR;
      return {
        currency: e.currency === 'USD' ? 'PKR' : e.currency,
        minBudget: pkr(e.minBudget),
        maxBudget: pkr(e.maxBudget),
        pointBudget: pkr(e.pointBudget),
        estimatedDaysMin: e.estimatedDaysMin,
        estimatedDaysMax: e.estimatedDaysMax,
      };
    } catch (err: any) {
      this.logger.warn(`Trial estimate unavailable: ${err?.message}`);
      return null;
    }
  }
}
