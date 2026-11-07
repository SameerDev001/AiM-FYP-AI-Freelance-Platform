import { describe, it, expect } from 'vitest';
import { MAX_RETRY_WAIT_MS, retryWaitMs } from './gemini.service.js';

const res429 = (body: unknown) => new Response(JSON.stringify(body), { status: 429 });

describe('retryWaitMs (free-tier rate limits)', () => {
  it('waits as long as Gemini says, so a busy minute does not drop to the fallback form', async () => {
    const wait = await retryWaitMs(
      res429({ error: { details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12.4s' }] } }),
      0,
    );
    expect(wait).toBeGreaterThanOrEqual(12_400);
    expect(wait).toBeLessThan(13_000);
  });

  it('gives up at once when the wait is too long to be worth it (daily quota)', async () => {
    const wait = await retryWaitMs(res429({ error: { details: [{ retryDelay: '3600s' }] } }), 0);
    expect(wait).toBeNull();
    expect(MAX_RETRY_WAIT_MS).toBeLessThanOrEqual(20_000);
  });

  it('backs off a little more each attempt when there is no hint', async () => {
    expect(await retryWaitMs(res429({ error: { message: 'busy' } }), 0)).toBe(1500);
    expect(await retryWaitMs(new Response('not json', { status: 503 }), 1)).toBe(3000);
  });
});
