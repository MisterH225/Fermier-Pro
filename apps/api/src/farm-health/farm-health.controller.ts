import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards
} from "@nestjs/common";
import type { User } from "@prisma/client";
import { FarmHealthRecordKind } from "@prisma/client";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { SupabaseJwtGuard } from "../auth/guards/supabase-jwt.guard";
import { FARM_SCOPE } from "../common/farm-scopes.constants";
import { RequireFarmScopes } from "../common/decorators/require-farm-scopes.decorator";
import { FarmScopesGuard } from "../common/guards/farm-scopes.guard";
import { Idempotent } from "../common/idempotency/idempotent.decorator";
import { CreateFarmHealthRecordDto } from "./dto/create-farm-health-record.dto";
import { CreateDiseaseCaseDto } from "./dto/create-disease-case.dto";
import { AddDiseaseTreatmentDto } from "./dto/add-disease-treatment.dto";
import { UpdateDiseaseCaseDto } from "./dto/update-disease-case.dto";
import { LinkHealthFinanceDto } from "./dto/link-health-finance.dto";
import { FarmHealthService } from "./farm-health.service";
import { ConfirmDiseaseCaseDto } from "./dto/confirm-disease-case.dto";
import { DiseaseConfirmationService } from "./disease-confirmation.service";
import { DISEASE_CATALOGUE } from "./disease-catalogue";
import { AuthorityConsentService } from "./authority-consent.service";
import { SetAuthorityConsentDto } from "./dto/authority-consent.dto";

@Controller("farms/:farmId/health")
@UseGuards(SupabaseJwtGuard, FarmScopesGuard)
export class FarmHealthController {
  constructor(
    private readonly farmHealth: FarmHealthService,
    private readonly confirmation: DiseaseConfirmationService,
    private readonly consent: AuthorityConsentService
  ) {}

  /** Accord de l'éleveur pour un signalement nominatif aux services vétérinaires. */
  @Get("authority-consent")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  getAuthorityConsent(@Param("farmId") farmId: string) {
    return this.consent.get(farmId);
  }

  @Put("authority-consent")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  setAuthorityConsent(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Body() dto: SetAuthorityConsentDto
  ) {
    return this.consent.set(user, farmId, dto.consent);
  }

  /** Catalogue fermé des maladies (suspicion éleveur, confirmation vétérinaire). */
  @Get("disease-catalogue")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  diseaseCatalogue() {
    return { items: DISEASE_CATALOGUE };
  }

  @Get("overview")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  overview(@CurrentUser() user: User, @Param("farmId") farmId: string) {
    return this.farmHealth.getOverview(user, farmId);
  }

  @Get("upcoming")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  upcoming(@CurrentUser() user: User, @Param("farmId") farmId: string) {
    return this.farmHealth.getUpcoming(user, farmId);
  }

  @Get("mortality-rate")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  mortalityRate(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Query("period") period?: string
  ) {
    return this.farmHealth.getMortalityRate(user, farmId, period);
  }

  @Get("events")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  listEvents(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Query("kind") kind?: FarmHealthRecordKind,
    @Query("status") status?: string,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    return this.farmHealth.listEvents(user, farmId, {
      kind,
      status,
      from,
      to
    });
  }

  @Post("events")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  @Idempotent()
  createEvent(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Body() dto: CreateFarmHealthRecordDto
  ) {
    return this.farmHealth.createRecord(user, farmId, dto);
  }

  @Post("events/:recordId/link-transaction")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  linkTransaction(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Param("recordId") recordId: string,
    @Body() dto: LinkHealthFinanceDto
  ) {
    return this.farmHealth.linkExpense(user, farmId, recordId, dto.expenseId);
  }

  @Delete("events/:recordId")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  deleteEvent(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Param("recordId") recordId: string
  ) {
    return this.farmHealth.deleteRecord(user, farmId, recordId);
  }

  @Post("events/:recordId/dismiss-vet-visit")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  dismissVetVisit(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Param("recordId") recordId: string
  ) {
    return this.farmHealth.dismissPlannedVetVisit(user, farmId, recordId);
  }

  @Get("diseases/overview")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  diseasesOverview(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string
  ) {
    return this.farmHealth.getDiseasesOverview(user, farmId);
  }

  @Get("diseases/active")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  activeDiseases(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Query("severity") severity?: string,
    @Query("isolation") isolation?: string
  ) {
    return this.farmHealth.getActiveDiseaseCases(user, farmId, {
      severity,
      isolation
    });
  }

  @Get("diseases/history")
  @RequireFarmScopes(FARM_SCOPE.healthRead)
  diseaseHistory(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Query("period") period?: string
  ) {
    return this.farmHealth.getDiseaseHistory(user, farmId, { period });
  }

  @Post("diseases")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  createDisease(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Body() dto: CreateDiseaseCaseDto
  ) {
    return this.farmHealth.createDiseaseCase(user, farmId, dto);
  }

  @Patch("events/:recordId/resolve")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  resolveDisease(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Param("recordId") recordId: string
  ) {
    return this.farmHealth.resolveDiseaseCase(user, farmId, recordId);
  }

  @Patch("events/:recordId/disease")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  updateDisease(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Param("recordId") recordId: string,
    @Body() dto: UpdateDiseaseCaseDto
  ) {
    return this.farmHealth.updateDiseaseCase(user, farmId, recordId, dto);
  }

  /** Confirmation ou infirmation d'un cas par un vétérinaire vérifié membre de la ferme. */
  @Post("events/:recordId/confirmation")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  confirmDisease(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Param("recordId") recordId: string,
    @Body() dto: ConfirmDiseaseCaseDto
  ) {
    return this.confirmation.confirmAsFarmVet(user, farmId, recordId, dto);
  }

  @Post("events/:recordId/treatment")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  addTreatment(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Param("recordId") recordId: string,
    @Body() dto: AddDiseaseTreatmentDto
  ) {
    return this.farmHealth.addTreatmentToDiseaseCase(user, farmId, recordId, dto);
  }

  @Post("events/:recordId/death")
  @RequireFarmScopes(FARM_SCOPE.healthWrite)
  declareDeath(
    @CurrentUser() user: User,
    @Param("farmId") farmId: string,
    @Param("recordId") recordId: string
  ) {
    return this.farmHealth.declareDiseaseDeath(user, farmId, recordId);
  }
}
