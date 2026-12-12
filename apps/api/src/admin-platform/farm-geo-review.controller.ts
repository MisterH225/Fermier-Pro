import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards
} from "@nestjs/common";
import type { User } from "@prisma/client";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { SupabaseJwtGuard } from "../auth/guards/supabase-jwt.guard";
import { ConsoleAccessGuard } from "./console-access.guard";
import { PatchFarmGeoDto } from "./dto/admin-platform.dto";
import { FarmGeoReviewService } from "./farm-geo-review.service";
import { SuperAdminGuard } from "./super-admin.guard";

/** Rattachement des fermes aux départements (superadmin). */
@Controller("admin/farms")
@UseGuards(SupabaseJwtGuard, ConsoleAccessGuard, SuperAdminGuard)
export class FarmGeoReviewController {
  constructor(private readonly review: FarmGeoReviewService) {}

  /** Fermes à vérifier : non rattachées, point et commune en désaccord, rattachement approximatif. */
  @Get("geo-review")
  list(@Query("limit") limit?: string) {
    const n = limit ? Number.parseInt(limit, 10) : 100;
    return this.review.listForReview(Number.isFinite(n) ? n : 100);
  }

  /** Ancienne route, conservée : même file de vérification. */
  @Get("unresolved-geo")
  listLegacy(@Query("limit") limit?: string) {
    return this.list(limit);
  }

  @Get("geo/departments")
  departments() {
    return this.review.listDepartments();
  }

  @Post("geo/recompute")
  recompute(@CurrentUser() admin: User, @Query("apply") apply?: string) {
    return this.review.recompute(admin.id, apply === "true");
  }

  @Patch(":id/geo")
  setDepartment(
    @CurrentUser() admin: User,
    @Param("id") id: string,
    @Body() dto: PatchFarmGeoDto
  ) {
    return this.review.setDepartment(
      admin.id,
      id,
      dto.departmentCode.trim(),
      dto.note
    );
  }
}
