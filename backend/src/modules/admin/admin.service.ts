import { Inject, Injectable, Logger } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { AI_PROVIDER, type AiProvider } from '../../integrations/ai/ai-provider.interface.js';
import { PricingService } from '../pricing/pricing.service.js';

export interface AdminStats {
  users: number;
  clients: number;
  developers: number;
  admins: number;
  projects: number;
  lockedProjects: number;
  estimates: number;
  acknowledgedEstimates: number;
  services: {
    api: boolean;
    database: boolean;
    pricingModel: boolean;
    aiScoping: boolean;
  };
}

/** Real platform metrics for the admin dashboard, from live database counts. */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
  ) {}

  async getStats(): Promise<AdminStats> {
    const [users, clients, developers, admins, projects, lockedProjects, estimates, acknowledgedEstimates, database, pricingModel] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.user.count({ where: { role: Role.CLIENT } }),
        this.prisma.user.count({ where: { role: Role.DEVELOPER } }),
        this.prisma.user.count({ where: { role: Role.ADMIN } }),
        this.prisma.projectBrief.count(),
        this.prisma.projectBrief.count({ where: { isFrozen: true } }),
        this.prisma.costEstimate.count(),
        this.prisma.costEstimate.count({ where: { acknowledgedAt: { not: null } } }),
        this.databaseHealthy(),
        this.pricing.modelHealthy(),
      ]);

    return {
      users,
      clients,
      developers,
      admins,
      projects,
      lockedProjects,
      estimates,
      acknowledgedEstimates,
      services: { api: true, database, pricingModel, aiScoping: this.ai.isConfigured },
    };
  }

  private async databaseHealthy(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch (err: any) {
      this.logger.warn(`Database health check failed: ${err?.message}`);
      return false;
    }
  }
}
