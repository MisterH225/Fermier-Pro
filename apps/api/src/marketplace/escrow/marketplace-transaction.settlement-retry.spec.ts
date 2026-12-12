import {
  MarketplaceTransactionStatus,
  Prisma
} from "@prisma/client";
import { MarketplaceTransactionService } from "./marketplace-transaction.service";
import { SETTLEMENT_LOCK_TTL_MS } from "./settlement-lock.util";
import {
  STUCK_SETTLEMENT_MAX_AGE_MS,
  STUCK_SETTLEMENT_MAX_PER_RUN
} from "./settlement-retry.util";

const MIN = 60_000;

type Row = {
  id: string;
  status: MarketplaceTransactionStatus;
  isCredit: boolean;
  updatedAt: Date;
  offer: {
    balanceAmount: Prisma.Decimal | null;
    balancePaidDeclaredAt: Date | null;
  } | null;
};

describe("MarketplaceTransactionService.retryStuckSettlements (reprise auto)", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  let rows: Row[];
  const closedAfter = new Set<string>();
  const findMany = jest.fn();
  const findUnique = jest.fn();
  const withLockResult = jest.fn();

  function row(id: string, ageMs: number, extra: Partial<Row> = {}): Row {
    return {
      id,
      status: MarketplaceTransactionStatus.BUYER_RECEIVED,
      isCredit: false,
      updatedAt: new Date(now.getTime() - ageMs),
      offer: null,
      ...extra
    };
  }

  function buildService() {
    const prisma = { marketplaceTransaction: { findMany, findUnique } };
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
    closedAfter.clear();
    findMany.mockImplementation(async () => rows);
    findUnique.mockImplementation(async (args: { where: { id: string } }) => {
      const r = rows.find((x) => x.id === args.where.id);
      if (!r) return null;
      return {
        ...r,
        status: closedAfter.has(r.id)
          ? MarketplaceTransactionStatus.TRANSACTION_CLOSED
          : r.status
      };
    });
    // Le settle réel est mocké : la clé de verrou suffit à identifier le chemin.
    withLockResult.mockImplementation(async (key: string) => {
      const id = key.split(":")[1];
      closedAfter.add(id);
      return "done";
    });
  });

  it("rejoue le settle (même chemin que le retry admin) pour une tx standard bloquée", async () => {
    rows = [row("tx-std", 30 * MIN)];
    const res = await buildService().retryStuckSettlements(now);
    expect(withLockResult).toHaveBeenCalledWith(
      "settle:tx-std",
      expect.any(Function),
      SETTLEMENT_LOCK_TTL_MS
    );
    expect(res).toEqual({ attempted: 1, closed: 1, abandoned: 0 });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: MarketplaceTransactionStatus.BUYER_RECEIVED
        })
      })
    );
  });

  it("crédit : rejoue settle-credit à la réception, solde payé ou non (acompte versé)", async () => {
    rows = [
      row("tx-credit-wait", 30 * MIN, {
        isCredit: true,
        offer: {
          balanceAmount: new Prisma.Decimal(50_000),
          balancePaidDeclaredAt: null
        }
      }),
      row("tx-credit-paid", 30 * MIN, {
        isCredit: true,
        offer: {
          balanceAmount: new Prisma.Decimal(50_000),
          balancePaidDeclaredAt: new Date()
        }
      })
    ];
    const res = await buildService().retryStuckSettlements(now);
    expect(withLockResult).toHaveBeenCalledTimes(2);
    expect(withLockResult.mock.calls.map((c) => c[0])).toEqual([
      "settle-credit:tx-credit-wait",
      "settle-credit:tx-credit-paid"
    ]);
    expect(res.attempted).toBe(2);
  });

  it("plafond par passage", async () => {
    rows = Array.from({ length: STUCK_SETTLEMENT_MAX_PER_RUN + 3 }, (_, i) =>
      row(`tx-${i}`, 30 * MIN)
    );
    const res = await buildService().retryStuckSettlements(now);
    expect(res.attempted).toBe(STUCK_SETTLEMENT_MAX_PER_RUN);
    expect(withLockResult).toHaveBeenCalledTimes(STUCK_SETTLEMENT_MAX_PER_RUN);
  });

  it("au-delà de 7 jours : plus de reprise auto, comptée comme abandonnée", async () => {
    rows = [row("tx-old", STUCK_SETTLEMENT_MAX_AGE_MS + 60 * MIN)];
    const res = await buildService().retryStuckSettlements(now);
    expect(withLockResult).not.toHaveBeenCalled();
    expect(res).toEqual({ attempted: 0, closed: 0, abandoned: 1 });
  });

  it("une reprise en échec n'arrête pas les suivantes", async () => {
    rows = [row("tx-fail", 30 * MIN), row("tx-ok", 30 * MIN)];
    withLockResult.mockImplementationOnce(async () => {
      throw new Error("Versement vendeur mobile money indisponible");
    });
    const service = buildService();
    jest
      .spyOn(
        (service as unknown as { log: { warn: (m: string) => void } }).log,
        "warn"
      )
      .mockImplementation(() => undefined);
    const res = await service.retryStuckSettlements(now);
    expect(res.attempted).toBe(2);
    expect(res.closed).toBe(1);
  });

  it("Redis indisponible pendant la reprise : tx non clôturée, reste candidate", async () => {
    rows = [row("tx-redis", 30 * MIN)];
    withLockResult.mockResolvedValueOnce("unavailable");
    const service = buildService();
    jest
      .spyOn(
        (service as unknown as { log: { error: (m: string) => void } }).log,
        "error"
      )
      .mockImplementation(() => undefined);
    const res = await service.retryStuckSettlements(now);
    expect(res).toEqual({ attempted: 1, closed: 0, abandoned: 0 });
  });

  describe("onMarketplacePayoutCompleted (webhook payout)", () => {
    it("rejoue le settle si la tx attend son règlement", async () => {
      rows = [row("tx-wh", 2 * MIN)];
      await expect(
        buildService().onMarketplacePayoutCompleted("tx-wh")
      ).resolves.toBe(true);
      expect(withLockResult.mock.calls[0][0]).toBe("settle:tx-wh");
    });

    it("ignore une tx déjà clôturée / annulée", async () => {
      rows = [
        row("tx-closed", 2 * MIN, {
          status: MarketplaceTransactionStatus.TRANSACTION_CLOSED
        })
      ];
      await expect(
        buildService().onMarketplacePayoutCompleted("tx-closed")
      ).resolves.toBe(false);
      expect(withLockResult).not.toHaveBeenCalled();
    });
  });
});
