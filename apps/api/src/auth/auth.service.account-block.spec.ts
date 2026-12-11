jest.mock("./supabase-jwt.verifier", () => ({
  verifySupabaseAccessToken: jest.fn()
}));

import { AccountStatus } from "@prisma/client";
import { AuthService } from "./auth.service";

describe("AuthService.getAccountBlockReason", () => {
  const prisma = { user: { findUnique: jest.fn() } };
  const service = new AuthService({} as never, prisma as never, {} as never);

  beforeEach(() => jest.clearAllMocks());

  it("relit le statut en base", async () => {
    prisma.user.findUnique.mockResolvedValue({
      accountStatus: AccountStatus.banned,
      suspendedUntil: null
    });
    await expect(service.getAccountBlockReason("u1")).resolves.toBe("banned");
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: "u1" },
      select: { accountStatus: true, suspendedUntil: true }
    });
  });

  it("compte actif → null", async () => {
    prisma.user.findUnique.mockResolvedValue({
      accountStatus: AccountStatus.active,
      suspendedUntil: null
    });
    await expect(service.getAccountBlockReason("u1")).resolves.toBeNull();
  });

  it("utilisateur supprimé → traité comme banni", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.getAccountBlockReason("gone")).resolves.toBe("banned");
  });
});
