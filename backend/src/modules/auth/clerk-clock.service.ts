import { Injectable, Logger } from '@nestjs/common';

const CLERK_TIME_URL = 'https://api.clerk.com/v1/jwks';
const REFRESH_MS = 10 * 60_000;
const RETRY_MS = 60_000;
/** Offsets smaller than this are treated as zero (Date header has 1s resolution). */
const NOISE_MS = 2_000;

/**
 * Trusted clock for session-token checks.
 *
 * Clerk tokens live ~60s, so a machine whose clock is a few minutes off
 * rejects every token. Rather than trusting the local clock, this measures
 * the offset between the local clock and Clerk's servers (from the HTTP Date
 * header, NTP-style) and exposes a corrected `now()`. Re-measured every
 * 10 minutes; on failure it keeps the last known offset.
 */
@Injectable()
export class ClerkClockService {
  private readonly logger = new Logger(ClerkClockService.name);
  private offset = 0;
  private nextSyncAt = 0;
  private inflight: Promise<void> | null = null;

  /** Milliseconds to add to the local clock to get Clerk's time. */
  get offsetMs(): number {
    return this.offset;
  }

  /** Current time according to Clerk, in ms since epoch. */
  now(): number {
    return Date.now() + this.offset;
  }

  /** Measure the offset if it is stale. Never throws. */
  async ensureSynced(secretKey: string): Promise<void> {
    if (Date.now() < this.nextSyncAt) return;
    this.inflight ??= this.sync(secretKey).finally(() => {
      this.inflight = null;
    });
    await this.inflight;
  }

  private async sync(secretKey: string): Promise<void> {
    try {
      const sentAt = Date.now();
      const res = await fetch(CLERK_TIME_URL, { headers: { Authorization: `Bearer ${secretKey}` } });
      const receivedAt = Date.now();
      const header = res.headers.get('date');
      const serverMs = header ? Date.parse(header) : NaN;
      if (Number.isNaN(serverMs)) throw new Error('Clerk response had no Date header');

      // Date header is truncated to the second: assume mid-second, and the
      // server stamped it halfway through the round trip.
      const measured = serverMs + 500 - (sentAt + receivedAt) / 2;
      const previous = this.offset;
      this.offset = Math.abs(measured) < NOISE_MS ? 0 : Math.round(measured);
      this.nextSyncAt = receivedAt + REFRESH_MS;

      if (this.offset !== 0 && Math.abs(this.offset - previous) >= NOISE_MS) {
        const mins = (this.offset / 60_000).toFixed(1);
        this.logger.warn(
          `System clock differs from Clerk by ${mins} min. Using Clerk's time for session checks.`,
        );
      }
    } catch (err: any) {
      this.nextSyncAt = Date.now() + RETRY_MS;
      this.logger.warn(`Could not read time from Clerk (${err?.message}); keeping offset ${this.offset}ms.`);
    }
  }
}
