import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PublicListQueryDto {
  @IsOptional()
  @IsString()
  theme?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  difficulty?: number;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}

export class LeaderboardQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}

export class SubmissionDto {
  @IsString()
  @MaxLength(40)
  language!: string;

  @IsString()
  @MaxLength(102400)
  source!: string;
}

export class LimitsDto {
  @IsInt()
  @Min(1)
  cpuTimeMs!: number;

  @IsInt()
  @Min(1)
  memoryMb!: number;

  @IsInt()
  @Min(1)
  wallTimeMs!: number;

  @IsInt()
  @Min(1)
  outputBytes!: number;
}

export class TestCaseDto {
  @IsString()
  input!: string;

  @IsString()
  expected!: string;
}

export class ChallengeInputDto {
  @IsUUID()
  themeId!: string;

  @IsString()
  @MaxLength(120)
  slug!: string;

  @IsString()
  @MaxLength(160)
  title!: string;

  @IsString()
  @MaxLength(10000)
  statement!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  difficulty!: number;

  @IsInt()
  @Min(0)
  basePoints!: number;

  @IsInt()
  @Min(0)
  perfMax!: number;

  @IsInt()
  @Min(1)
  optimalCpuMs!: number;

  @IsInt()
  @Min(1)
  maxCpuMs!: number;

  @IsArray()
  @IsString({ each: true })
  languages!: string[];

  @ValidateNested()
  @Type(() => LimitsDto)
  limits!: LimitsDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TestCaseDto)
  visibleTests!: TestCaseDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TestCaseDto)
  hiddenTests!: TestCaseDto[];

  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: 'draft' | 'published' | 'archived';
}

export class ChallengePatchDto {
  @IsOptional()
  @IsUUID()
  themeId?: string;
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  statement?: string;
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  difficulty?: number;
  @IsOptional()
  @IsInt()
  @Min(0)
  basePoints?: number;
  @IsOptional()
  @IsInt()
  @Min(0)
  perfMax?: number;
  @IsOptional()
  @IsInt()
  @Min(1)
  optimalCpuMs?: number;
  @IsOptional()
  @IsInt()
  @Min(1)
  maxCpuMs?: number;
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  languages?: string[];
  @IsOptional()
  @ValidateNested()
  @Type(() => LimitsDto)
  limits?: LimitsDto;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TestCaseDto)
  visibleTests?: TestCaseDto[];
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TestCaseDto)
  hiddenTests?: TestCaseDto[];
  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: 'draft' | 'published' | 'archived';
}

export class ThemeInputDto {
  @IsString()
  @MaxLength(100)
  name!: string;

  @IsString()
  @MaxLength(120)
  slug!: string;

  @IsString()
  @MaxLength(2000)
  description!: string;

  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: 'draft' | 'published' | 'archived';
}

export class ThemePatchDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: 'draft' | 'published' | 'archived';
}
