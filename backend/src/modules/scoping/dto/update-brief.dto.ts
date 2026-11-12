import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class MilestoneDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  acceptanceCriteria: string[];
}

/** Manual edits to the draft brief (UC-E02 alt 3a) and the fallback form (FR-SCP-08). */
export class UpdateBriefDto {
  @IsString()
  @MaxLength(120)
  @IsOptional()
  title?: string;

  @IsString()
  @MaxLength(4000)
  @IsOptional()
  description?: string;

  @IsArray()
  @ArrayMaxSize(25)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  @IsOptional()
  deliverables?: string[];

  @IsString()
  @MaxLength(200)
  @IsOptional()
  timeline?: string | null;

  @IsArray()
  @ArrayMaxSize(25)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  @IsOptional()
  techRequirements?: string[];

  @IsString()
  @MaxLength(500)
  @IsOptional()
  targetUsers?: string | null;

  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => MilestoneDto)
  @IsOptional()
  milestones?: MilestoneDto[];

  /** FALLBACK_FORM marks the brief as manually scoped. */
  @IsIn(['EDIT', 'FALLBACK_FORM'])
  @IsOptional()
  source?: 'EDIT' | 'FALLBACK_FORM';
}

export class SendMessageDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Message cannot be empty.' })
  @MaxLength(4000, { message: 'Keep messages under 4000 characters.' })
  content: string;
}

export class ImportTurnDto {
  @IsIn(['user', 'assistant'])
  role: 'user' | 'assistant';

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  content: string;
}

/** A guest-trial conversation to continue as a real project after signing up. */
export class ImportConversationDto {
  @IsArray()
  @ArrayMaxSize(16)
  @ValidateNested({ each: true })
  @Type(() => ImportTurnDto)
  messages: ImportTurnDto[];
}
