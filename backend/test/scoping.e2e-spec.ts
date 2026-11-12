import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/database/prisma.service.js';
import { ClerkAuthGuard } from './../src/modules/auth/guards/clerk-auth.guard.js';
import { AI_PROVIDER } from './../src/integrations/ai/ai-provider.interface.js';

/**
 * UC-02 scoping endpoints end-to-end: real HTTP, real DTO validation, the real
 * RolesGuard, and the server-sent-event stream. Prisma and the AI provider are
 * replaced with in-memory fakes so the test is hermetic (no DB, no API calls).
 */

// --- in-memory Prisma fake (only the calls ScopingService makes) ---
function makeFakePrisma() {
  const briefs = new Map<string, any>();
  const messages: any[] = [];
  const now = () => new Date();
  const assign = (row: any, data: any) => {
    for (const [k, v] of Object.entries(data)) if (v !== undefined && k !== 'scopingMessages') row[k] = v;
    row.updatedAt = now();
  };
  return {
    _briefs: briefs,
    projectBrief: {
      create: async ({ data }: any) => {
        const id = randomUUID();
        const row = {
          id,
          clientId: data.clientId,
          title: data.title,
          description: data.description ?? '',
          deliverables: [],
          timeline: null,
          techRequirements: [],
          targetUsers: null,
          milestones: null,
          fieldCoverage: null,
          missingInfo: [],
          completenessScore: 0,
          scopingMode: data.scopingMode ?? 'AI',
          status: 'DRAFT',
          isFrozen: false,
          briefHash: null,
          lockedAt: null,
          createdAt: now(),
          updatedAt: now(),
        };
        briefs.set(id, row);
        if (data.scopingMessages?.create) {
          const m = data.scopingMessages.create;
          messages.push({ id: randomUUID(), projectId: id, role: m.role, content: m.content, createdAt: now() });
        }
        return { ...row };
      },
      findFirst: async ({ where }: any) => {
        const r = briefs.get(where.id);
        return r && r.clientId === where.clientId ? { ...r } : null;
      },
      findMany: async ({ where }: any) => [...briefs.values()].filter((r) => r.clientId === where.clientId),
      update: async ({ where, data }: any) => {
        const r = briefs.get(where.id);
        assign(r, data);
        return { ...r };
      },
      updateMany: async ({ where, data }: any) => {
        const r = briefs.get(where.id);
        if (!r || r.clientId !== where.clientId || (where.isFrozen !== undefined && r.isFrozen !== where.isFrozen)) {
          return { count: 0 };
        }
        assign(r, data);
        return { count: 1 };
      },
      delete: async ({ where }: any) => {
        briefs.delete(where.id);
        return {};
      },
    },
    scopingMessage: {
      create: async ({ data }: any) => {
        const m = { id: randomUUID(), projectId: data.projectId, role: data.role, content: data.content, createdAt: now() };
        messages.push(m);
        return m;
      },
      findMany: async ({ where }: any) => messages.filter((m) => m.projectId === where.projectId),
    },
    $executeRaw: async () => 1,
  };
}

const COMPLETE_EXTRACTION = {
  title: 'Clinic booking app',
  description: 'Patients book appointments online; doctors manage their calendar.',
  deliverables: ['Booking screen', 'Doctor calendar', 'SMS reminders'],
  timeline: '6 weeks',
  techRequirements: ['Web app', 'Works on Android phones'],
  targetUsers: 'Clinics',
  milestones: [{ title: 'Booking flow', acceptanceCriteria: ['Patient can book a slot'] }],
  coverage: { title: 1, description: 1, deliverables: 1, timeline: 1, techRequirements: 1 },
  missingInfo: [],
  confidence: 0.9,
};

const fakeAi = {
  isConfigured: true,
  label: 'fake',
  generateJson: async () => COMPLETE_EXTRACTION,
  // eslint-disable-next-line require-yield
  streamText: async function* () {
    yield 'Thanks! ';
    yield 'Anything else?';
  },
  embed: async () => Array.from({ length: 1536 }, () => 0.01),
};

/** Parse SSE text into [{event, data}]. */
function parseSse(text: string) {
  return text
    .split('\n\n')
    .filter((b) => b.includes('data:'))
    .map((block) => {
      let event = 'message';
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).trim());
      }
      return { event, data: JSON.parse(data.join('\n')) };
    });
}

describe('Scoping (UC-02) e2e', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(makeFakePrisma())
      .overrideProvider(AI_PROVIDER)
      .useValue(fakeAi)
      // Inject a user based on the x-test-role header; keeps the REAL RolesGuard.
      .overrideGuard(ClerkAuthGuard)
      .useValue({
        canActivate: (ctx: any) => {
          const req = ctx.switchToHttp().getRequest();
          const role = req.headers['x-test-role'];
          if (role === 'CLIENT') req.user = { id: 'client-1', role: 'CLIENT', isVerified: true, clerkId: 'c1' };
          else if (role === 'DEVELOPER') req.user = { id: 'dev-1', role: 'DEVELOPER', isVerified: true, clerkId: 'd1' };
          else req.user = { clerkId: 'x', isSynced: false };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const asClient = (req: request.Test) => req.set('x-test-role', 'CLIENT');

  it('blocks a DEVELOPER from the client-only scoping routes (RolesGuard)', () => {
    return request(app.getHttpServer()).get('/scoping/projects').set('x-test-role', 'DEVELOPER').expect(403);
  });

  it('runs the full scope-to-lock flow for a CLIENT', async () => {
    // FR-SCP-01: create a draft with the opening assistant message
    const created = await asClient(request(app.getHttpServer()).post('/scoping/projects')).expect(201);
    const id = created.body.id;
    expect(created.body.title).toBe('Untitled project');
    expect(created.body.canLock).toBe(false);

    const got = await asClient(request(app.getHttpServer()).get(`/scoping/projects/${id}`)).expect(200);
    expect(got.body.messages).toHaveLength(1);
    expect(got.body.messages[0].role).toBe('ASSISTANT');
    expect(got.body.messages[0].aiGenerated).toBe(true);

    // Lock before any content -> rejected (FR-SCP-04)
    await asClient(request(app.getHttpServer()).post(`/scoping/projects/${id}/lock`)).expect(400);

    // Send a message -> SSE stream updates the brief to 100% and streams a reply
    const streamed = await asClient(request(app.getHttpServer()).post(`/scoping/projects/${id}/messages`))
      .send({ content: 'I need a clinic booking app for patients and doctors.' })
      .expect(200)
      .expect('Content-Type', /text\/event-stream/);
    const events = parseSse(streamed.text);
    const kinds = events.map((e) => e.event);
    expect(kinds).toEqual(['message', 'brief', 'delta', 'delta', 'done']);
    const brief = events.find((e) => e.event === 'brief')!.data;
    expect(brief.completenessScore).toBe(100);
    expect(brief.canLock).toBe(true);
    expect(events.find((e) => e.event === 'done')!.data.content).toBe('Thanks! Anything else?');

    // FR-SCP-06/07: lock the completed brief
    const locked = await asClient(request(app.getHttpServer()).post(`/scoping/projects/${id}/lock`)).expect(200);
    expect(locked.body.project.isFrozen).toBe(true);
    expect(locked.body.project.status).toBe('SCOPED');
    expect(locked.body.project.briefHash).toMatch(/^[a-f0-9]{64}$/);
    expect(locked.body.embedded).toBe(true);

    // A locked brief rejects further messages (FR-SCP-07)
    await asClient(request(app.getHttpServer()).post(`/scoping/projects/${id}/messages`))
      .send({ content: 'change it' })
      .expect(409);
  });

  it('rejects an empty message (DTO validation, NFR-USE-03)', async () => {
    const created = await asClient(request(app.getHttpServer()).post('/scoping/projects')).expect(201);
    await asClient(request(app.getHttpServer()).post(`/scoping/projects/${created.body.id}/messages`))
      .send({ content: '   ' })
      .expect(400);
  });

  it('requires authentication context (no role -> rejected)', () => {
    // No x-test-role header: user has no role, RolesGuard rejects.
    return request(app.getHttpServer()).get('/scoping/projects').expect(403);
  });
});
