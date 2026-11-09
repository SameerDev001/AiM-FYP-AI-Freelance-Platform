import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

/** NFR-SEC-07 / FR-ACC-10: auth endpoints require a session and are rate limited. */
describe('Auth endpoints (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects requests without a session token (401)', () => {
    return request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('returns 429 once the per-route limit is exceeded', async () => {
    // POST /auth/sync allows 10 requests per minute per client.
    for (let i = 0; i < 10; i++) {
      await request(app.getHttpServer()).post('/auth/sync').send({}).expect(401);
    }
    const res = await request(app.getHttpServer()).post('/auth/sync').send({}).expect(429);
    expect(res.body.message).toMatch(/too many requests/i);
  });
});
