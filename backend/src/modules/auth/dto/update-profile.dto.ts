import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/** FR-ACC-09: display name, skill tags (developers), contact details and avatar. */
export class UpdateProfileDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2, { message: 'Display name must be at least 2 characters.' })
  @MaxLength(120)
  @IsOptional()
  name?: string;

  @IsString()
  @MaxLength(2000)
  @IsOptional()
  bio?: string;

  /** An https image URL, or null to remove the picture. */
  @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'Avatar must be an https URL.' })
  @MaxLength(2048)
  @IsOptional()
  avatarUrl?: string | null;

  /** Skill tags. Only accepted for developer accounts. */
  @IsArray()
  @ArrayMaxSize(20, { message: 'You can add up to 20 skill tags.' })
  @IsString({ each: true })
  @MaxLength(40, { each: true, message: 'Each skill tag must be 40 characters or fewer.' })
  @IsOptional()
  skills?: string[];

  /** Contact phone, or null to clear. Never shown to counterparties (NFR-PRIV-03). */
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @Matches(/^\+?[0-9][0-9 ()-]{6,19}$/, {
    message: 'Phone number should contain 7–20 digits, optionally starting with +.',
  })
  @IsOptional()
  phone?: string | null;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsString()
  @MaxLength(120)
  @IsOptional()
  location?: string | null;

  /** FR-MAT-01/05: developer is open to new work (developer accounts only). */
  @IsBoolean()
  @IsOptional()
  available?: boolean;
}
