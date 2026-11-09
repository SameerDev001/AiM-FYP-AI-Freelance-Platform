import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Role } from '@prisma/client';

/** Roles a user may pick for themselves. ADMIN is never self-assignable. */
export const SELF_ASSIGNABLE_ROLES = [Role.CLIENT, Role.DEVELOPER] as const;
export type SelfAssignableRole = (typeof SELF_ASSIGNABLE_ROLES)[number];

/** Trim strings; leave anything else for the validators to reject. */
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Trim strings and turn an empty result into undefined (field not given). */
const trimOrUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

/**
 * Body for POST /auth/sync (onboarding). Everything the user fills in on the
 * onboarding screen arrives in this one request, so the account and profile
 * are created together or not at all.
 *
 * The Clerk ID, email, verification status and avatar come from the verified
 * session and Clerk's API, never from this body.
 */
export class SyncUserDto {
  @IsIn(SELF_ASSIGNABLE_ROLES, { message: 'Choose whether you want to hire or to work.' })
  role!: SelfAssignableRole;

  /** Display name. Falls back to the name on the Clerk account when omitted. */
  @Transform(trimOrUndefined)
  @IsString()
  @MinLength(2, { message: 'Display name must be at least 2 characters.' })
  @MaxLength(120, { message: 'Display name must be 120 characters or fewer.' })
  @IsOptional()
  name?: string;

  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(2000, { message: 'Keep this under 2000 characters.' })
  @IsOptional()
  bio?: string;

  /** Private contact phone (NFR-PRIV-03). */
  @Transform(trimOrUndefined)
  @Matches(/^\+?[0-9][0-9 ()-]{6,19}$/, {
    message: 'Phone number should contain 7 to 20 digits, optionally starting with +.',
  })
  @IsOptional()
  phone?: string;

  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(120, { message: 'Keep the city under 120 characters.' })
  @IsOptional()
  location?: string;

  /** Skill tags. Developer accounts only. */
  @Transform(({ value }) => (Array.isArray(value) ? value.map((v) => trim({ value: v })) : value))
  @IsArray()
  @ArrayMaxSize(20, { message: 'You can add up to 20 skill tags.' })
  @IsString({ each: true })
  @MaxLength(40, { each: true, message: 'Each skill tag must be 40 characters or fewer.' })
  @IsOptional()
  skills?: string[];
}
