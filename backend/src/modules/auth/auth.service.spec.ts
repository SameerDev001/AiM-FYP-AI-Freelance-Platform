import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SyncUserDto } from './dto/sync-user.dto.js';
import { AuthService, normalizeSkills } from './auth.service.js';
import { Role } from '@prisma/client';

describe('AuthService (UC-01: User Identity & Verification)', () => {
  let authService: AuthService;
  let mockPrisma: any;
  let mockClerk: any;

  beforeEach(() => {
    mockPrisma = {
      user: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      profile: {
        upsert: vi.fn(),
      },
    };
    mockClerk = {
      getIdentity: vi.fn().mockResolvedValue({
        email: 'client@example.com',
        emailVerified: true,
        name: 'Test Client',
        imageUrl: 'https://img.clerk.com/abc',
      }),
      userExists: vi.fn().mockResolvedValue(true),
    };
    authService = new AuthService(mockPrisma, mockClerk);
  });

  it('creates a new user using identity from Clerk, not the request', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.user.create.mockImplementation(({ data }: any) => ({ id: 'user-uuid-1', ...data }));

    const user = await authService.syncUser('clerk_123', { role: Role.CLIENT, name: 'Test Client' });

    expect(mockClerk.getIdentity).toHaveBeenCalledWith('clerk_123');
    expect(user.email).toBe('client@example.com');
    expect(user.role).toBe(Role.CLIENT);
    expect(mockPrisma.user.create.mock.calls[0][0].data.profile.create.avatarUrl).toBe(
      'https://img.clerk.com/abc',
    );
  });

  it('updates an existing user when synced without overwriting their avatar', async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 'existing-id',
      clerkId: 'clerk_123',
      role: Role.CLIENT,
      profile: { name: 'Existing Dev' },
    });
    mockPrisma.user.update.mockResolvedValue({ id: 'existing-id', role: Role.DEVELOPER });

    const user = await authService.syncUser('clerk_123', { role: Role.DEVELOPER });

    expect(user.id).toBe('existing-id');
    const data = mockPrisma.user.update.mock.calls[0][0].data;
    expect(data.role).toBe(Role.DEVELOPER);
    expect(data.profile.upsert.update).not.toHaveProperty('avatarUrl');
  });

  it('never changes an ADMIN role through sync', async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 'admin-id',
      clerkId: 'clerk_admin',
      role: Role.ADMIN,
      profile: null,
    });
    mockPrisma.user.update.mockResolvedValue({ id: 'admin-id', role: Role.ADMIN });

    await authService.syncUser('clerk_admin', { role: Role.CLIENT });

    expect(mockPrisma.user.update.mock.calls[0][0].data.role).toBe(Role.ADMIN);
  });

  it('refuses to link an email already owned by another Clerk account', async () => {
    mockPrisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'victim', clerkId: 'clerk_other', role: Role.CLIENT, profile: null });

    await expect(authService.syncUser('clerk_attacker', { role: Role.CLIENT })).rejects.toBeInstanceOf(ConflictException);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses to link an existing account when the Clerk email is unverified', async () => {
    mockClerk.getIdentity.mockResolvedValue({
      email: 'seed@example.com',
      emailVerified: false,
      name: null,
      imageUrl: null,
    });
    mockPrisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'seed', clerkId: null, role: Role.CLIENT, profile: null });

    await expect(authService.syncUser('clerk_new', { role: Role.CLIENT })).rejects.toBeInstanceOf(ConflictException);
  });

  it('links an unlinked account when the Clerk email is verified', async () => {
    mockPrisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'seed', clerkId: null, role: Role.DEVELOPER, profile: null });
    mockPrisma.user.update.mockResolvedValue({ id: 'seed', clerkId: 'clerk_new' });

    await authService.syncUser('clerk_new', { role: Role.DEVELOPER });

    expect(mockPrisma.user.update.mock.calls[0][0].data.clerkId).toBe('clerk_new');
  });

  it('retrieves user details via getMe', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'user-uuid-2',
      clerkId: 'clerk_456',
      email: 'dev@example.com',
      role: Role.DEVELOPER,
      profile: { name: 'Dev User' },
    });

    const user = await authService.getMe('clerk_456');
    expect(user.email).toBe('dev@example.com');
    expect(user.role).toBe(Role.DEVELOPER);
  });

  it('updates user role between CLIENT and DEVELOPER', async () => {
    mockPrisma.user.update.mockResolvedValue({ id: 'user-uuid-1', role: Role.DEVELOPER });

    const user = await authService.updateRole(
      { id: 'user-uuid-1', role: Role.CLIENT, isVerified: true },
      { role: Role.DEVELOPER },
    );

    expect(user.role).toBe(Role.DEVELOPER);
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-uuid-1' },
      data: { role: Role.DEVELOPER },
      include: { profile: true },
    });
  });

  it('blocks admins from changing role via self-service', async () => {
    await expect(
      authService.updateRole({ id: 'admin-id', role: Role.ADMIN, isVerified: true }, { role: Role.CLIENT }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('clears the avatar when avatarUrl is null', async () => {
    mockPrisma.profile.upsert.mockResolvedValue({});
    await authService.updateProfile({ id: 'user-1', role: Role.CLIENT }, { avatarUrl: null });
    expect(mockPrisma.profile.upsert.mock.calls[0][0].update.avatarUrl).toBeNull();
  });

  describe('FR-ACC-04/05: developer email verification', () => {
    const unverified = { email: 'dev@example.com', emailVerified: false, name: null, imageUrl: null };

    it('blocks a new DEVELOPER whose email is not verified', async () => {
      mockClerk.getIdentity.mockResolvedValue(unverified);
      mockPrisma.user.findUnique.mockResolvedValue(null);
      await expect(authService.syncUser('clerk_dev', { role: Role.DEVELOPER })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });

    it('allows a new CLIENT with an unverified email, marked unverified', async () => {
      mockClerk.getIdentity.mockResolvedValue(unverified);
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockImplementation(({ data }: any) => data);
      const user = await authService.syncUser('clerk_c', { role: Role.CLIENT });
      expect(user.isVerified).toBe(false);
    });

    it('blocks switching to DEVELOPER while unverified', async () => {
      await expect(
        authService.updateRole({ id: 'u1', role: Role.CLIENT, isVerified: false }, { role: Role.DEVELOPER }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('FR-ACC-09: profile updates', () => {
    it('rejects skill tags on a client account', async () => {
      await expect(
        authService.updateProfile({ id: 'u1', role: Role.CLIENT }, { skills: ['React'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('saves normalised skills and trimmed contact details for developers', async () => {
      mockPrisma.profile.upsert.mockResolvedValue({});
      await authService.updateProfile(
        { id: 'u1', role: Role.DEVELOPER },
        { skills: [' React ', 'react', 'Node  JS', ''], phone: ' +92 300 1234567 ', location: '  ' },
      );
      const update = mockPrisma.profile.upsert.mock.calls[0][0].update;
      expect(update.skills).toEqual(['React', 'Node JS']);
      expect(update.phone).toBe('+92 300 1234567');
      expect(update.location).toBeNull();
    });

    it('normalizeSkills de-duplicates case-insensitively', () => {
      expect(normalizeSkills(['Go', 'go', ' GO ', 'Rust'])).toEqual(['Go', 'Rust']);
    });
  });

  describe('Onboarding in one request', () => {
    it('creates the account and full profile together', async () => {
      mockClerk.getIdentity.mockResolvedValue({
        email: 'dev@example.com',
        emailVerified: true,
        name: null,
        imageUrl: null,
      });
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockImplementation(({ data }: any) => ({ id: 'u-new', ...data }));

      await authService.syncUser('clerk_dev', {
        role: Role.DEVELOPER,
        name: 'Ali Raza',
        bio: 'React developer',
        phone: '+92 300 1234567',
        location: 'Lahore',
        skills: ['React', 'react', ' NestJS '],
      });

      const profile = mockPrisma.user.create.mock.calls[0][0].data.profile.create;
      expect(profile).toMatchObject({
        name: 'Ali Raza',
        bio: 'React developer',
        phone: '+92 300 1234567',
        location: 'Lahore',
        skills: ['React', 'NestJS'],
      });
    });

    it('falls back to the email name when no name is given anywhere', async () => {
      mockClerk.getIdentity.mockResolvedValue({ email: 'sara@example.com', emailVerified: true, name: null, imageUrl: null });
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockImplementation(({ data }: any) => data);
      await authService.syncUser('clerk_s', { role: Role.CLIENT });
      expect(mockPrisma.user.create.mock.calls[0][0].data.profile.create.name).toBe('sara');
    });

    it('rejects skill tags for a client before calling Clerk', async () => {
      await expect(
        authService.syncUser('clerk_c', { role: Role.CLIENT, skills: ['React'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockClerk.getIdentity).not.toHaveBeenCalled();
    });

    it('reports a Clerk outage as a retryable 503, not a 500', async () => {
      mockClerk.getIdentity.mockRejectedValue(new Error('fetch failed'));
      await expect(authService.syncUser('clerk_x', { role: Role.CLIENT })).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('reports a Clerk account without an email as a 400', async () => {
      mockClerk.getIdentity.mockRejectedValue(new Error('Clerk user has no email address'));
      await expect(authService.syncUser('clerk_x', { role: Role.CLIENT })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('retries a double submit once and updates the account the first submit created', async () => {
      const p2002 = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      mockPrisma.user.findUnique
        .mockResolvedValueOnce(null) // first try: no user by clerkId
        .mockResolvedValueOnce(null) // first try: no user by email
        .mockResolvedValueOnce({ id: 'u1', clerkId: 'clerk_1', role: Role.CLIENT, profile: { name: 'A' } });
      mockPrisma.user.create.mockRejectedValueOnce(p2002);
      mockPrisma.user.update.mockResolvedValue({ id: 'u1', role: Role.CLIENT });

      const user = await authService.syncUser('clerk_1', { role: Role.CLIENT });

      expect(user.id).toBe('u1');
      expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('turns a clash that survives the retry into a 409', async () => {
      const p2002 = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', clerkId: 'clerk_1', role: Role.CLIENT, profile: null });
      mockPrisma.user.update.mockRejectedValue(p2002);
      await expect(authService.syncUser('clerk_1', { role: Role.CLIENT })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('Re-linking after a Clerk account was deleted', () => {
    const orphan = { id: 'seed', clerkId: 'clerk_deleted', role: Role.CLIENT, profile: { name: 'Sameer' } };

    it('moves the account to the new sign-in when the old Clerk user no longer exists', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(orphan);
      mockClerk.userExists.mockResolvedValue(false);
      mockPrisma.user.update.mockResolvedValue({ id: 'seed', clerkId: 'clerk_new' });

      await authService.syncUser('clerk_new', { role: Role.CLIENT });

      expect(mockClerk.userExists).toHaveBeenCalledWith('clerk_deleted');
      expect(mockPrisma.user.update.mock.calls[0][0]).toMatchObject({
        where: { id: 'seed' },
        data: { clerkId: 'clerk_new' },
      });
    });

    it('still refuses when the old Clerk user exists', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(orphan);
      mockClerk.userExists.mockResolvedValue(true);
      await expect(authService.syncUser('clerk_new', { role: Role.CLIENT })).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });

    it('never re-links on an unverified email, even if the old user is gone', async () => {
      mockClerk.getIdentity.mockResolvedValue({ email: 'x@example.com', emailVerified: false, name: null, imageUrl: null });
      mockPrisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(orphan);
      mockClerk.userExists.mockResolvedValue(false);
      await expect(authService.syncUser('clerk_new', { role: Role.CLIENT })).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });

    it('reports a Clerk outage during the check as 503, not as a deletion', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(orphan);
      mockClerk.userExists.mockRejectedValue(new Error('fetch failed'));
      await expect(authService.syncUser('clerk_new', { role: Role.CLIENT })).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('SyncUserDto validation', () => {
    const check = async (body: object) => {
      const dto = plainToInstance(SyncUserDto, body);
      const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
      return { dto, fields: errors.map((e) => e.property) };
    };

    it('requires a role and refuses ADMIN', async () => {
      expect((await check({})).fields).toContain('role');
      expect((await check({ role: 'ADMIN' })).fields).toContain('role');
    });

    it('rejects a whitespace-only name instead of saving it', async () => {
      const { dto, fields } = await check({ role: 'CLIENT', name: '   ' });
      // Blank becomes "not given", so the account name is used instead.
      expect(fields).toEqual([]);
      expect(dto.name).toBeUndefined();
      expect((await check({ role: 'CLIENT', name: ' A ' })).fields).toContain('name');
    });

    it('trims fields and treats blank optional fields as not given', async () => {
      const { dto, fields } = await check({
        role: 'DEVELOPER',
        name: '  Ali  ',
        location: '   ',
        phone: '',
        skills: [' React '],
      });
      expect(fields).toEqual([]);
      expect(dto).toMatchObject({ name: 'Ali', skills: ['React'] });
      expect(dto.location).toBeUndefined();
      expect(dto.phone).toBeUndefined();
    });

    it('rejects a bad phone number and unknown fields', async () => {
      expect((await check({ role: 'CLIENT', phone: 'call me' })).fields).toContain('phone');
      expect((await check({ role: 'CLIENT', email: 'spoof@example.com' })).fields).toContain('email');
    });
  });
});
