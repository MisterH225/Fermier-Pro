import {
  MarketplaceFundMovementKind,
  MarketplacePaymentMethod,
  Prisma
} from "@prisma/client";
import { EscrowService } from "./escrow.service";
import { fundMovementIdempotencyKey } from "./fund-movement-idempotency.util";

function p2002(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test"
  });
}

describe("fundMovementIdempotencyKey", () => {
  it("mouvements uniques : une clé par (tx, kind), indépendante du montant / ref", () => {
    expect(
      fundMovementIdempotencyKey(
        { transactionId: "tx-1" },
        MarketplaceFundMovementKind.REFUND_BUYER,
        "ref-a"
      )
    ).toBe("tx:tx-1:REFUND_BUYER");
    expect(
      fundMovementIdempotencyKey(
        { transactionId: "tx-1" },
        MarketplaceFundMovementKind.RELEASE_TO_SELLER,
        null
      )
    ).toBe("tx:tx-1:RELEASE_TO_SELLER");
    expect(
      fundMovementIdempotencyKey(
        { compositionOrderId: "co-1" },
        MarketplaceFundMovementKind.RELEASE_TO_SELLER,
        null
      )
    ).toBe("composition:co-1:RELEASE_TO_SELLER");
  });

  it("HOLD : plusieurs par tx (avance + solde crédit) → clé par référence", () => {
    const advance = fundMovementIdempotencyKey(
      { transactionId: "tx-1" },
      MarketplaceFundMovementKind.HOLD,
      "pay-advance"
    );
    const balance = fundMovementIdempotencyKey(
      { transactionId: "tx-1" },
      MarketplaceFundMovementKind.HOLD,
      "pay-balance"
    );
    expect(advance).not.toBe(balance);
    expect(
      fundMovementIdempotencyKey(
        { transactionId: "tx-1" },
        MarketplaceFundMovementKind.HOLD,
        null
      )
    ).toBeNull();
  });
});

describe("EscrowService — journalisation idempotente des mouvements", () => {
  const create = jest.fn();
  const findUnique = jest.fn();
  const creditRefund = jest.fn();
  const creditEscrowRelease = jest.fn();

  function buildService() {
    return new EscrowService(
      { marketplaceFundMovement: { create, findUnique } } as never,
      {
        creditRefund,
        creditEscrowRelease,
        walletProviderRef: (id: string) => `wallet:${id}`
      } as never,
      {} as never,
      {} as never
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    creditRefund.mockResolvedValue({ id: "entry-1" });
    creditEscrowRelease.mockResolvedValue({ id: "entry-2" });
    create.mockResolvedValue({});
  });

  it("renseigne idempotencyKey à l'insertion", async () => {
    await buildService().refundBuyer(
      "tx-1",
      "buyer-1",
      10_000,
      "XOF",
      null,
      MarketplacePaymentMethod.wallet
    );
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        transactionId: "tx-1",
        kind: MarketplaceFundMovementKind.REFUND_BUYER,
        idempotencyKey: "tx:tx-1:REFUND_BUYER"
      })
    });
  });

  it("course : conflit unique avec le même montant → no-op (pas de double ligne, pas d'erreur)", async () => {
    create.mockRejectedValueOnce(p2002());
    findUnique.mockResolvedValue({ amount: new Prisma.Decimal(95_000) });
    const service = buildService();
    const warn = jest
      .spyOn(
        (service as unknown as { log: { warn: (m: string) => void } }).log,
        "warn"
      )
      .mockImplementation(() => undefined);
    await expect(
      service.releaseFundsToSeller(
        "tx-1",
        "seller-1",
        95_000,
        "XOF",
        MarketplacePaymentMethod.wallet
      )
    ).resolves.toBeUndefined();
    expect(findUnique).toHaveBeenCalledWith({
      where: { idempotencyKey: "tx:tx-1:RELEASE_TO_SELLER" },
      select: { amount: true }
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("idempotent"));
  });

  it("conflit unique avec un montant différent → log.error (anomalie), pas de throw", async () => {
    create.mockRejectedValueOnce(p2002());
    findUnique.mockResolvedValue({ amount: new Prisma.Decimal(50_000) });
    const service = buildService();
    const error = jest
      .spyOn(
        (service as unknown as { log: { error: (m: string) => void } }).log,
        "error"
      )
      .mockImplementation(() => undefined);
    await expect(
      service.refundBuyer(
        "tx-1",
        "buyer-1",
        80_000,
        "XOF",
        null,
        MarketplacePaymentMethod.wallet
      )
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("possible double mouvement")
    );
  });

  it("autre erreur Prisma : propagée", async () => {
    create.mockRejectedValueOnce(new Error("connexion perdue"));
    await expect(
      buildService().collectCommission("tx-1", 5_000, "XOF")
    ).rejects.toThrow("connexion perdue");
  });
});
