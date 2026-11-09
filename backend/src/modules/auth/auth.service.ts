import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import {
  CLERK_CLIENT,
  type ClerkIdentity,
  type ClerkIdentityClient,
} from './clerk-client.provider.js';
import { SyncUserDto } from './dto/sync-user.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';

export const DEVELOPER_VERIFICATION_REQUIRED =
  'Developer accounts need a verified email address. Verify your email, then try again.';

/** Prisma's unique-constraint error (P2002), without importing its runtime class. */
function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === 'P2002';
}

/** Trim, drop empties and de-duplicate skill tags case-insensitively. */
export function normalizeSkills(skills: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of skills) {
    const tag = raw.trim().replace(/\s+/g, ' ');
    const key = tag.toLowerCase();
    if (tag && !seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLERK_CLIENT) private readonly clerk: ClerkIdentityClient,
  ) {}

  /**
   * Onboarding: create (or update) the AiM account and profile for the signed-in
   * Clerk user in one step. `clerkId` comes from the verified session token;
   * email, verification status and avatar are read from Clerk's API so the
   * caller cannot spoof them.
   *
   * Two submissions racing each other (double click, two tabs) can both miss
   * the "existing user" lookup and try to create; the loser hits a unique
   * constraint and is retried once, which then takes the update path.
   */
  async syncUser(clerkId: string, dto: SyncUserDto) {
    // Reject before calling Clerk: nothing to look up for an invalid request.
    if (dto.skills?.length && dto.role !== Role.DEVELOPER) {
      throw new BadRequestException('Skill tags can only be added to developer accounts.');
    }
    const identity = await this.readIdentity(clerkId);

    const resultingRoleFor = (current?: Role) =>
      current === Role.ADMIN ? Role.ADMIN : dto.role;

    try {
      return await this.applySync(clerkId, dto, identity, resultingRoleFor);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      this.logger.warn(`Concurrent onboarding for ${clerkId}; retrying once`);
    }
    try {
      return await this.applySync(clerkId, dto, identity, resultingRoleFor);
    } catch (err) {
      // Still clashing after the retry: the email belongs to a different account.
      if (isUniqueViolation(err)) {
        throw new ConflictException('This email is already linked to another account');
      }
      throw err;
    }
  }

  /** Read the identity from Clerk, turning outages into a clear, retryable error. */
  private async readIdentity(clerkId: string): Promise<ClerkIdentity> {
    try {
      return await this.clerk.getIdentity(clerkId);
    } catch (err) {
      const message = (err as Error)?.message ?? 'unknown error';
      if (message.includes('no email address')) {
        throw new BadRequestException(
          'Your sign-in account has no email address. Add one in your account settings, then try again.',
        );
      }
      this.logger.error(`Could not read Clerk identity for ${clerkId}: ${message}`);
      throw new ServiceUnavailableException(
        'Could not reach the sign-in service. Please try again in a moment.',
      );
    }
  }

  /** Clerk lookup for the re-link check; an outage is reported, never guessed. */
  private async clerkUserStillExists(clerkId: string): Promise<boolean> {
    try {
      return await this.clerk.userExists(clerkId);
    } catch (err) {
      this.logger.error(`Could not check Clerk user ${clerkId}: ${(err as Error)?.message}`);
      throw new ServiceUnavailableException(
        'Could not reach the sign-in service. Please try again in a moment.',
      );
    }
  }

  private async applySync(
    clerkId: string,
    dto: SyncUserDto,
    identity: ClerkIdentity,
    resultingRoleFor: (current?: Role) => Role,
  ) {
    const displayName = dto.name || identity.name || identity.email.split('@')[0];
    const skills = dto.skills ? normalizeSkills(dto.skills) : undefined;

    // Fields the user filled in. Undefined means "not given": on an existing
    // profile it leaves the stored value alone.
    const details = {
      bio: dto.bio,
      phone: dto.phone,
      location: dto.location,
      skills,
      // UC-04: a new skill set or bio means the matching vector must be rebuilt.
      embeddingStale: skills !== undefined || dto.bio !== undefined ? true : undefined,
    };

    const profileUpsert = (existingName?: string | null) => ({
      upsert: {
        create: {
          name: displayName,
          avatarUrl: identity.imageUrl,
          bio: details.bio ?? null,
          phone: details.phone ?? null,
          location: details.location ?? null,
          skills: details.skills ?? [],
        },
        update: {
          name: dto.name || existingName || displayName,
          ...details,
          // avatarUrl is deliberately left alone so a custom picture survives re-sync
        },
      },
    });

    const existing = await this.prisma.user.findUnique({
      where: { clerkId },
      include: { profile: true },
    });

    // FR-ACC-04/05: developer accounts require a verified email address.
    // Clerk marks OAuth (Google/GitHub) emails as verified automatically.
    if (resultingRoleFor(existing?.role) === Role.DEVELOPER && !identity.emailVerified) {
      throw new ForbiddenException(DEVELOPER_VERIFICATION_REQUIRED);
    }
    const nextRole = resultingRoleFor;

    if (existing) {
      const user = await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          email: identity.email,
          role: nextRole(existing.role),
          isVerified: identity.emailVerified,
          profile: profileUpsert(existing.profile?.name),
        },
        include: { profile: true },
      });
      this.logger.log(`Synchronized existing user ${user.id} (${user.role})`);
      return user;
    }

    // Link a pre-existing account (e.g. seed data) by email, only when Clerk
    // has verified the address and the account isn't already linked elsewhere.
    const existingByEmail = await this.prisma.user.findUnique({
      where: { email: identity.email },
      include: { profile: true },
    });

    if (existingByEmail) {
      if (!identity.emailVerified) {
        throw new ConflictException('Verify your email address before linking it to an existing account');
      }
      const previousClerkId = existingByEmail.clerkId;
      if (previousClerkId && previousClerkId !== clerkId) {
        // The account belongs to another sign-in. Only take it over when that
        // sign-in was deleted from Clerk (it can never be used again) and this
        // one has just proved ownership of the email.
        if (await this.clerkUserStillExists(previousClerkId)) {
          throw new ConflictException('This email is already linked to another account');
        }
        this.logger.warn(
          `Re-linking user ${existingByEmail.id} from deleted Clerk user ${previousClerkId} to ${clerkId}`,
        );
      }
      const user = await this.prisma.user.update({
        where: { id: existingByEmail.id },
        data: {
          clerkId,
          role: nextRole(existingByEmail.role),
          isVerified: true,
          profile: profileUpsert(existingByEmail.profile?.name),
        },
        include: { profile: true },
      });
      this.logger.log(`Linked Clerk account to existing user ${user.id}`);
      return user;
    }

    const user = await this.prisma.user.create({
      data: {
        clerkId,
        email: identity.email,
        role: nextRole(),
        isVerified: identity.emailVerified,
        hashedPassword: `clerk:${clerkId}`,
        profile: { create: profileUpsert().upsert.create },
      },
      include: { profile: true },
    });

    this.logger.log(`Created new AiM user ${user.id} with role ${user.role}`);
    return user;
  }

  /**
   * Get current authenticated user details and profile.
   */
  async getMe(clerkIdOrId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ clerkId: clerkIdOrId }, { id: clerkIdOrId }],
      },
      include: {
        profile: true,
        portfolios: {
          select: { id: true, title: true, createdAt: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found in database');
    }

    return user;
  }

  /**
   * Switch the current user's role between CLIENT and DEVELOPER.
   * Admins cannot demote themselves through this endpoint.
   */
  async updateRole(
    user: { id: string; role: Role; isVerified: boolean },
    dto: UpdateRoleDto,
  ) {
    const userId = user.id;
    if (user.role === Role.ADMIN) {
      throw new ForbiddenException('Admin accounts cannot change role through self-service');
    }
    if (dto.role === Role.DEVELOPER && !user.isVerified) {
      throw new ForbiddenException(DEVELOPER_VERIFICATION_REQUIRED);
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { role: dto.role },
      include: { profile: true },
    });
    this.logger.log(`Updated user ${userId} role to ${dto.role}`);
    return updated;
  }

  /**
   * FR-ACC-09: update the current user's profile. `null` clears avatar, phone
   * or location. Skill tags are only accepted for developer accounts.
   */
  async updateProfile(user: { id: string; role: Role }, dto: UpdateProfileDto) {
    if (dto.skills !== undefined && user.role !== Role.DEVELOPER) {
      throw new BadRequestException('Skill tags can only be added to developer accounts.');
    }
    if (dto.available !== undefined && user.role !== Role.DEVELOPER) {
      throw new BadRequestException('Availability only applies to developer accounts.');
    }
    // UC-04: a changed skill set or bio means the matching vector must be rebuilt.
    const embeddingStale = dto.skills !== undefined || dto.bio !== undefined ? true : undefined;
    const skills = dto.skills !== undefined ? normalizeSkills(dto.skills) : undefined;
    const clean = (v: string | null | undefined) =>
      v === undefined ? undefined : v === null ? null : v.trim() || null;

    return this.prisma.profile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        name: dto.name || 'AiM User',
        bio: dto.bio || null,
        avatarUrl: dto.avatarUrl ?? null,
        skills: skills ?? [],
        phone: clean(dto.phone) ?? null,
        location: clean(dto.location) ?? null,
      },
      update: {
        name: dto.name,
        bio: dto.bio,
        avatarUrl: dto.avatarUrl,
        skills,
        phone: clean(dto.phone),
        location: clean(dto.location),
        available: dto.available,
        embeddingStale,
      },
    });
  }
}
