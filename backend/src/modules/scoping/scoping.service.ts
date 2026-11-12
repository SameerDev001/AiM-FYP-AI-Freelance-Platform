import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProjectStatus, ScopingMode, ScopingRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import {
  AI_PROVIDER,
  AiUnavailableError,
  type AiProvider,
  type ChatTurn,
} from '../../integrations/ai/ai-provider.interface.js';
import {
  BRIEF_FIELDS,
  LOCK_THRESHOLD,
  PLACEHOLDER_TITLE,
  briefHash,
  cleanList,
  cleanMilestones,
  completenessScore,
  coverageGaps,
  embeddingText,
  heuristicCoverage,
  normalizeCoverage,
  type BriefFields,
  type FieldCoverage,
  type Milestone,
} from './brief-scoring.js';
import {
  BRIEF_EXTRACTION_SCHEMA,
  OPENING_MESSAGE,
  extractionInstructions,
  replyContext,
  replyInstructions,
  type BriefExtraction,
  type ReplyContext,
} from './scoping.prompts.js';
import { UpdateBriefDto } from './dto/update-brief.dto.js';
import { normaliseExtraction } from './brief-extraction.js';

/** How much conversation history is sent to the model. */
const HISTORY_LIMIT = 40;

export type ScopingEvent =
  | { event: 'message'; data: MessageView }
  | { event: 'brief'; data: ProjectView }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: MessageView }
  | { event: 'fallback'; data: { reason: string; message: string } };

export interface MessageView {
  id: string;
  role: ScopingRole;
  content: string;
  createdAt: Date;
  /** NFR-AI-05: assistant output is labelled as AI-generated. */
  aiGenerated: boolean;
}

type ProjectRow = Prisma.ProjectBriefGetPayload<object>;

const projectSelect = {
  id: true,
  clientId: true,
  title: true,
  description: true,
  deliverables: true,
  timeline: true,
  techRequirements: true,
  targetUsers: true,
  milestones: true,
  fieldCoverage: true,
  missingInfo: true,
  completenessScore: true,
  scopingMode: true,
  status: true,
  isFrozen: true,
  briefHash: true,
  lockedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProjectBriefSelect;

type ProjectRecord = Prisma.ProjectBriefGetPayload<{ select: typeof projectSelect }>;

export type ProjectView = ReturnType<ScopingService['toView']>;

@Injectable()
export class ScopingService {
  private readonly logger = new Logger(ScopingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
  ) {}

  get aiAvailable(): boolean {
    return this.ai.isConfigured;
  }

  // ---------------------------------------------------------------- views

  toView(p: ProjectRecord) {
    const milestones = cleanMilestones(p.milestones);
    return {
      id: p.id,
      title: p.title,
      description: p.description,
      deliverables: p.deliverables,
      timeline: p.timeline,
      techRequirements: p.techRequirements,
      targetUsers: p.targetUsers,
      milestones,
      completenessScore: p.completenessScore,
      fieldCoverage: (p.fieldCoverage ?? null) as FieldCoverage | null,
      missingInfo: p.missingInfo,
      scopingMode: p.scopingMode,
      status: p.status,
      isFrozen: p.isFrozen,
      briefHash: p.briefHash,
      lockedAt: p.lockedAt,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      lockThreshold: LOCK_THRESHOLD,
      canLock: !p.isFrozen && p.completenessScore >= LOCK_THRESHOLD && p.title !== PLACEHOLDER_TITLE,
    };
  }

  private messageView(m: { id: string; role: ScopingRole; content: string; createdAt: Date }): MessageView {
    return { ...m, aiGenerated: m.role === ScopingRole.ASSISTANT };
  }

  private fields(p: ProjectRecord | ProjectRow): BriefFields {
    return {
      title: p.title,
      description: p.description,
      deliverables: p.deliverables,
      timeline: p.timeline,
      techRequirements: p.techRequirements,
      targetUsers: p.targetUsers,
    };
  }

  /** Load a project the client owns, or 404 (never reveal other clients' projects). */
  private async owned(clientId: string, id: string): Promise<ProjectRecord> {
    const project = await this.prisma.projectBrief.findFirst({ where: { id, clientId }, select: projectSelect });
    if (!project) throw new NotFoundException('Project not found.');
    return project;
  }

  private assertEditable(p: ProjectRecord) {
    if (p.isFrozen) {
      throw new ConflictException('This brief is locked and can no longer be changed.');
    }
  }

  // ---------------------------------------------------------------- CRUD

  /** FR-SCP-01: start a new draft with the assistant's opening question. */
  async create(clientId: string) {
    const project = await this.prisma.projectBrief.create({
      data: {
        clientId,
        title: PLACEHOLDER_TITLE,
        description: '',
        scopingMode: this.ai.isConfigured ? ScopingMode.AI : ScopingMode.MANUAL,
        scopingMessages: { create: { role: ScopingRole.ASSISTANT, content: OPENING_MESSAGE } },
      },
      select: projectSelect,
    });
    return this.toView(project);
  }

  /**
   * Guest trial -> real project. The visitor's conversation is stored as this
   * project's chat and the brief is rebuilt from it by the same extraction and
   * scoring as any other turn, so the score is never taken from the browser.
   */
  async importConversation(clientId: string, turns: ChatTurn[]) {
    const clean = turns
      .map((t) => ({ role: t.role, content: t.content.trim().slice(0, 2000) }))
      .filter((t) => t.content)
      .slice(0, 16);
    if (!clean.some((t) => t.role === 'user')) {
      throw new BadRequestException('There is no conversation to import.');
    }
    // Explicit, increasing timestamps keep the saved conversation in order.
    const base = Date.now() - clean.length * 1000;
    const created = await this.prisma.projectBrief.create({
      data: {
        clientId,
        title: PLACEHOLDER_TITLE,
        description: '',
        scopingMode: this.ai.isConfigured ? ScopingMode.AI : ScopingMode.MANUAL,
        scopingMessages: {
          create: clean.map((t, i) => ({
            role: t.role === 'user' ? ScopingRole.USER : ScopingRole.ASSISTANT,
            content: t.content,
            createdAt: new Date(base + i * 1000),
          })),
        },
      },
      select: projectSelect,
    });

    let current = created;
    if (this.ai.isConfigured) {
      try {
        const extraction = await this.ai.generateJson<BriefExtraction>({
          instructions: extractionInstructions(this.fields(created), []),
          input: clean,
          schemaName: 'project_brief',
          schema: BRIEF_EXTRACTION_SCHEMA,
        });
        current = await this.applyExtraction(created, extraction);
      } catch (err) {
        // The project and its conversation are saved; the client can keep chatting to rebuild the brief.
        this.logger.warn(`Trial import for ${created.id} kept the chat but not the brief: ${(err as Error)?.message}`);
      }
    }
    return this.toView(current);
  }

  /** FR-SCP-09: drafts and locked briefs for the dashboard. */
  async list(clientId: string) {
    const rows = await this.prisma.projectBrief.findMany({
      where: { clientId },
      orderBy: { updatedAt: 'desc' },
      select: projectSelect,
    });
    return rows.map((r) => this.toView(r));
  }

  async get(clientId: string, id: string) {
    const project = await this.owned(clientId, id);
    const messages = await this.prisma.scopingMessage.findMany({
      where: { projectId: id },
      orderBy: { createdAt: 'asc' },
    });
    return {
      project: this.toView(project),
      messages: messages.map((m) => this.messageView(m)),
      aiAvailable: this.ai.isConfigured,
    };
  }

  async remove(clientId: string, id: string) {
    const project = await this.owned(clientId, id);
    if (project.isFrozen) throw new ConflictException('Locked briefs cannot be deleted.');
    await this.prisma.projectBrief.delete({ where: { id } });
  }

  // ---------------------------------------------------------------- conversation

  /** Validate before the HTTP stream opens, so errors are normal JSON responses. */
  async assertCanMessage(clientId: string, id: string) {
    this.assertEditable(await this.owned(clientId, id));
  }

  /**
   * One scoping turn: store the client's message, update the brief from the
   * whole conversation, then stream the assistant's follow-up.
   */
  async sendMessage(
    clientId: string,
    id: string,
    content: string,
    emit: (e: ScopingEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const project = await this.owned(clientId, id);
    this.assertEditable(project);

    const userMsg = await this.prisma.scopingMessage.create({
      data: { projectId: id, role: ScopingRole.USER, content },
    });
    emit({ event: 'message', data: this.messageView(userMsg) });

    if (!this.ai.isConfigured) {
      emit({ event: 'fallback', data: fallbackPayload('not-configured') });
      return;
    }

    const history = await this.history(id);

    // 1. Update the structured brief from the conversation, and note what the
    //    reply must address (questions asked, choices left to us, concerns).
    let current = project;
    let context: ReplyContext | undefined;
    try {
      const extraction = await this.ai.generateJson<BriefExtraction>({
        instructions: extractionInstructions(this.fields(project), cleanMilestones(project.milestones)),
        input: history,
        schemaName: 'project_brief',
        schema: BRIEF_EXTRACTION_SCHEMA,
        signal,
      });
      context = replyContext(extraction);
      current = await this.applyExtraction(project, extraction);
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof AiUnavailableError) {
        emit({ event: 'fallback', data: fallbackPayload(err.reason) });
        return;
      }
      throw err;
    }
    const view = this.toView(current);
    emit({ event: 'brief', data: view });

    // 2. Stream the assistant's next question.
    let reply = '';
    try {
      for await (const text of this.ai.streamText({
        instructions: replyInstructions({
          brief: this.fields(current),
          score: view.completenessScore,
          gaps: coverageGaps(view.fieldCoverage ?? heuristicCoverage(this.fields(current))),
          missingInfo: view.missingInfo,
          context,
        }),
        input: history,
        signal,
      })) {
        reply += text;
        emit({ event: 'delta', data: { text } });
      }
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      if (!reply) {
        emit({ event: 'fallback', data: fallbackPayload(err.reason) });
        return;
      }
      // Keep the partial reply rather than losing it.
    }
    if (signal?.aborted || !reply.trim()) return;

    const assistantMsg = await this.prisma.scopingMessage.create({
      data: { projectId: id, role: ScopingRole.ASSISTANT, content: reply.trim() },
    });
    emit({ event: 'done', data: this.messageView(assistantMsg) });
  }

  private async history(projectId: string): Promise<ChatTurn[]> {
    const recent = await this.prisma.scopingMessage.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
    });
    return recent.reverse().map((m) => ({
      role: m.role === ScopingRole.USER ? 'user' : 'assistant',
      content: m.content,
    }));
  }

  private async applyExtraction(project: ProjectRecord, x: BriefExtraction): Promise<ProjectRecord> {
    // Unclear or off-topic message: keep the brief, let the reply ask again.
    const next = normaliseExtraction(this.fields(project), x);
    if (!next) return project;
    return this.prisma.projectBrief.update({
      where: { id: project.id },
      data: {
        ...next.brief,
        milestones: next.milestones as unknown as Prisma.InputJsonValue,
        fieldCoverage: next.coverage as unknown as Prisma.InputJsonValue,
        completenessScore: next.score,
        missingInfo: next.missingInfo,
      },
      select: projectSelect,
    });
  }

  // ---------------------------------------------------------------- manual edits

  /**
   * UC-E02 alt flow 3a (client edits drafted fields) and the FR-SCP-08
   * fallback form. Unchanged fields keep their AI coverage; edited fields
   * are re-scored with the deterministic heuristics.
   */
  async updateBrief(clientId: string, id: string, dto: UpdateBriefDto) {
    const project = await this.owned(clientId, id);
    this.assertEditable(project);

    const before = this.fields(project);
    const after: BriefFields = {
      title: dto.title?.trim() || before.title,
      description: dto.description?.trim() ?? before.description,
      deliverables: dto.deliverables ? cleanList(dto.deliverables) : before.deliverables,
      timeline: dto.timeline === undefined ? before.timeline : dto.timeline?.trim() || null,
      techRequirements: dto.techRequirements ? cleanList(dto.techRequirements) : before.techRequirements,
      targetUsers: dto.targetUsers === undefined ? before.targetUsers : dto.targetUsers?.trim() || null,
    };

    const previous = (project.fieldCoverage ?? {}) as Partial<FieldCoverage>;
    const heuristic = heuristicCoverage(after);
    const merged = {} as FieldCoverage;
    for (const field of BRIEF_FIELDS) {
      const unchanged = JSON.stringify(before[field]) === JSON.stringify(after[field]);
      merged[field] = unchanged && previous[field] !== undefined ? previous[field] : heuristic[field];
    }
    const coverage = normalizeCoverage(after, merged);

    const updated = await this.prisma.projectBrief.update({
      where: { id },
      data: {
        ...after,
        ...(dto.milestones ? { milestones: cleanMilestones(dto.milestones) as unknown as Prisma.InputJsonValue } : {}),
        fieldCoverage: coverage as unknown as Prisma.InputJsonValue,
        completenessScore: completenessScore(coverage),
        missingInfo: coverageGaps(coverage),
        ...(dto.source === 'FALLBACK_FORM' ? { scopingMode: ScopingMode.MANUAL } : {}),
      },
      select: projectSelect,
    });
    return this.toView(updated);
  }

  // ---------------------------------------------------------------- lock

  /**
   * FR-SCP-06/07: after the client reviews the brief and explicitly confirms,
   * lock it as the immutable basis for estimation and the contract.
   */
  async lock(clientId: string, id: string) {
    const project = await this.owned(clientId, id);
    this.assertEditable(project);
    const view = this.toView(project);
    if (!view.canLock) {
      const gaps = coverageGaps(view.fieldCoverage ?? heuristicCoverage(this.fields(project)));
      throw new BadRequestException(
        `The brief needs a completeness score of at least ${LOCK_THRESHOLD}% before it can be locked ` +
          `(currently ${view.completenessScore}%).` +
          (gaps.length ? ` Still needed: ${gaps.join(', ')}.` : ''),
      );
    }

    const fields = this.fields(project);
    const milestones = view.milestones.length ? view.milestones : deriveMilestones(fields);
    const hash = briefHash(fields, milestones);

    // Conditional update so two concurrent lock requests can't both succeed.
    const { count } = await this.prisma.projectBrief.updateMany({
      where: { id, clientId, isFrozen: false },
      data: {
        isFrozen: true,
        status: ProjectStatus.SCOPED,
        lockedAt: new Date(),
        briefHash: hash,
        milestones: milestones as unknown as Prisma.InputJsonValue,
      },
    });
    if (count === 0) throw new ConflictException('This brief was already locked.');

    const embedded = await this.storeEmbedding(id, embeddingText(fields, milestones));
    const locked = await this.owned(clientId, id);
    return { project: this.toView(locked), embedded };
  }

  /** UC-E02 step 5: 1536-d embedding for UC-04 matching. Best effort. */
  private async storeEmbedding(id: string, text: string): Promise<boolean> {
    if (!this.ai.isConfigured) return false;
    try {
      const vector = await this.ai.embed(text);
      if (vector.length !== 1536) {
        this.logger.warn(`Embedding has ${vector.length} dimensions, expected 1536; not stored.`);
        return false;
      }
      await this.prisma.$executeRaw`UPDATE "ProjectBrief" SET "embedding" = ${`[${vector.join(',')}]`}::vector WHERE "id" = ${id}`;
      return true;
    } catch (err: any) {
      this.logger.warn(`Brief ${id} locked without embedding: ${err?.message}`);
      return false;
    }
  }
}

function fallbackPayload(reason: string) {
  return {
    reason,
    message:
      reason === 'not-configured'
        ? 'The AI assistant is not available right now. You can fill in your brief with the form instead.'
        : 'The AI assistant is temporarily unavailable. Your message was saved. You can try again or use the form.',
  };
}

/** When no AI milestones exist (manual mode), one milestone per deliverable. */
export function deriveMilestones(brief: BriefFields): Milestone[] {
  return brief.deliverables.slice(0, 12).map((d) => ({
    title: d,
    acceptanceCriteria: [`"${d}" is delivered and works as described in the locked brief.`],
  }));
}
