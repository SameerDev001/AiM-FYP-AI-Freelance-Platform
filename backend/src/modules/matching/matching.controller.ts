import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { IsBoolean, IsUUID } from 'class-validator';
import { ClerkAuthGuard } from '../auth/guards/clerk-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { MatchingService } from './matching.service.js';

class InviteDto {
  @IsUUID()
  developerId!: string;
}

class RespondDto {
  @IsBoolean()
  accept!: boolean;
}

/**
 * UC-04 client routes. Every route checks the project belongs to the caller
 * (NFR-SEC-05) and that its estimate was acknowledged (FR-CST-04).
 */
@ApiTags('matching')
@ApiBearerAuth()
@UseGuards(ThrottlerGuard, ClerkAuthGuard, RolesGuard)
@Roles(Role.CLIENT)
@Controller('matching/projects')
export class MatchingController {
  constructor(private readonly matching: MatchingService) {}

  @Get(':id/shortlist')
  @ApiOperation({ summary: 'Ranked developer shortlist for a project (FR-MAT-01..05); generated on first request' })
  async shortlist(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.matching.shortlist(req.user.id, id, false);
  }

  @Post(':id/shortlist')
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOperation({ summary: 'Re-run matching for a project' })
  async refresh(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Query('refresh') refresh?: string) {
    return this.matching.shortlist(req.user.id, id, refresh !== 'false');
  }

  @Get(':id/developers/:developerId')
  @ApiOperation({ summary: 'Full profile of a shortlisted developer (FR-MAT-06)' })
  async profile(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('developerId', ParseUUIDPipe) developerId: string,
  ) {
    return this.matching.developerProfile(req.user.id, id, developerId);
  }

  @Post(':id/invitations')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Invite a shortlisted developer to negotiate (client decides, FR-MAT-07)' })
  async invite(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: InviteDto) {
    return this.matching.invite(req.user.id, id, dto.developerId);
  }
}

/** UC-04 hand-off, developer side: invitations to negotiate. */
@ApiTags('matching')
@ApiBearerAuth()
@UseGuards(ThrottlerGuard, ClerkAuthGuard, RolesGuard)
@Roles(Role.DEVELOPER)
@Controller('matching/invitations')
export class InvitationsController {
  constructor(private readonly matching: MatchingService) {}

  @Get()
  @ApiOperation({ summary: 'Invitations received by the developer' })
  async list(@Req() req: any) {
    return { invitations: await this.matching.invitations(req.user.id) };
  }

  @Post(':id/respond')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Accept or decline an invitation' })
  async respond(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RespondDto) {
    return this.matching.respond(req.user.id, id, dto.accept);
  }
}
