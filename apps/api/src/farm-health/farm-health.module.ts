import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CheptelModule } from "../cheptel/cheptel.module";
import { CommonModule } from "../common/common.module";
import { FinanceModule } from "../finance/finance.module";
import { PrismaModule } from "../prisma/prisma.module";
import { FarmHealthController } from "./farm-health.controller";
import { FarmHealthService } from "./farm-health.service";
import { FarmVaccineController } from "./farm-vaccine.controller";
import { FarmVaccineService } from "./farm-vaccine.service";
import { VetFarmSummaryController } from "./vet-farm-summary.controller";
import { VetFarmSummaryService } from "./vet-farm-summary.service";
import { DiseaseConfirmationService } from "./disease-confirmation.service";
import { AuthorityReferralTrigger } from "./authority-referral.trigger";
import { AuthorityConsentService } from "./authority-consent.service";
import { UserNotificationsModule } from "../user-notifications/user-notifications.module";
import { MemberActivityLogsModule } from "../member-activity-logs/member-activity-logs.module";
import { SmartAlertsModule } from "../smart-alerts/smart-alerts.module";

@Module({
  imports: [
    AuthModule,
    CommonModule,
    PrismaModule,
    FinanceModule,
    CheptelModule,
    SmartAlertsModule,
    MemberActivityLogsModule,
    UserNotificationsModule
  ],
  controllers: [
    FarmHealthController,
    FarmVaccineController,
    VetFarmSummaryController
  ],
  providers: [
    FarmHealthService,
    FarmVaccineService,
    VetFarmSummaryService,
    DiseaseConfirmationService,
    AuthorityReferralTrigger,
    AuthorityConsentService
  ],
  exports: [FarmHealthService, FarmVaccineService, DiseaseConfirmationService]
})
export class FarmHealthModule {}
