import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards
} from "@nestjs/common";
import type { User } from "@prisma/client";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { SupabaseJwtGuard } from "../auth/guards/supabase-jwt.guard";
import { AdminConfirmDiseaseCaseDto } from "../farm-health/dto/confirm-disease-case.dto";
import { AdminConsoleMenuGuard } from "./admin-console-menu.guard";
import { AuthorityReferralService } from "./authority-referral.service";
import { ConsoleAccessGuard } from "./console-access.guard";

/**
 * Signalements de cas aux directions départementales.
 * Préfixe /admin/sanitary : menu « carte sanitaire » (écriture requise pour agir).
 */
@Controller("admin/sanitary/case-referrals")
@UseGuards(SupabaseJwtGuard, ConsoleAccessGuard, AdminConsoleMenuGuard)
export class AuthorityReferralController {
  constructor(private readonly referrals: AuthorityReferralService) {}

  @Get()
  list(@CurrentUser() user: User, @Query("status") status?: string) {
    return this.referrals.list(user.id, status);
  }

  @Post(":id/acknowledge")
  acknowledge(@CurrentUser() user: User, @Param("id") id: string) {
    return this.referrals.acknowledge(user.id, id);
  }

  @Post(":id/outcome")
  outcome(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() dto: AdminConfirmDiseaseCaseDto
  ) {
    return this.referrals.close(user.id, id, dto);
  }
}
