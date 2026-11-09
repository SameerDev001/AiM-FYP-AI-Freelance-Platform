import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import { SyncUserDto } from './dto/sync-user.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { ClerkAuthGuard } from './guards/clerk-auth.guard.js';

interface SyncedUser {
  id: string;
  role: Role;
  isVerified: boolean;
  clerkId: string | null;
}

/** Returns the synced database user, or rejects users who haven't completed onboarding. */
function requireSyncedUser(req: any): SyncedUser {
  if (!req.user?.id) {
    throw new ForbiddenException('Account not set up yet. Complete onboarding first.');
  }
  return req.user as SyncedUser;
}

/**
 * UC-01 User Identity and Verification.
 * Rate limiting runs before authentication so token-guessing is throttled too (NFR-SEC-07).
 */
@ApiTags('auth')
@ApiBearerAuth()
@ApiTooManyRequestsResponse({ description: 'Rate limit exceeded (NFR-SEC-07)' })
@UseGuards(ThrottlerGuard, ClerkAuthGuard)
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('sync')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create or update the signed-in user in the AiM database (onboarding)' })
  @ApiResponse({ status: 201, description: 'User successfully synchronized' })
  @ApiResponse({ status: 403, description: 'Developer role requires a verified email' })
  async syncUser(@Req() req: any, @Body() dto: SyncUserDto) {
    return this.authService.syncUser(req.user.clerkId, dto);
  }

  @Get('me')
  @ApiOperation({ summary: 'Current user, role and profile' })
  @ApiResponse({ status: 200, description: 'Returns current authenticated user details' })
  @ApiResponse({ status: 404, description: 'Signed in with Clerk but onboarding not completed' })
  async getMe(@Req() req: any) {
    return this.authService.getMe(req.user.id ?? req.user.clerkId);
  }

  @Put('profile')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Update display name, bio, skills, contact details and avatar' })
  async updateProfile(@Req() req: any, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(requireSyncedUser(req), dto);
  }

  @Post('role')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Switch role between CLIENT and DEVELOPER' })
  async updateRole(@Req() req: any, @Body() dto: UpdateRoleDto) {
    return this.authService.updateRole(requireSyncedUser(req), dto);
  }
}
