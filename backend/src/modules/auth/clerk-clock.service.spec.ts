import { describe, it, expect, vi, afterEach } from 'vitest';
import { ClerkClockService } from './clerk-clock.service.js';

function mockClerkDate(serverDate: Date | null) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('{}', { headers: serverDate ? { date: serverDate.toUTCString() } : {} }),
  );
}

describe('ClerkClockService (wrong system clock)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('measures how far behind the local clock is and corrects now()', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T05:22:53.000Z')); // laptop clock
    mockClerkDate(new Date('2026-11-17T05:34:44.000Z')); // Clerk's real time
    const clock = new ClerkClockService();

    await clock.ensureSynced('sk_test');

    expect(clock.offsetMs).toBeGreaterThan(11 * 60_000);
    expect(Math.abs(clock.now() - Date.parse('2026-11-17T05:34:44.500Z'))).toBeLessThan(1_000);
  });

  it('treats sub-2s differences as no offset', async () => {
    mockClerkDate(new Date());
    const clock = new ClerkClockService();
    await clock.ensureSynced('sk_test');
    expect(clock.offsetMs).toBe(0);
  });

  it('caches the measurement instead of calling Clerk on every request', async () => {
    const fetchSpy = mockClerkDate(new Date());
    const clock = new ClerkClockService();
    await Promise.all([clock.ensureSynced('sk'), clock.ensureSynced('sk'), clock.ensureSynced('sk')]);
    await clock.ensureSynced('sk');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps working (offset 0) if Clerk cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const clock = new ClerkClockService();
    await expect(clock.ensureSynced('sk')).resolves.toBeUndefined();
    expect(clock.offsetMs).toBe(0);
  });
});
