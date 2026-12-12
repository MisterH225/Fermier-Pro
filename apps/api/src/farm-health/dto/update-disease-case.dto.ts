import {
  IsArray,
  IsIn,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength
} from "class-validator";
import { FarmDiseaseSeverity } from "@prisma/client";
import { DISEASE_CODES } from "../disease-catalogue";

export class UpdateDiseaseCaseDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  symptoms?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  diagnosis?: string;

  /** Maladie suspectée, code du catalogue (GET /health/disease-catalogue). */
  @IsOptional()
  @IsIn(DISEASE_CODES)
  suspectedDiseaseCode?: string;

  @IsOptional()
  @IsEnum(FarmDiseaseSeverity)
  severity?: FarmDiseaseSeverity;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  durationEstimate?: string;

  @IsOptional()
  @IsBoolean()
  treatmentOngoing?: boolean;

  @IsOptional()
  @IsBoolean()
  inIsolation?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}
