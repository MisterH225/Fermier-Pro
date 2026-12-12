import {
  BadRequestException,
  Body,
  Controller,
  Logger,
  Post,
  UseGuards
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { IsOptional, IsString } from "class-validator";
import {
  OpsSecret,
  OpsSecretGuard
} from "../common/ops-secret/ops-secret.guard";
import { PenAllocationService } from "./pen-allocation.service";

class FixPenAllocationDto {
  @IsOptional()
  @IsString()
  farmId?: string;
}

/** Flag d'activation (désactivé par défaut) du helper one-shot. */
export const PEN_ALLOCATION_FIX_ENABLED_ENV = "PEN_ALLOCATION_FIX_ENABLED";
export const PEN_ALLOCATION_FIX_SECRET_ENV = "PEN_ALLOCATION_FIX_SECRET";

/**
 * Correction one-shot des loges mixtes (après déploiement du fix d'allocation).
 *
 * Route ops sans JWT, donc fermée par défaut :
 * - 404 tant que PEN_ALLOCATION_FIX_ENABLED n'est pas `true` ;
 * - 404 si PEN_ALLOCATION_FIX_SECRET est absent ou fait moins de 32 caractères ;
 * - 401 si l'en-tête x-pen-allocation-fix-secret est faux ;
 * - 5 appels / minute max ; chaque appel est journalisé.
 *
 * Pour un usage courant, préférer la route authentifiée
 * POST /api/v1/farms/:farmId/cheptel/fix-pen-allocation (JWT + scope housing.write).
 */
@Controller("admin")
export class AdminPenAllocationController {
  private readonly logger = new Logger(AdminPenAllocationController.name);

  constructor(private readonly penAllocation: PenAllocationService) {}

  @Post("fix-pen-allocation")
  @UseGuards(OpsSecretGuard)
  @OpsSecret({
    secretEnv: PEN_ALLOCATION_FIX_SECRET_ENV,
    header: "x-pen-allocation-fix-secret",
    enabledFlagEnv: PEN_ALLOCATION_FIX_ENABLED_ENV
  })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async fixPenAllocation(@Body() body: FixPenAllocationDto) {
    const farmId = body.farmId?.trim();
    if (!farmId) {
      throw new BadRequestException("farmId requis dans le corps");
    }

    this.logger.log(`ops fix-pen-allocation farmId=${farmId}`);
    return this.penAllocation.fixFarmPenAllocation(farmId, "system-pen-fix");
  }
}
