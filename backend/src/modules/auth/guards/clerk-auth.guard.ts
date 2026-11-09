import {
  CanActivate,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { verifyToken } from '@clerk/backend';
import { PrismaService } from '../../../database/prisma.service.js';
import { ClerkClockService } from '../clerk-clock.service.js';

/**
 * Dev-only impersonation via the `x-clerk-id` header. Requires BOTH
 * NODE_ENV=development AND ALLOW_DEV_AUTH_HEADER=true, so a deployment that
 * forgets to set NODE_ENV stays locked down.
 */
function devHeaderAllowed(): boolean {
  return (
    process.env.NODE_ENV === 'development' &&
    process.env.ALLOW_DEV_AUTH_HEADER === 'true'
  );
}

/** Clerk verification failures caused by a wrong system clock, not a bad token. */
const CLOCK_REASONS = new Set([
  'token-not-active-yet',
  'token-iat-in-the-future',
  'token-expired',
  'session-token-iat-in-the-future',
  'session-token-expired',
]);

/** Normal tolerance for token time claims, matching Clerk's default. */
const SKEW_MS = 5_000;

/**
 * Check exp/nbf/iat against Clerk's time instead of this machine's clock, so a
 * wrong system clock can't make valid tokens fail (or expired ones pass).
 */
function assertTimeClaims(payload: { exp?: number; nbf?: number; iat?: number }, nowMs: number) {
  if (payload.exp !== undefined && payload.exp * 1000 + SKEW_MS < nowMs) {
    throw Object.assign(new Error('Token has expired'), { reason: 'token-expired' });
  }
  if (payload.nbf !== undefined && payload.nbf * 1000 - SKEW_MS > nowMs) {
    throw Object.assign(new Error('Token is not active yet'), { reason: 'token-not-active-yet' });
  }
  if (payload.iat !== undefined && payload.iat * 1000 - SKEW_MS > nowMs) {
    throw Object.assign(new Error('Token issued in the future'), { reason: 'token-iat-in-the-future' });
  }
}

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  private readonly logger = new Logger(ClerkAuthGuard.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClerkClockService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers['authorization'];

    const devClerkId = request.headers['x-clerk-id'] as string | undefined;
    if (devClerkId && devHeaderAllowed()) {
      const dbUser = await this.prisma.user.findFirst({
        where: { OR: [{ clerkId: devClerkId }, { id: devClerkId }] },
        include: { profile: true },
      });
      if (dbUser) {
        this.logger.warn(`Dev auth header used to act as user ${dbUser.id}`);
        request.user = dbUser;
        return true;
      }
    }

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authorization Bearer token required');
    }

    const secretKey = process.env.CLERK_SECRET_KEY;
    if (!secretKey) {
      // Never accept unverified tokens.
      this.logger.error('CLERK_SECRET_KEY is not set; rejecting authenticated request');
      throw new InternalServerErrorException('Authentication is not configured');
    }

    const token = authHeader.slice('Bearer '.length);
    let clerkId: string | undefined;
    try {
      // Learn how far this machine's clock is from Clerk's (cached, refreshed every 10 min).
      await this.clock.ensureSynced(secretKey);
      // Clerk's library verifies the signature and checks time claims against the
      // local clock, so widen its window by exactly the measured offset...
      const payload = await verifyToken(token, {
        secretKey,
        clockSkewInMs: Math.abs(this.clock.offsetMs) + SKEW_MS,
      });
      // ...then enforce the normal 5s window against Clerk's actual time.
      assertTimeClaims(payload, this.clock.now());
      clerkId = payload.sub;
    } catch (error: any) {
      const reason: string | undefined = error?.reason;
      this.logger.warn(`Clerk token verification failed (${reason ?? 'unknown'}): ${error?.message}`);
      if (reason && CLOCK_REASONS.has(reason)) {
        this.logger.warn(
          `Time check failed even after clock correction (offset ${this.clock.offsetMs}ms). ` +
            'Clerk time could not be read or the clock changed; it is re-measured automatically.',
        );
        throw new UnauthorizedException(
          'Your session could not be verified because the server clock is out of sync. ' +
            'Ask the administrator to sync the server time, then try again.',
        );
      }
      throw new UnauthorizedException('Your session is invalid or has expired. Please sign in again.');
    }

    if (!clerkId) {
      throw new UnauthorizedException('Invalid session token');
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { clerkId },
      include: { profile: true },
    });

    // Authenticated with Clerk but not yet synced: only clerkId is available.
    request.user = dbUser ?? { clerkId, isSynced: false };
    return true;
  }
}
