import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { FarmMemberGuard } from "./farm-member.guard";

describe("FarmMemberGuard", () => {
  const farmAccess = { requireFarmAccess: jest.fn() };
  const guard = new FarmMemberGuard(farmAccess as never);

  function ctx(params: Record<string, string | undefined>, user?: { id: string }) {
    return {
      switchToHttp: () => ({ getRequest: () => ({ user, params }) })
    } as never;
  }

  beforeEach(() => jest.clearAllMocks());

  it("autorise un membre de la ferme", async () => {
    farmAccess.requireFarmAccess.mockResolvedValue({ id: "f1" });
    await expect(guard.canActivate(ctx({ farmId: "f1" }, { id: "u1" }))).resolves.toBe(
      true
    );
    expect(farmAccess.requireFarmAccess).toHaveBeenCalledWith("u1", "f1");
  });

  it("404 pour un non-membre", async () => {
    farmAccess.requireFarmAccess.mockRejectedValue(
      new NotFoundException("Ferme introuvable")
    );
    await expect(
      guard.canActivate(ctx({ farmId: "f1" }, { id: "stranger" }))
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("403 sans session", async () => {
    await expect(guard.canActivate(ctx({ farmId: "f1" }))).rejects.toBeInstanceOf(
      ForbiddenException
    );
  });
});
