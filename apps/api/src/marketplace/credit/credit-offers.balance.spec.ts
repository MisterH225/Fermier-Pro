import { BadRequestException, ForbiddenException } from "@nestjs/common";
import {
  ListingStatus,
  MarketplaceTransactionStatus,
  OfferStatus,
  OfferType
} from "@prisma/client";
import { CreditOffersService } from "./credit-offers.service";

/**
 * Schéma crédit d'Harold (déc. 2026) : acompte payé sur la plateforme et
 * versé au vendeur au retrait, solde réglé en direct, impayé signalé par le
 * vendeur après l'échéance => acheteur bloqué, annonce vendue.
 */
describe("CreditOffersService — solde en direct et impayés", () => {
  const seller = { id: "seller-1" } as never;
  const buyer = { id: "buyer-1" } as never;
  const DAY = 86_400_000;

  let offer: Record<string, unknown>;
  let txStatus: MarketplaceTransactionStatus;
  let arbitrationRow: Record<string, unknown> | null;

  const offerUpdateMany = jest.fn();
  const arbitrationUpdateMany = jest.fn();
  const arbitrationCreate = jest.fn();
  const arbitrationUpdate = jest.fn();
  const listingUpdate = jest.fn();
  const settleCreditTransaction = jest.fn();
  const recordDefault = jest.fn();
  const recordOnTimePayment = jest.fn();
  const recordLatePayment = jest.fn();
  const sendToUser = jest.fn();

  function buildService() {
    const db = {
      marketplaceOffer: { updateMany: offerUpdateMany },
      marketplaceCreditArbitration: {
        updateMany: arbitrationUpdateMany,
        create: arbitrationCreate
      },
      marketplaceListing: { update: listingUpdate }
    };
    const prisma = {
      ...db,
      $transaction: jest.fn(async (fn: (d: typeof db) => Promise<unknown>) =>
        fn(db)
      ),
      marketplaceOffer: {
        ...db.marketplaceOffer,
        findFirst: jest.fn(async () => offer),
        findUnique: jest.fn(async () => offer)
      },
      marketplaceTransaction: {
        findUnique: jest.fn(async () => ({ id: "tx-1", status: txStatus }))
      },
      marketplaceCreditArbitration: {
        ...db.marketplaceCreditArbitration,
        findUnique: jest.fn(async () => arbitrationRow),
        update: arbitrationUpdate
      }
    };
    const service = new CreditOffersService(
      prisma as never,
      {} as never,
      { sendToUser } as never,
      { recordDefault, recordOnTimePayment, recordLatePayment } as never,
      {} as never,
      {} as never,
      { settleCreditTransaction } as never
    );
    jest
      .spyOn(service, "serializeOffer")
      .mockResolvedValue({ id: "offer-1" } as never);
    return service;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    txStatus = MarketplaceTransactionStatus.BUYER_RECEIVED;
    offer = {
      id: "offer-1",
      listingId: "listing-1",
      buyerUserId: "buyer-1",
      offerType: OfferType.credit,
      status: OfferStatus.balance_pending,
      balanceAmount: 60_000,
      balanceDueAt: new Date(Date.now() + 3 * DAY),
      balancePaidDeclaredAt: null,
      balancePaidAmount: null,
      balancePaymentMode: null,
      listing: { sellerUserId: "seller-1", currency: "XOF" }
    };
    arbitrationRow = null;
    offerUpdateMany.mockResolvedValue({ count: 1 });
    arbitrationUpdateMany.mockResolvedValue({ count: 0 });
    settleCreditTransaction.mockImplementation(async () => {
      txStatus = MarketplaceTransactionStatus.TRANSACTION_CLOSED;
    });
  });

  it("l'acheteur ne peut plus payer le solde sur la plateforme", async () => {
    await expect(
      buildService().initiateBalancePayment(buyer, "offer-1", {
        paymentMethod: "wallet"
      })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  describe("solde reçu en direct", () => {
    it("vendeur confirme à temps : offre close, annonce vendue, bon point acheteur", async () => {
      await buildService().confirmBalanceReceived(seller, "offer-1", true);
      expect(settleCreditTransaction).toHaveBeenCalledWith("tx-1");
      expect(offerUpdateMany.mock.calls[0][0].data).toMatchObject({
        status: OfferStatus.completed,
        balancePaymentMode: "direct",
        balancePaidAmount: 60_000
      });
      expect(listingUpdate.mock.calls[0][0].data.status).toBe(ListingStatus.sold);
      expect(recordOnTimePayment).toHaveBeenCalledWith("buyer-1");
      expect(recordLatePayment).not.toHaveBeenCalled();
    });

    it("confirmé pendant un arbitrage : paiement tardif", async () => {
      offer.status = OfferStatus.arbitration;
      await buildService().confirmBalanceReceived(seller, "offer-1", true);
      expect(arbitrationUpdateMany.mock.calls[0][0].data.resolution).toBe(
        "paid_late"
      );
      expect(recordLatePayment).toHaveBeenCalledWith("buyer-1");
    });

    it("double confirmation : aucun second effet sur la météo", async () => {
      offerUpdateMany.mockResolvedValue({ count: 0 });
      await buildService().confirmBalanceReceived(seller, "offer-1", true);
      expect(recordOnTimePayment).not.toHaveBeenCalled();
      expect(listingUpdate).not.toHaveBeenCalled();
    });
  });

  describe("impayé signalé par le vendeur", () => {
    it("avant l'échéance : refusé, rien ne change", async () => {
      await expect(
        buildService().confirmBalanceReceived(seller, "offer-1", false)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(recordDefault).not.toHaveBeenCalled();
      expect(settleCreditTransaction).not.toHaveBeenCalled();
    });

    it("après l'échéance : acompte versé, acheteur bloqué, annonce vendue (pas remise en vente)", async () => {
      offer.balanceDueAt = new Date(Date.now() - DAY);
      await buildService().confirmBalanceReceived(seller, "offer-1", false);
      expect(settleCreditTransaction).toHaveBeenCalledWith("tx-1");
      expect(offerUpdateMany.mock.calls[0][0].data.status).toBe(
        OfferStatus.cancelled
      );
      expect(arbitrationCreate.mock.calls[0][0].data.resolution).toBe(
        "defaulted"
      );
      expect(listingUpdate.mock.calls[0][0].data.status).toBe(ListingStatus.sold);
      expect(recordDefault).toHaveBeenCalledWith("buyer-1");
    });

    it("acompte non versable (animaux pas encore remis) : refusé, acheteur non bloqué", async () => {
      offer.balanceDueAt = new Date(Date.now() - DAY);
      txStatus = MarketplaceTransactionStatus.PAYMENT_HELD;
      settleCreditTransaction.mockResolvedValue(undefined);
      await expect(
        buildService().confirmBalanceReceived(seller, "offer-1", false)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(recordDefault).not.toHaveBeenCalled();
    });
  });

  describe("arbitrage", () => {
    beforeEach(() => {
      arbitrationRow = {
        id: "arb-1",
        offerId: "offer-1",
        sellerUserId: "seller-1",
        buyerUserId: "buyer-1",
        resolvedAt: null
      };
      offer.status = OfferStatus.arbitration;
      offer.balanceDueAt = new Date(Date.now() - 3 * DAY);
    });

    it("l'acheteur ne peut pas clore son propre arbitrage", async () => {
      for (const resolution of ["cancelled", "paid_late", "defaulted"] as const) {
        await expect(
          buildService().resolveArbitration(buyer, "arb-1", resolution)
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
      expect(arbitrationUpdate).not.toHaveBeenCalled();
      expect(recordDefault).not.toHaveBeenCalled();
    });

    it("vendeur : impayé => défaut enregistré via le même chemin", async () => {
      arbitrationUpdateMany.mockResolvedValue({ count: 1 });
      await buildService().resolveArbitration(seller, "arb-1", "defaulted");
      expect(arbitrationUpdateMany.mock.calls[0][0].data.resolution).toBe(
        "defaulted"
      );
      expect(arbitrationCreate).not.toHaveBeenCalled();
      expect(listingUpdate.mock.calls[0][0].data.status).toBe(ListingStatus.sold);
      expect(recordDefault).toHaveBeenCalledWith("buyer-1");
    });
  });
});
