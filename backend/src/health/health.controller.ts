import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PrismaService } from '../database/prisma.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns the operational status of the AiM backend and database.
   */
  @Get()
  @ApiOperation({ summary: 'Health check', description: 'Returns backend and database operational status.' })
  async check(@Res({ passthrough: true }) res: Response): Promise<{
    status: string;
    application: string;
    message: string;
    database: string;
  }> {
    const isDbHealthy = await this.prisma.isHealthy();

    if (!isDbHealthy) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return {
        status: 'degraded',
        application: 'AiM Backend',
        message: 'Database connection failed',
        database: 'disconnected',
      };
    }

    return {
      status: 'ok',
      application: 'AiM Backend',
      message: 'Backend is running successfully',
      database: 'connected',
    };
  }
}
