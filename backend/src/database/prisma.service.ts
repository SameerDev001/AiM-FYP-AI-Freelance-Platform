import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

/** Upper bound on open connections; kept modest because the Supabase pooler limits connections per project. */
const POOL_MAX = 8;
/** Connections opened at start-up so early requests skip the ~3 s handshake. */
const WARM_CONNECTIONS = 3;
/** Interval of the keep-warm ping. */
const KEEP_WARM_MS = 60_000;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private pool: pg.Pool;

  private keepWarm?: NodeJS.Timeout;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    const pool = new pg.Pool({
      connectionString,
      // SSL is required for Supabase (and harmless for local PG)
      ssl: connectionString?.includes('supabase') ? { rejectUnauthorized: false } : undefined,
      max: POOL_MAX,
      // Opening a new connection to the remote database costs ~3 s (TLS to eu-west-1);
      // a query on an open one ~0.2 s. Keep idle connections instead of the default
      // 10 s close, so requests after a pause don't pay the handshake again.
      idleTimeoutMillis: 0,
      connectionTimeoutMillis: 15_000,
      // TCP keep-alive lets the OS notice connections the server or network dropped,
      // so they are removed from the pool instead of failing the next query (P1017).
      keepAlive: true,
      keepAliveInitialDelayMillis: 30_000,
    });
    // A dropped idle connection emits 'error' on the pool; without a listener Node would crash.
    pool.on('error', (err) => this.logger.warn(`Idle database connection dropped: ${err.message}`));
    const adapter = new PrismaPg(pool);
    // Never return the password column from any query, in any module, even
    // through `include`. Writes (create/update) can still set it.
    super({ adapter, omit: { user: { hashedPassword: true } } });
    this.pool = pool;
  }

  async onModuleInit() {
    try {
      await this.$connect();
      await this.warmUp();
      this.logger.log(`Connected to PostgreSQL via Prisma 7 Driver Adapter (${WARM_CONNECTIONS} warm connections).`);
    } catch (error) {
      this.logger.error('Failed to connect to PostgreSQL via Prisma.', error);
      throw error;
    }
    // Light ping so at least one connection stays open and dead ones are found early.
    this.keepWarm = setInterval(() => void this.isHealthy(), KEEP_WARM_MS);
    this.keepWarm.unref();
  }

  /** Open a few connections up front, in parallel, so the first requests don't wait for the handshake. */
  private async warmUp() {
    const clients = await Promise.all(Array.from({ length: WARM_CONNECTIONS }, () => this.pool.connect()));
    clients.forEach((c) => c.release());
  }

  async onModuleDestroy() {
    if (this.keepWarm) clearInterval(this.keepWarm);
    await this.$disconnect();
    await this.pool.end();
    this.logger.log('Prisma database connection closed cleanly.');
  }

  /**
   * Quick connection check for health monitoring.
   */
  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
