import {
  BadRequestException,
  ForbiddenException,
  NotFoundException
} from "@nestjs/common";
import { FarmOwnerGuard } from "./farm-owner.guard";

describe("FarmOwnerGuard", () => {
  const prisma = { farm: { findFirst: jest.fn() } };
  const guard = new FarmOwnerGuard(prisma as never);

  function ctx(params: Record<string, string | undefined>, user?: { id: string }) {
    return {
      switchToHttp: () => ({ getRequest: () => ({ user, params }) })
    } as never;
  }

  beforeEach(() => jest.clearAllMocks());

  it("autorise le propriétaire", async () => {
    prisma.farm.findFirst.mockResolvedValue({ id: "f1", ownerId: "u1" });
    await expect(guard.canActivate(ctx({ farmId: "f1" }, { id: "u1" }))).resolves.toBe(
      true
    );
  });

  it("403 pour un manager / membre non propriétaire", async () => {
    prisma.farm.findFirst.mockResolvedValue({ id: "f1", ownerId: "owner" });
    await expect(
      guard.canActivate(ctx({ farmId: "f1" }, { id: "manager" }))
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("404 si la ferme n'existe pas", async () => {
    prisma.farm.findFirst.mockResolvedValue(null);
    await expect(
      guard.canActivate(ctx({ farmId: "nope" }, { id: "u1" }))
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("400 sans farmId, 403 sans session", async () => {
    await expect(guard.canActivate(ctx({}, { id: "u1" }))).rejects.toBeInstanceOf(
      BadRequestException
    );
    await expect(guard.canActivate(ctx({ farmId: "f1" }))).rejects.toBeInstanceOf(
      ForbiddenException
    );
  });
});
