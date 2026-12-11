jest.mock("../auth/supabase-jwt.verifier", () => ({
  verifySupabaseAccessToken: jest.fn()
}));

import { AccountStatus } from "@prisma/client";
import { TasksGateway } from "./tasks.gateway";

/** Finding 10 (audit 2026-07-20) : comptes bannis / suspendus sur WS /tasks. */
describe("TasksGateway — statut du compte", () => {
  const auth = {
    userFromAccessToken: jest.fn(),
    getAccountBlockReason: jest.fn()
  };
  const farmAccess = { requireFarmAccess: jest.fn() };
  const featureFlags = { isEnabled: jest.fn() };
  let gateway: TasksGateway;

  function socket(userId?: string) {
    return {
      data: { userId } as { userId?: string },
      handshake: { auth: { token: "tok" }, headers: {} },
      disconnect: jest.fn(),
      join: jest.fn()
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    featureFlags.isEnabled.mockResolvedValue(true);
    auth.getAccountBlockReason.mockResolvedValue(null);
    farmAccess.requireFarmAccess.mockResolvedValue({ id: "f1" });
    gateway = new TasksGateway(
      auth as never,
      farmAccess as never,
      featureFlags as never
    );
  });

  it("refuse la connexion d'un compte suspendu", async () => {
    auth.userFromAccessToken.mockResolvedValue({
      id: "u1",
      accountStatus: AccountStatus.suspended,
      suspendedUntil: new Date(Date.now() + 3_600_000)
    });
    const s = socket();
    await gateway.handleConnection(s as never);
    expect(s.disconnect).toHaveBeenCalledWith(true);
    expect(s.data.userId).toBeUndefined();
  });

  it("joinFarm : compte banni après connexion → refusé et déconnecté", async () => {
    auth.getAccountBlockReason.mockResolvedValue("banned");
    const s = socket("u1");
    const res = await gateway.joinFarm(s as never, { farmId: "f1" });
    expect(res).toEqual({ ok: false, error: "account_blocked" });
    expect(s.join).not.toHaveBeenCalled();
    expect(s.disconnect).toHaveBeenCalledWith(true);
  });

  it("joinFarm : compte actif membre → ok", async () => {
    const s = socket("u1");
    await expect(gateway.joinFarm(s as never, { farmId: "f1" })).resolves.toEqual({
      ok: true
    });
    expect(s.join).toHaveBeenCalledWith("farm:f1");
  });
});
