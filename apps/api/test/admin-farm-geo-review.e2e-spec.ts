import type { NestExpressApplication } from "@nestjs/platform-express";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { createTestApp } from "./helpers/create-test-app";
import {
  attachSuperAdminToUser,
  detachSuperAdmin
} from "./helpers/e2e-admin-seed";
import {
  attachInstitutionConsoleUser,
  detachInstitutionConsoleUser
} from "./helpers/e2e-institution-seed";
import {
  E2E_ADMIN_REGION_TREE,
  ensureAdminRegionRefs
} from "./helpers/e2e-admin-regions";
import {
  cleanupE2eFixtures,
  seedE2eFixtures,
  type E2ESeedResult
} from "./helpers/e2e-seed";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const hasJwt = Boolean(process.env.SUPABASE_JWT_SECRET?.trim());

const describeOrSkip = hasDb && hasJwt ? describe : describe.skip;

describeOrSkip("Rattachement des fermes au département (e2e)", () => {
  let app: NestExpressApplication;
  let ctx: E2ESeedResult;
  let superAdminId: string;
  let institutionUserId: string;

  beforeAll(async () => {
    process.env.THROTTLE_LIMIT = "100000";
    ctx = await seedE2eFixtures(PrismaClient);
    const admin = await attachSuperAdminToUser(ctx.prisma, ctx.userId);
    superAdminId = admin.superAdminId;
    const institution = await attachInstitutionConsoleUser(
      ctx.prisma,
      ctx.peerUserId,
      { map: "read" }
    );
    institutionUserId = institution.id;
    await ensureAdminRegionRefs(ctx.prisma, E2E_ADMIN_REGION_TREE);
    await ctx.prisma.farm.update({
      where: { id: ctx.farmId },
      data: {
        departmentCode: "CI-AB",
        statedDepartmentCode: "CI-DEP-ANYAMA",
        geoResolutionSource: "gps",
        geoMatchMethod: "polygon",
        geoConflict: true
      }
    });
    app = await createTestApp();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (ctx?.prisma) {
      await ctx.prisma.auditLog.deleteMany({
        where: { resourceType: "Farm", resourceId: ctx.farmId }
      });
      await detachInstitutionConsoleUser(ctx.prisma, institutionUserId);
      await detachSuperAdmin(ctx.prisma, superAdminId);
      await cleanupE2eFixtures(ctx.prisma, {
        farmId: ctx.farmId,
        userId: ctx.userId,
        peerUserId: ctx.peerUserId
      });
    }
  });

  it("la ferme en désaccord point / commune apparaît dans la file de vérification", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/admin/farms/geo-review")
      .set("Authorization", `Bearer ${ctx.token}`);
    expect(res.status).toBe(200);
    const row = (res.body.farms as Array<{ id: string; reasons: string[] }>).find(
      (f) => f.id === ctx.farmId
    );
    expect(row?.reasons).toContain("conflict");
  });

  it("refusé à une institution", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/admin/farms/geo-review")
      .set("Authorization", `Bearer ${ctx.peerToken}`);
    expect(res.status).toBe(403);
  });

  it("correction manuelle : conflit levé, tracée dans l'audit, sortie de la file", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/admin/farms/${ctx.farmId}/geo`)
      .send({ departmentCode: "CI-DEP-ANYAMA", note: "Appel à l'éleveur" })
      .set("Authorization", `Bearer ${ctx.token}`);
    expect(res.status).toBe(200);
    const farm = await ctx.prisma.farm.findUnique({
      where: { id: ctx.farmId },
      select: {
        departmentCode: true,
        geoResolutionSource: true,
        geoConflict: true
      }
    });
    expect(farm).toEqual({
      departmentCode: "CI-DEP-ANYAMA",
      geoResolutionSource: "manual",
      geoConflict: false
    });
    const audit = await ctx.prisma.auditLog.findFirst({
      where: {
        resourceType: "Farm",
        resourceId: ctx.farmId,
        action: "farm.department.set_manually"
      }
    });
    expect(audit).not.toBeNull();

    const review = await request(app.getHttpServer())
      .get("/api/v1/admin/farms/geo-review")
      .set("Authorization", `Bearer ${ctx.token}`);
    expect(
      (review.body.farms as Array<{ id: string }>).some((f) => f.id === ctx.farmId)
    ).toBe(false);
  });

  it("recalcul à blanc : n'écrit rien", async () => {
    const before = await ctx.prisma.farm.findUnique({
      where: { id: ctx.farmId },
      select: { departmentCode: true, updatedAt: true }
    });
    const res = await request(app.getHttpServer())
      .post("/api/v1/admin/farms/geo/recompute")
      .set("Authorization", `Bearer ${ctx.token}`);
    expect([200, 201]).toContain(res.status);
    expect(res.body.applied).toBe(false);
    const after = await ctx.prisma.farm.findUnique({
      where: { id: ctx.farmId },
      select: { departmentCode: true, updatedAt: true }
    });
    expect(after).toEqual(before);
  });
});
