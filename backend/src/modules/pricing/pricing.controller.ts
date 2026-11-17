import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { ClerkAuthGuard } from '../auth/guards/clerk-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { PricingService } from './pricing.service.js';

/**
 * UC-03 Regional Cost & Duration Estimation. Client-only; every route checks
 * the project belongs to the caller (NFR-SEC-05).
 */
@ApiTags('pricing')
@ApiBearerAuth()
@UseGuards(ThrottlerGuard, ClerkAuthGuard, RolesGuard)
@Roles(Role.CLIENT)
@Controller('pricing/projects')
export class PricingController {
  constructor(private readonly pricing: PricingService) {}

  @Post(':id/estimate')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Generate (or return) the cost & duration estimate for a locked brief (FR-CST-01)' })
  @ApiResponse({ status: 200, description: 'The estimate, from the trained model or the fallback' })
  async generate(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.pricing.generate(req.user.id, id);
  }

  @Get(':id/estimate')
  @ApiOperation({ summary: 'Get the stored estimate for a project' })
  async get(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return { estimate: await this.pricing.get(req.user.id, id) };
  }

  @Post(':id/estimate/acknowledge')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Acknowledge the estimate before matching (FR-CST-04)' })
  async acknowledge(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.pricing.acknowledge(req.user.id, id);
  }
}
