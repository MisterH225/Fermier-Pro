import {
  ConflictException,
  ServiceUnavailableException
} from "@nestjs/common";
import {
  MarketplaceDeliveryDisputeStatus,
  MarketplaceFundMovementKind,
  MarketplacePaymentMethod,
  MarketplaceTransactionStatus
} from "@prisma/client";
import { MarketplaceTransactionService } from "./marketplace-transaction.service";
import { SETTLEMENT_LOCK_TTL_MS } from "./settlement-lock.util";

type Movement = { kind: MarketplaceFundMovementKind; amount: number };

/**
 * Résolution litige livraison — double remboursement, verrou, crédit.
 * Prisma simulé en mémoire (dispute + tx + mouvements) pour rejouer les courses.
 */
describe("MarketplaceTransactionService.resolveDeliveryDispute (sûreté fonds)", () => {
  let disputeStatus: MarketplaceDeliveryDisputeStatus;
  let txStatus: MarketplaceTransactionStatus;
  let movements: Movement[];
  let offer: {
    balancePaidAmount: number | null;
    balancePaidDeclaredAt: Date | null;
    balancePaymentMode?: string | null;
  } | null;
  let isCredit: boolean;
  let lockMode: "real" | "unavailable";
  const heldLocks = new Set<string>();

  const refundBuyer = jest.fn(
    async (_txId: string, _buyer: string, amount: number) => {
      // Laisse la main à l'event loop (simule l'appel prestataire).
      await new Promise((r) => setTimeout(r, 5));
      movements.push({ kind: MarketplaceFundMovementKind.REFUND_BUYER, amount });
    }
  );
  const releaseFundsToSeller = jest.fn(
    async (_txId: string, _seller: string, amount: number) => {
      movements.push({
        kind: MarketplaceFundMovementKind.RELEASE_TO_SELLER,
        amount
      });
    }
  );
  const collectCommission = jest.fn(async (_txId: string, amount: number) => {
    movements.push({ kind: MarketplaceFundMovementKind.COMMISSION, amount });
  });
  const withLockResult = jest.fn(
    async (key: string, fn: () => Promise<void>, _ttl?: number) => {
      if (lockMode === "unavailable") return "unavailable";
      if (heldLocks.has(key)) return "busy";
      heldLocks.add(key);
      try {
        await fn();
        return "done";
      } finally {
        heldLocks.delete(key);
      }
    }
  );
  const disputeUpdateMany = jest.fn();
  const txUpdateMany = jest.fn();
  const listingUpdate = jest.fn().mockResolvedValue({});
  const offerUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
  const sendToUser = jest.fn().mockResolvedValue(undefined);

  function txRow() {
    return {
      id: "tx-1",
      status: txStatus,
      isCredit,
      offerId: "offer-1",
      listingId: "listing-1",
      buyerUserId: "buyer-1",
      sellerUserId: "seller-1",
      blockedAmount: 100_000,
      commissionRate: 0.05,
      currency: "XOF",
      paymentProviderRef: "ref-1",
      paymentMethod: MarketplacePaymentMethod.wallet,
      buyerReceivedAt: null
    };
  }

  function buildService() {
    const db = {
      marketplaceDeliveryDispute: { updateMany: disputeUpdateMany },
      marketplaceTransaction: { updateMany: txUpdateMany },
      marketplaceListing: { update: listingUpdate },
      marketplaceOffer: { updateMany: offerUpdateMany }
    };
    const prisma = {
      marketplaceDeliveryDispute: {
        findUnique: jest.fn(async () => ({
          id: "dispute-1",
          status: disputeStatus,
          listingId: "listing-1",
          transaction: txRow(),
          listing: { id: "listing-1" }
        }))
      },
      marketplaceOffer: { findUnique: jest.fn(async () => offer) },
      marketplaceFundMovement: {
        findMany: jest.fn(async () =>
          movements.filter((m) =>
            (
              [
                MarketplaceFundMovementKind.REFUND_BUYER,
                MarketplaceFundMovementKind.RELEASE_TO_SELLER,
                MarketplaceFundMovementKind.COMMISSION
              ] as MarketplaceFundMovementKind[]
            ).includes(m.kind)
          )
        )
      },
      marketplaceListing: { update: listingUpdate },
      $transaction: jest.fn(async (fn: (d: typeof db) => Promise<void>) =>
        fn(db)
      )
    };
    return new MarketplaceTransactionService(
      prisma as never,
      { refundBuyer, releaseFundsToSeller, collectCommission } as never,
      { sendToUser } as never,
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
    heldLocks.clear();
    disputeStatus = MarketplaceDeliveryDisputeStatus.open;
    txStatus = MarketplaceTransactionStatus.DELIVERY_DISPUTED;
    movements = [];
    offer = null;
    isCredit = false;
    lockMode = "real";
    disputeUpdateMany.mockImplementation(
      async (args: {
        where: { status: MarketplaceDeliveryDisputeStatus };
        data: { status: MarketplaceDeliveryDisputeStatus };
      }) => {
        if (disputeStatus !== args.where.status) return { count: 0 };
        disputeStatus = args.data.status;
        return { count: 1 };
      }
    );
    txUpdateMany.mockImplementation(
      async (args: {
        where: { status: MarketplaceTransactionStatus };
        data: { status: MarketplaceTransactionStatus };
      }) => {
        if (txStatus !== args.where.status) return { count: 0 };
        txStatus = args.data.status;
        return { count: 1 };
      }
    );
  });

  const buyerWin = {
    outcome: MarketplaceDeliveryDisputeStatus.resolved_buyer
  } as never;

  it("acheteur gagnant : rembourse une fois, sous le verrou de règlement, transitions conditionnelles", async () => {
    const res = await buildService().resolveDeliveryDispute(
      "admin-1",
      "dispute-1",
      buyerWin
    );
    expect(res.ok).toBe(true);
    expect(withLockResult).toHaveBeenCalledWith(
      "settle:tx-1",
      expect.any(Function),
      SETTLEMENT_LOCK_TTL_MS
    );
    expect(refundBuyer).toHaveBeenCalledTimes(1);
    expect(refundBuyer.mock.calls[0][2]).toBe(100_000);
    expect(disputeUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "dispute-1",
          status: MarketplaceDeliveryDisputeStatus.open
        }
      })
    );
    expect(txUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "tx-1",
          status: MarketplaceTransactionStatus.DELIVERY_DISPUTED
        }
      })
    );
    expect(disputeStatus).toBe(MarketplaceDeliveryDisputeStatus.resolved_buyer);
    expect(txStatus).toBe(MarketplaceTransactionStatus.CANCELLED_BY_SELLER);
  });

  it("deux résolutions concurrentes : un seul remboursement, la 2e est refusée", async () => {
    const service = buildService();
    const results = await Promise.allSettled([
      service.resolveDeliveryDispute("admin-1", "dispute-1", buyerWin),
      service.resolveDeliveryDispute("admin-2", "dispute-1", {
        outcome: MarketplaceDeliveryDisputeStatus.resolved_split,
        buyerRefundPercent: 50
      } as never)
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as
      | PromiseRejectedResult
      | undefined;
    expect(rejected?.reason).toBeInstanceOf(ConflictException);
    expect(refundBuyer).toHaveBeenCalledTimes(1);
    expect(releaseFundsToSeller).not.toHaveBeenCalled();
  });

  it("litige résolu entre la lecture et le verrou : aucun versement", async () => {
    const service = buildService();
    await service.resolveDeliveryDispute("admin-1", "dispute-1", buyerWin);
    // 1re lecture (hors verrou) « stale » : encore open ; la relecture sous
    // verrou voit l'état réel (résolu) et refuse.
    const prismaFind = (
      service as unknown as {
        prisma: {
          marketplaceDeliveryDispute: { findUnique: jest.Mock };
        };
      }
    ).prisma.marketplaceDeliveryDispute.findUnique;
    prismaFind.mockImplementationOnce(async () => ({
      id: "dispute-1",
      status: MarketplaceDeliveryDisputeStatus.open,
      listingId: "listing-1",
      transaction: {
        ...txRow(),
        status: MarketplaceTransactionStatus.DELIVERY_DISPUTED
      },
      listing: { id: "listing-1" }
    }));
    await expect(
      service.resolveDeliveryDispute("admin-2", "dispute-1", buyerWin)
    ).rejects.toBeInstanceOf(ConflictException);
    expect(refundBuyer).toHaveBeenCalledTimes(1);
  });

  it("reprise : remboursement déjà journalisé (même montant) => pas de 2e remboursement", async () => {
    movements.push({
      kind: MarketplaceFundMovementKind.REFUND_BUYER,
      amount: 100_000
    });
    await buildService().resolveDeliveryDispute(
      "admin-1",
      "dispute-1",
      buyerWin
    );
    expect(refundBuyer).not.toHaveBeenCalled();
    expect(txStatus).toBe(MarketplaceTransactionStatus.CANCELLED_BY_SELLER);
  });

  it("mouvement existant incompatible (versement vendeur déjà fait) => Conflict, aucun remboursement", async () => {
    movements.push({
      kind: MarketplaceFundMovementKind.RELEASE_TO_SELLER,
      amount: 47_500
    });
    await expect(
      buildService().resolveDeliveryDispute("admin-1", "dispute-1", buyerWin)
    ).rejects.toBeInstanceOf(ConflictException);
    expect(refundBuyer).not.toHaveBeenCalled();
    expect(disputeStatus).toBe(MarketplaceDeliveryDisputeStatus.open);
  });

  it("Redis indisponible => 503, aucun mouvement", async () => {
    lockMode = "unavailable";
    await expect(
      buildService().resolveDeliveryDispute("admin-1", "dispute-1", buyerWin)
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(refundBuyer).not.toHaveBeenCalled();
    expect(disputeUpdateMany).not.toHaveBeenCalled();
  });

  it("vente à crédit : rembourse avance + solde déjà bloqué en escrow (verrou settle-credit)", async () => {
    isCredit = true;
    offer = {
      balancePaidAmount: 60_000,
      balancePaidDeclaredAt: new Date(),
      balancePaymentMode: "escrow"
    };
    await buildService().resolveDeliveryDispute(
      "admin-1",
      "dispute-1",
      buyerWin
    );
    expect(withLockResult.mock.calls[0][0]).toBe("settle-credit:tx-1");
    expect(refundBuyer).toHaveBeenCalledTimes(1);
    expect(refundBuyer.mock.calls[0][2]).toBe(160_000);
    // L'offre crédit ne reste pas en balance_pending (dette fantôme).
    expect(offerUpdateMany).toHaveBeenCalledTimes(1);
    expect(offerUpdateMany.mock.calls[0][0].where.id).toBe("offer-1");
    expect(offerUpdateMany.mock.calls[0][0].data).toEqual({
      status: "cancelled"
    });
  });

  it("vente à crédit sans solde payé : rembourse l'avance seule", async () => {
    isCredit = true;
    offer = { balancePaidAmount: null, balancePaidDeclaredAt: null };
    await buildService().resolveDeliveryDispute(
      "admin-1",
      "dispute-1",
      buyerWin
    );
    expect(refundBuyer.mock.calls[0][2]).toBe(100_000);
  });

  it("partage crédit : calcule sur le total détenu, chaque mouvement une seule fois", async () => {
    isCredit = true;
    offer = {
      balancePaidAmount: 100_000,
      balancePaidDeclaredAt: new Date(),
      balancePaymentMode: "escrow"
    };
    const service = buildService();
    const res = (await service.resolveDeliveryDispute("admin-1", "dispute-1", {
      outcome: MarketplaceDeliveryDisputeStatus.resolved_split,
      buyerRefundPercent: 40
    } as never)) as { buyerRefund: number; sellerNet: number };
    // held 200_000 → refund 80_000 ; gross 120_000 ; commission 6_000
    expect(res.buyerRefund).toBe(80_000);
    expect(res.sellerNet).toBe(114_000);
    expect(refundBuyer).toHaveBeenCalledTimes(1);
    expect(releaseFundsToSeller).toHaveBeenCalledTimes(1);
    expect(collectCommission).toHaveBeenCalledWith("tx-1", 6_000, "XOF");
    expect(disputeStatus).toBe(MarketplaceDeliveryDisputeStatus.resolved_split);
    expect(offerUpdateMany).toHaveBeenCalledTimes(1);
  });
});
