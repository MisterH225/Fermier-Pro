import {
  Body,
  Controller,
  Logger,
  Param,
  Post,
  UseGuards
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  OpsSecret,
  OpsSecretGuard
} from "../common/ops-secret/ops-secret.guard";
import { RejectVetProfileDto } from "./dto/reject-vet-profile.dto";
import { VetsService } from "./vets.service";

export const VET_VERIFICATION_SECRET_ENV = "VET_VERIFICATION_SECRET";

/**
 * Routes script / ops (secret partagé). Ne pas confondre avec
 * POST /api/v1/admin/vet-profiles/:id/verify (console SuperAdmin + JWT),
 * qui reste la voie recommandée.
 *
 * - 404 si VET_VERIFICATION_SECRET est absent ou fait moins de 32 caractères ;
 * - 401 si l'en-tête x-vet-verification-secret est faux (temps constant) ;
 * - 10 appels / minute max par route ; chaque appel est journalisé.
 */
@Controller("internal/vet-profiles")
@UseGuards(OpsSecretGuard)
@OpsSecret({
  secretEnv: VET_VERIFICATION_SECRET_ENV,
  header: "x-vet-verification-secret"
})
export class AdminVetsController {
  private readonly logger = new Logger(AdminVetsController.name);

  constructor(private readonly vets: VetsService) {}

  @Post(":id/verify")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verify(@Param("id") id: string) {
    this.logger.log(`ops vet-profile verify id=${id}`);
    return this.vets.verifyProfile(id);
  }

  @Post(":id/reject")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reject(@Param("id") id: string, @Body() dto: RejectVetProfileDto) {
    this.logger.log(`ops vet-profile reject id=${id}`);
    return this.vets.rejectProfile(id, dto.reason);
  }
}
