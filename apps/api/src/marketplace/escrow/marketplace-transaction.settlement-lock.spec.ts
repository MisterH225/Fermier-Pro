import { MarketplaceTransactionService } from "./marketplace-transaction.service";
import { SETTLEMENT_LOCK_TTL_MS } from "./settlement-lock.util";

describe("MarketplaceTransactionService — verrou de règlement", () => {
  const findUnique = jest.fn();
  const withLockResult = jest.fn();

  function buildService() {
    const prisma = { marketplaceTransaction: { findUnique } };
    return new MarketplaceTransactionService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { withLockResult } as never
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    findUnique.mockResolvedValue(null);
  });

  it("settleTransaction utilise la clé settle:<id> et le TTL calculé", async () => {
    withLockResult.mockImplementation(
      async (_k: string, fn: () => Promise<void>) => {
        await fn();
        return "done";
      }
    );
    await buildService().settleTransaction("tx-1");
    expect(withLockResult).toHaveBeenCalledWith(
      "settle:tx-1",
      expect.any(Function),
      SETTLEMENT_LOCK_TTL_MS
    );
    expect(findUnique).toHaveBeenCalled();
  });

  it("settleCreditTransaction utilise la clé settle-credit:<id> et le TTL calculé", async () => {
    withLockResult.mockResolvedValue("busy");
    await buildService().settleCreditTransaction("tx-2");
    expect(withLockResult).toHaveBeenCalledWith(
      "settle-credit:tx-2",
      expect.any(Function),
      SETTLEMENT_LOCK_TTL_MS
    );
  });

  it("Redis indisponible : log.error (pas un simple warn), règlement non exécuté", async () => {
    withLockResult.mockResolvedValue("unavailable");
    const service = buildService();
    const log = (service as unknown as {
      log: { error: jest.Mock; warn: jest.Mock };
    }).log;
    const errSpy = jest.spyOn(log, "error").mockImplementation(() => undefined);
    await service.settleTransaction("tx-3");
    expect(findUnique).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining("verrou indisponible")
    );
  });
});
