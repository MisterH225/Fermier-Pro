import { BadRequestException, ForbiddenException } from "@nestjs/common";
import {
  BuyerCreditScore,
  MarketplaceCreditArbitrationResolution,
  MarketplaceCreditDefaultReview,
  OfferStatus,
  Prisma
} from "@prisma/client";
import {
  contestDeadline,
  creditDefaultStatus,
  CreditDefaultsService,
  isDefaultReminderDue
} from "./credit-defaults.service";
import { BUYER_SUSPENDED_CODE, CreditScoreService } from "./credit-score.service";

const DAY = 86_400_000;

describe("creditDefaultStatus / délais", () => {
  const base = { liftedAt: null, reviewOutcome: null, contestedAt: null };

  it("ordonne levée > revue > contestation > actif", () => {
    expect(creditDefaultStatus(base)).toBe("active");
    expect(creditDefaultStatus({ ...base, contestedAt: new Date() })).toBe(
      "contested"
    );
    expect(
      creditDefaultStatus({
        ...base,
        contestedAt: new Date(),
        reviewOutcome: MarketplaceCreditDefaultReview.upheld
      })
    ).toBe("upheld");
    expect(
      creditDefaultStatus({
        ...base,
        reviewOutcome: MarketplaceCreditDefaultReview.overturned
      })
    ).toBe("overturned");
    expect(
      creditDefaultStatus({
        ...base,
        liftedAt: new Date(),
        reviewOutcome: MarketplaceCreditDefaultReview.upheld
      })
    ).toBe("lifted");
  });

  it("délai de contestation de 14 jours", () => {
    const d = new Date("2026-12-01T00:00:00Z");
    expect(contestDeadline(d)?.toISOString()).toBe("2026-12-15T00:00:00.000Z");
    expect(contestDeadline(null)).toBeNull();
  });

  describe("isDefaultReminderDue", () => {
    const now = new Date("2026-12-20T08:00:00Z");
    const row = {
      resolvedAt: new Date(now.getTime() - 3 * DAY),
      lastReminderAt: null,
      liftedAt: null,
      contestedAt: null,
      reviewedAt: null,
      reviewOutcome: null
    };

    it("relance tous les 3 jours", () => {
      expect(isDefaultReminderDue(row, now)).toBe(true);
      expect(
        isDefaultReminderDue(
          { ...row, lastReminderAt: new Date(now.getTime() - 2 * DAY) },
          now
        )
      ).toBe(false);
    });

    it("pas de relance pendant une contestation en attente", () => {
      expect(isDefaultReminderDue({ ...row, contestedAt: now }, now)).toBe(false);
      expect(
        isDefaultReminderDue(
          {
            ...row,
            contestedAt: now,
            reviewedAt: now,
            reviewOutcome: MarketplaceCreditDefaultReview.upheld
          },
          now
        )
      ).toBe(true);
    });

    it("pas de relance après levée, annulation ou 30 jours", () => {
      expect(isDefaultReminderDue({ ...row, liftedAt: now }, now)).toBe(false);
      expect(
        isDefaultReminderDue(
          { ...row, reviewOutcome: MarketplaceCreditDefaultReview.overturned },
          now
        )
      ).toBe(false);
      expect(
        isDefaultReminderDue(
          { ...row, resolvedAt: new Date(now.getTime() - 31 * DAY) },
          now
        )
      ).toBe(false);
    });
  });
});

describe("CreditDefaultsService", () => {
  const buyer = { id: "buyer-1" } as never;
  const seller = { id: "seller-1" } as never;
  const admin = { id: "admin-1" } as never;

  let row: Record<string, unknown>;
  const arbitrationUpdateMany = jest.fn();
  const offerFindUnique = jest.fn();
  const offerUpdate = jest.fn();
  const recordDefaultCleared = jest.fn();
  const refreshBuyerSuspension = jest.fn();
  const sendToUser = jest.fn();
  const record = jest.fn();
  let service: CreditDefaultsService;

  beforeEach(() => {
    jest.clearAllMocks();
    row = {
      id: "arb-1",
      offerId: "offer-1",
      listingId: "listing-1",
      buyerUserId: "buyer-1",
      sellerUserId: "seller-1",
      balanceAmount: new Prisma.Decimal(40000),
      resolvedAt: new Date(Date.now() - 2 * DAY),
      resolution: MarketplaceCreditArbitrationResolution.defaulted,
      notes: null,
      contestedAt: null,
      contestReason: null,
      reviewedAt: null,
      reviewedByUserId: null,
      reviewOutcome: null,
      reviewNotes: null,
      liftedAt: null,
      lastReminderAt: null,
      listing: { title: "Porc 80 kg", currency: "XAF" },
      buyer: { id: "buyer-1", fullName: "Acheteur" },
      seller: { id: "seller-1", fullName: "Vendeur" }
    };
    arbitrationUpdateMany.mockResolvedValue({ count: 1 });
    offerFindUnique.mockResolvedValue({
      status: OfferStatus.cancelled,
      balanceAmount: new Prisma.Decimal(40000),
      balancePaidAmount: null,
      balancePaymentMode: null,
      balancePaidDeclaredAt: null
    });
    recordDefaultCleared.mockResolvedValue({ blocked: false });
    const db = {
      marketplaceCreditArbitration: {
        findUnique: jest.fn(async () => row),
        updateMany: arbitrationUpdateMany
      },
      marketplaceOffer: { findUnique: offerFindUnique, update: offerUpdate }
    };
    const prisma = {
      ...db,
      $transaction: jest.fn(async (fn: (d: typeof db) => unknown) => fn(db))
    };
    service = new CreditDefaultsService(
      prisma as never,
      { sendToUser } as never,
      { recordDefaultCleared, refreshBuyerSuspension } as never,
      { record } as never
    );
  });

  describe("contest", () => {
    it("enregistre la contestation et prévient le vendeur", async () => {
      await service.contest(buyer, "arb-1", "J'ai payé en espèces le 10 décembre");
      expect(arbitrationUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: "arb-1", contestedAt: null }),
          data: expect.objectContaining({
            contestReason: "J'ai payé en espèces le 10 décembre"
          })
        })
      );
      expect(sendToUser).toHaveBeenCalledWith(
        "seller-1",
        expect.any(String),
        expect.any(String),
        expect.objectContaining({ type: "marketplace_credit_default_contested" })
      );
    });

    it("refuse un autre utilisateur, une 2e contestation, un délai dépassé, un motif court", async () => {
      await expect(
        service.contest(seller, "arb-1", "motif suffisamment long")
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.contest(buyer, "arb-1", "court")).rejects.toBeInstanceOf(
        BadRequestException
      );
      row.contestedAt = new Date();
      await expect(
        service.contest(buyer, "arb-1", "motif suffisamment long")
      ).rejects.toBeInstanceOf(BadRequestException);
      row.contestedAt = null;
      row.resolvedAt = new Date(Date.now() - 15 * DAY);
      await expect(
        service.contest(buyer, "arb-1", "motif suffisamment long")
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(arbitrationUpdateMany).not.toHaveBeenCalled();
    });
  });

  describe("lift", () => {
    it("le vendeur lève l'impayé : offre close, payé en retard, suspension recalculée", async () => {
      await service.lift(seller, "arb-1", "reçu en espèces");
      expect(offerUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "offer-1" },
          data: expect.objectContaining({
            status: OfferStatus.completed,
            balancePaymentMode: "direct"
          })
        })
      );
      expect(recordDefaultCleared).toHaveBeenCalledWith("buyer-1", {
        asLatePayment: true
      });
      expect(sendToUser).toHaveBeenCalledWith(
        "buyer-1",
        "✅ Impayé levé",
        expect.stringContaining("de nouveau ouverts"),
        expect.anything()
      );
    });

    it("seul le vendeur peut lever, une seule fois", async () => {
      await expect(service.lift(buyer, "arb-1")).rejects.toBeInstanceOf(
        ForbiddenException
      );
      row.liftedAt = new Date();
      await expect(service.lift(seller, "arb-1")).rejects.toBeInstanceOf(
        BadRequestException
      );
      expect(recordDefaultCleared).not.toHaveBeenCalled();
    });

    it("ne re-décompte pas si une levée concurrente a gagné", async () => {
      arbitrationUpdateMany.mockResolvedValue({ count: 0 });
      await service.lift(seller, "arb-1");
      expect(recordDefaultCleared).not.toHaveBeenCalled();
      expect(offerUpdate).not.toHaveBeenCalled();
    });
  });

  describe("adminReview", () => {
    beforeEach(() => {
      row.contestedAt = new Date();
      row.contestReason = "J'ai déjà payé";
    });

    it("annulé : l'impayé ne compte plus et l'offre est close", async () => {
      await service.adminReview(
        admin,
        "arb-1",
        MarketplaceCreditDefaultReview.overturned,
        "Reçu de paiement fourni"
      );
      expect(arbitrationUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reviewOutcome: MarketplaceCreditDefaultReview.overturned,
            reviewedByUserId: "admin-1"
          })
        })
      );
      expect(offerUpdate).toHaveBeenCalled();
      expect(recordDefaultCleared).toHaveBeenCalledWith("buyer-1", {
        asLatePayment: false
      });
      expect(refreshBuyerSuspension).not.toHaveBeenCalled();
    });

    it("maintenu : l'acheteur reste suspendu", async () => {
      await service.adminReview(admin, "arb-1", MarketplaceCreditDefaultReview.upheld);
      expect(recordDefaultCleared).not.toHaveBeenCalled();
      expect(offerUpdate).not.toHaveBeenCalled();
      expect(refreshBuyerSuspension).toHaveBeenCalledWith("buyer-1");
    });

    it("refuse un impayé non contesté ou déjà examiné", async () => {
      row.contestedAt = null;
      await expect(
        service.adminReview(admin, "arb-1", MarketplaceCreditDefaultReview.upheld)
      ).rejects.toBeInstanceOf(BadRequestException);
      row.contestedAt = new Date();
      row.reviewedAt = new Date();
      await expect(
        service.adminReview(admin, "arb-1", MarketplaceCreditDefaultReview.upheld)
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe("CreditScoreService — suspension des achats", () => {
  let profile: Record<string, unknown>;
  let activeDefaults: number;
  const update = jest.fn();
  let svc: CreditScoreService;

  beforeEach(() => {
    jest.clearAllMocks();
    activeDefaults = 0;
    profile = {
      userId: "buyer-1",
      creditScore: BuyerCreditScore.risque,
      creditBlocked: true,
      creditTransactionsCount: 4,
      creditOnTimeCount: 3,
      creditLateCount: 0,
      creditDefaultCount: 2
    };
    update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      profile = { ...profile, ...data };
      return profile;
    });
    svc = new CreditScoreService({
      buyerProfile: { upsert: jest.fn(async () => profile), update },
      marketplaceCreditArbitration: { count: jest.fn(async () => activeDefaults) }
    } as never);
  });

  it("bloque l'achat avec un code dédié tant qu'un impayé est actif", async () => {
    activeDefaults = 1;
    await expect(svc.assertBuyerNotSuspended("buyer-1")).rejects.toMatchObject({
      response: { code: BUYER_SUSPENDED_CODE }
    });
    activeDefaults = 0;
    await expect(svc.assertBuyerNotSuspended("buyer-1")).resolves.toBeUndefined();
  });

  it("une levée ne débloque pas un acheteur qui a encore un autre impayé", async () => {
    activeDefaults = 1;
    const view = await svc.recordDefaultCleared("buyer-1", { asLatePayment: true });
    expect(view.blocked).toBe(true);
    expect(profile.creditDefaultCount).toBe(1);
    expect(profile.creditScore).toBe(BuyerCreditScore.risque);
  });

  it("dernier impayé levé : débloqué, score recalculé", async () => {
    profile.creditDefaultCount = 1;
    activeDefaults = 0;
    const view = await svc.recordDefaultCleared("buyer-1", { asLatePayment: true });
    expect(view.blocked).toBe(false);
    expect(profile.creditLateCount).toBe(1);
    expect(profile.creditScore).toBe(BuyerCreditScore.bon);
  });

  it("un paiement à l'heure ne lève pas un impayé encore actif", async () => {
    activeDefaults = 1;
    const view = await svc.recordOnTimePayment("buyer-1");
    expect(view.blocked).toBe(true);
    expect(profile.creditScore).toBe(BuyerCreditScore.risque);
  });
});
