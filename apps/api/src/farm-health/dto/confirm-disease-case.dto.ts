import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf
} from "class-validator";
import { DISEASE_CODES } from "../disease-catalogue";

export const DISEASE_CONFIRMATION_DECISIONS = ["confirmed", "ruled_out"] as const;
export type DiseaseConfirmationDecision =
  (typeof DISEASE_CONFIRMATION_DECISIONS)[number];

export class ConfirmDiseaseCaseDto {
  @IsIn(DISEASE_CONFIRMATION_DECISIONS)
  decision!: DiseaseConfirmationDecision;

  /** Obligatoire si decision = confirmed. */
  @ValidateIf((o: ConfirmDiseaseCaseDto) => o.decision === "confirmed")
  @IsIn(DISEASE_CODES)
  diseaseCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

/** Saisie console : le nom du vétérinaire qui a confirmé est obligatoire. */
export class AdminConfirmDiseaseCaseDto {
  @IsIn(DISEASE_CONFIRMATION_DECISIONS)
  decision!: DiseaseConfirmationDecision;

  @ValidateIf((o: AdminConfirmDiseaseCaseDto) => o.decision === "confirmed")
  @IsIn(DISEASE_CODES)
  diseaseCode?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  note!: string;
}
