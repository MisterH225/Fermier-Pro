import {
  ConflictException,
  ServiceUnavailableException
} from "@nestjs/common";
import {
  MarketplaceFundMovementKind,
  MarketplacePaymentMethod,
  MarketplaceTransactionStatus
} from "@prisma/client";
import { MarketplaceTransactionService } from "./marketplace-transaction.service";

type Movement = { kind: MarketplaceFundMovementKind; amount: number };

/**
 * Annulations (acheteur / vendeur) et webhooks d'échec / solde crédit.
 * Prisma simulé en mémoire pour rejouer les courses et les reprises.
 */
describe("MarketplaceTransactionService — annulations et webhooks (sûreté fonds)", () => {
  let txStatus: MarketplaceTransactionStatus;
  let isCredit: boolean;
  let paymentProviderRef: string | null;
  let movements: Movement[];
  let offer: {
    balancePaidAmount: number | null;
    balancePaidDeclaredAt: Date | null;
    balancePaymentMode?: string | null;
  } | null;
  let lockMode: "real" | "unavailable";
  const heldLocks = new Set<string>();

  const refundBuyer = jest.fn(
    async (_txId: string, _buyer: string, amount: number) => {
      await new Promise((r) => setTimeout(r, 5));
      movements.push({ kind: MarketplaceFundMovementKind.REFUND_BUYER, amount });
    }
  );
  const withLockResult = jest.fn(
    async (key: string, fn: () => Promise<void>) => {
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
  const txUpdateMany = jest.fn(
    async (args: {
      where: { status?: { in?: MarketplaceTransactionStatus[] } | MarketplaceTransactionStatus };
      data: { status?: MarketplaceTransactionStatus };
    }) => {
      const st = args.where.status;
      const ok =
        st == null ||
        (typeof st === "string" ? st === txStatus : (st.in ?? []).includes(txStatus));
      if (!ok) return { count: 0 };
      if (args.data.status) txStatus = args.data.status;
      return { count: 1 };
    }
  );
  const confirmBalanceFromWebhook = jest.fn(async () => false);
  const failBalanceFromWebhook = jest.fn(async () => false);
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
      paymentProviderRef,
      paymentMethod: MarketplacePaymentMethod.wallet
    };
  }

  function buildService() {
    const prisma = {
      marketplaceTransaction: {
        findUnique: jest.fn(async () => txRow()),
        findFirst: jest.fn(async () => txRow()),
        findMany: jest.fn(async () => [txRow()]),
        updateMany: txUpdateMany
      },
      marketplaceOffer: {
        findUnique: jest.fn(async () => offer),
        update: jest.fn(async () => ({})),
        findFirst: jest.fn(async () => null)
      },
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
      marketplaceListing: {
        findFirst: jest.fn(async () => ({ id: "listing-1", sellerUserId: "seller-1" })),
        findUnique: jest.fn(async () => ({ title: "Lot porcs" })),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 1 }))
      },
      user: { update: jest.fn(async () => ({})) }
    };
    return new MarketplaceTransactionService(
      prisma as never,
      { refundBuyer } as never,
      { sendToUser } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { confirmBalanceFromWebhook, failBalanceFromWebhook } as never,
      { withLockResult } as never
    );
  }

  const buyer = { id: "buyer-1" } as never;
  const seller = { id: "seller-1" } as never;

  beforeEach(() => {
    jest.clearAllMocks();
    heldLocks.clear();
    txStatus = MarketplaceTransactionStatus.PAYMENT_HELD;
    isCredit = false;
    paymentProviderRef = "ref-advance";
    movements = [];
    offer = null;
    lockMode = "real";
    confirmBalanceFromWebhook.mockResolvedValue(false);
    failBalanceFromWebhook.mockResolvedValue(false);
  });

  describe("annulation acheteur", () => {
    it("rembourse une fois, sous le verrou de règlement", async () => {
      await buildService().cancelByBuyer(buyer, "tx-1");
      expect(withLockResult.mock.calls[0][0]).toBe("settle:tx-1");
      expect(refundBuyer).toHaveBeenCalledTimes(1);
      expect(refundBuyer.mock.calls[0][2]).toBe(100_000);
      expect(txStatus).toBe(MarketplaceTransactionStatus.CANCELLED_BY_BUYER);
    });

    it("vente à crédit : rembourse avance + solde déjà bloqué", async () => {
      isCredit = true;
      offer = {
        balancePaidAmount: 60_000,
        balancePaidDeclaredAt: new Date(),
        balancePaymentMode: "escrow"
      };
      await buildService().cancelByBuyer(buyer, "tx-1");
      expect(withLockResult.mock.calls[0][0]).toBe("settle-credit:tx-1");
      expect(refundBuyer.mock.calls[0][2]).toBe(160_000);
    });

    it("deux annulations concurrentes : un seul remboursement", async () => {
      const service = buildService();
      const results = await Promise.allSettled([
        service.cancelByBuyer(buyer, "tx-1"),
        service.cancelByBuyer(buyer, "tx-1")
      ]);
      expect(refundBuyer).toHaveBeenCalledTimes(1);
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
      const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(rejected.reason).toBeInstanceOf(ConflictException);
    });

    it("reprise : remboursement déjà journalisé (même montant) => pas de 2e remboursement", async () => {
      movements = [{ kind: MarketplaceFundMovementKind.REFUND_BUYER, amount: 100_000 }];
      await buildService().cancelByBuyer(buyer, "tx-1");
      expect(refundBuyer).not.toHaveBeenCalled();
      expect(txStatus).toBe(MarketplaceTransactionStatus.CANCELLED_BY_BUYER);
    });

    it("fonds déjà versés au vendeur => Conflict, aucun remboursement", async () => {
      movements = [
        { kind: MarketplaceFundMovementKind.RELEASE_TO_SELLER, amount: 95_000 }
      ];
      await expect(buildService().cancelByBuyer(buyer, "tx-1")).rejects.toBeInstanceOf(
        ConflictException
      );
      expect(refundBuyer).not.toHaveBeenCalled();
      expect(txStatus).toBe(MarketplaceTransactionStatus.PAYMENT_HELD);
    });

    it("Redis indisponible => 503, aucun remboursement", async () => {
      lockMode = "unavailable";
      await expect(buildService().cancelByBuyer(buyer, "tx-1")).rejects.toBeInstanceOf(
        ServiceUnavailableException
      );
      expect(refundBuyer).not.toHaveBeenCalled();
    });
  });

  describe("annulation vendeur", () => {
    it("vente à crédit : rembourse avance + solde, sous le verrou", async () => {
      isCredit = true;
      offer = {
        balancePaidAmount: 40_000,
        balancePaidDeclaredAt: new Date(),
        balancePaymentMode: "escrow"
      };
      const res = await buildService().cancelBySeller(seller, "listing-1");
      expect(res.cancelled).toBe(1);
      expect(withLockResult.mock.calls[0][0]).toBe("settle-credit:tx-1");
      expect(refundBuyer).toHaveBeenCalledTimes(1);
      expect(refundBuyer.mock.calls[0][2]).toBe(140_000);
      expect(txStatus).toBe(MarketplaceTransactionStatus.CANCELLED_BY_SELLER);
      expect(sendToUser.mock.calls[0][2]).toContain("140");
    });
  });

  describe("webhook d'échec de paiement", () => {
    beforeEach(() => {
      txStatus = MarketplaceTransactionStatus.PAYMENT_PENDING;
    });

    it("référence du paiement en cours => PAYMENT_FAILED", async () => {
      await buildService().failPaymentFromWebhook("tx-1", "ref-advance");
      expect(txStatus).toBe(MarketplaceTransactionStatus.PAYMENT_FAILED);
    });

    it("ancienne référence (checkout relancé) => ignoré", async () => {
      const res = await buildService().failPaymentFromWebhook("tx-1", "ref-old");
      expect(res).toEqual({ ok: true, ignored: true });
      expect(txUpdateMany).not.toHaveBeenCalled();
      expect(txStatus).toBe(MarketplaceTransactionStatus.PAYMENT_PENDING);
    });

    it("échec du solde crédit => routé vers l'offre, transaction intacte", async () => {
      isCredit = true;
      txStatus = MarketplaceTransactionStatus.WEIGHT_VALIDATED;
      failBalanceFromWebhook.mockResolvedValue(true);
      const res = await buildService().failPaymentFromWebhook("tx-1", "ref-balance");
      expect(res).toEqual({ ok: true, balance: true });
      expect(failBalanceFromWebhook).toHaveBeenCalledWith("tx-1", "ref-balance");
      expect(txUpdateMany).not.toHaveBeenCalled();
    });
  });

  describe("webhook de succès — solde crédit", () => {
    it("référence différente de l'avance sur une vente à crédit => solde confirmé", async () => {
      isCredit = true;
      txStatus = MarketplaceTransactionStatus.WEIGHT_VALIDATED;
      confirmBalanceFromWebhook.mockResolvedValue(true);
      const res = await buildService().confirmPaymentFromWebhook(
        "tx-1",
        "ref-balance",
        60_000,
        "XOF"
      );
      expect(res).toEqual({ ok: true, balance: true });
      expect(confirmBalanceFromWebhook).toHaveBeenCalledWith(
        "tx-1",
        "ref-balance",
        60_000,
        "XOF"
      );
    });

    it("vente comptant : pas de routage solde", async () => {
      txStatus = MarketplaceTransactionStatus.PAYMENT_HELD;
      await buildService().confirmPaymentFromWebhook("tx-1", "ref-advance");
      expect(confirmBalanceFromWebhook).not.toHaveBeenCalled();
    });
  });

  describe("vente à crédit — schéma acompte versé au retrait, solde en direct", () => {
    function creditSettleService(offerRow: {
      balanceAmount: number;
      balancePaidAmount: number | null;
      balancePaidDeclaredAt: Date | null;
      balancePaymentMode: string | null;
    }) {
      const releaseFundsToSeller = jest.fn().mockResolvedValue(undefined);
      const collectCommission = jest.fn().mockResolvedValue(undefined);
      const closeUpdate = jest.fn().mockResolvedValue({ count: 1 });
      const prisma = {
        marketplaceTransaction: {
          findUnique: jest.fn(async () => ({
            ...txRow(),
            isCredit: true,
            status: MarketplaceTransactionStatus.WEIGHT_VALIDATED,
            blockedAmount: 40_000,
            finalAmount: 100_000,
            commissionRate: 0.05,
            sellerCommissionRate: 0,
            buyerPaysCommission: false,
            listing: {},
            offer: offerRow
          })),
          findUniqueOrThrow: jest.fn(async () => ({
            status: MarketplaceTransactionStatus.TRANSACTION_CLOSED,
            isCredit: true
          })),
          updateMany: closeUpdate
        },
        marketplaceFundMovement: {
          findMany: jest.fn(async () => []),
          findFirst: jest.fn(async () => null)
        }
      };
      const service = new MarketplaceTransactionService(
        prisma as never,
        { releaseFundsToSeller, refundBuyer, collectCommission } as never,
        { sendToUser } as never,
        {} as never,
        { record: jest.fn().mockResolvedValue(undefined) } as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        { withLockResult } as never
      );
      jest
        .spyOn(
          service as unknown as {
            finalizeSettlementSideEffects: () => Promise<void>;
          },
          "finalizeSettlementSideEffects"
        )
        .mockResolvedValue(undefined);
      return { service, releaseFundsToSeller, collectCommission, closeUpdate };
    }

    it("solde réglé en direct, pas encore payé : seul l'acompte est versé, moins la commission", async () => {
      const { service, releaseFundsToSeller, collectCommission, closeUpdate } =
        creditSettleService({
          balanceAmount: 60_000,
          balancePaidAmount: null,
          balancePaidDeclaredAt: null,
          balancePaymentMode: null
        });
      await service.settleCreditTransaction("tx-1");
      expect(releaseFundsToSeller).toHaveBeenCalledTimes(1);
      expect(releaseFundsToSeller.mock.calls[0][2]).toBe(38_000);
      expect(collectCommission.mock.calls[0][1]).toBe(2_000);
      expect(refundBuyer).not.toHaveBeenCalled();
      expect(closeUpdate).toHaveBeenCalledTimes(1);
    });

    it("solde confirmé reçu en direct : non détenu, jamais versé par la plateforme", async () => {
      const { service, releaseFundsToSeller } = creditSettleService({
        balanceAmount: 60_000,
        balancePaidAmount: 60_000,
        balancePaidDeclaredAt: new Date(),
        balancePaymentMode: "direct"
      });
      await service.settleCreditTransaction("tx-1");
      expect(releaseFundsToSeller.mock.calls[0][2]).toBe(38_000);
    });

    it("ancien solde payé en escrow : acompte + solde versés, commission sur l'acompte seul", async () => {
      const { service, releaseFundsToSeller, collectCommission } =
        creditSettleService({
          balanceAmount: 60_000,
          balancePaidAmount: 60_000,
          balancePaidDeclaredAt: new Date(),
          balancePaymentMode: "escrow"
        });
      await service.settleCreditTransaction("tx-1");
      expect(releaseFundsToSeller.mock.calls[0][2]).toBe(98_000);
      expect(collectCommission.mock.calls[0][1]).toBe(2_000);
    });

    it("retry admin sur crédit impayé : jamais plus que l'acompte détenu", async () => {
      const { service, releaseFundsToSeller } = creditSettleService({
        balanceAmount: 60_000,
        balancePaidAmount: null,
        balancePaidDeclaredAt: null,
        balancePaymentMode: null
      });
      await service.retrySettlementForAdmin("admin-1", "tx-1");
      expect(releaseFundsToSeller).toHaveBeenCalledTimes(1);
      expect(releaseFundsToSeller.mock.calls[0][2]).toBeLessThanOrEqual(40_000);
    });
  });
});
