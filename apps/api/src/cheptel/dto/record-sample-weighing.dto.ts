import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min
} from "class-validator";

/** Pesée échantillon d'une bande : quelques porcs pesés, moyenne appliquée à tous. */
export class RecordSampleWeighingDto {
  /** Sujets de la bande qui reçoivent la moyenne. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2000)
  @IsString({ each: true })
  animalIds!: string[];

  /** Poids (kg) des porcs pesés (3 à 5 recommandés). */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @Type(() => Number)
  @IsNumber({}, { each: true })
  @Min(0.1, { each: true })
  @Max(500, { each: true })
  sampleWeightsKg!: number[];

  @IsOptional()
  @IsDateString()
  measuredAt?: string;
}
