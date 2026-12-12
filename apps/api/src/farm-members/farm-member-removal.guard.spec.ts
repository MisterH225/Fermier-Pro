// Le contrôleur importe SupabaseJwtGuard → jose (ESM) : on isole le vérificateur.
jest.mock("../auth/supabase-jwt.verifier", () => ({
  verifySupabaseAccessToken: jest.fn()
}));

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException
} from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { FARM_SCOPE } from "../common/farm-scopes.constants";
import { FarmMemberRemovalGuard } from "./farm-member-removal.guard";
import { FarmMembersController } from "./farm-members.controller";

describe("FarmMemberRemovalGuard", () => {
  const farmAccess = {
    requireFarmAccess: jest.fn(),
    requireFarmScopes: jest.fn()
  };
  const prisma = { farmMembership: { findFirst: jest.fn() } };
  const guard = new FarmMemberRemovalGuard(farmAccess as never, prisma as never);

  function ctx(params: Record<string, string | undefined>, userId = "actor") {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: userId }, params })
      })
    } as never;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    farmAccess.requireFarmAccess.mockResolvedValue({ id: "f1", ownerId: "owner" });
    farmAccess.requireFarmScopes.mockResolvedValue(undefined);
  });

  it("est posé sur DELETE /farms/:farmId/members/:membershipId", () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, FarmMembersController.prototype.remove)
    ).toContain(FarmMemberRemovalGuard);
  });

  it("retirer un autre membre exige invitations.manage", async () => {
    prisma.farmMembership.findFirst.mockResolvedValue({ userId: "other" });
    await expect(
      guard.canActivate(ctx({ farmId: "f1", membershipId: "m1" }))
    ).resolves.toBe(true);
    expect(farmAccess.requireFarmScopes).toHaveBeenCalledWith("actor", "f1", [
      FARM_SCOPE.invitationsManage
    ]);
  });

  it("refuse (403) un membre sans invitations.manage qui retire quelqu'un d'autre", async () => {
    prisma.farmMembership.findFirst.mockResolvedValue({ userId: "other" });
    farmAccess.requireFarmScopes.mockRejectedValue(
      new ForbiddenException("Permission manquante: invitations.manage")
    );
    await expect(
      guard.canActivate(ctx({ farmId: "f1", membershipId: "m1" }))
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("quitter la ferme soi-même ne demande pas invitations.manage", async () => {
    prisma.farmMembership.findFirst.mockResolvedValue({ userId: "actor" });
    await expect(
      guard.canActivate(ctx({ farmId: "f1", membershipId: "m-self" }))
    ).resolves.toBe(true);
    expect(farmAccess.requireFarmAccess).toHaveBeenCalledWith("actor", "f1");
    expect(farmAccess.requireFarmScopes).not.toHaveBeenCalled();
  });

  it("utilisateur hors ferme : 404 avant toute lecture du membership", async () => {
    farmAccess.requireFarmAccess.mockRejectedValue(
      new NotFoundException("Ferme introuvable")
    );
    await expect(
      guard.canActivate(ctx({ farmId: "f2", membershipId: "m1" }))
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.farmMembership.findFirst).not.toHaveBeenCalled();
  });

  it("membership inconnu : traité comme un retrait d'autrui (scope requis)", async () => {
    prisma.farmMembership.findFirst.mockResolvedValue(null);
    await guard.canActivate(ctx({ farmId: "f1", membershipId: "ghost" }));
    expect(farmAccess.requireFarmScopes).toHaveBeenCalled();
  });

  it("cherche le membership dans la ferme de l'URL uniquement", async () => {
    prisma.farmMembership.findFirst.mockResolvedValue(null);
    await guard.canActivate(ctx({ farmId: "f1", membershipId: "m1" }));
    expect(prisma.farmMembership.findFirst).toHaveBeenCalledWith({
      where: { id: "m1", farmId: "f1" },
      select: { userId: true }
    });
  });

  it("400 si les paramètres manquent", async () => {
    await expect(
      guard.canActivate(ctx({ farmId: "f1" }))
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
