import { currencyDisplayLabel } from "@fermier/types";
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  forwardRef
} from "@nestjs/common";
import type { User } from "@prisma/client";
import {
  AnimalOrigin,
  ListingStatus,
  MarketplaceDeliveryDisputeStatus,
  MarketplaceFundMovementKind,
  MarketplacePaymentMethod,
  MarketplacePriceType,
  MarketplaceReceiptCondition,
  MarketplaceShipmentMethod,
  MarketplaceTransactionStatus,
  OfferStatus,
  LivestockExitKind,
  OfferType,
  Prisma,
  WeightValidatedBy
} from "@prisma/client";
import { AUDIT_ACTION } from "../../common/audit.constants";
import { AuditService } from "../../common/audit.service";
import {
  escrowDeadlineAt,
  escrowTimeoutOutcomeKey
} from "../../common/deadline-outcome";
import {
  DistributedLockService,
  type LockRunOutcome
} from "../../common/distributed-lock.service";
import { FarmAccessService } from "../../common/farm-access.service";
import { capturePaymentError } from "../../common/sentry-payment.util";
import { PrismaService } from "../../prisma/prisma.service";
import type { ResolveDeliveryDisputeDto } from "../dto/resolve-delivery-dispute.dto";
import { PlatformSettingsService } from "../../platform-settings/platform-settings.service";
import { PushNotificationsService } from "../../push-notifications/push-notifications.service";
import { BuyerProfileDetectorService } from "../buyer-profile-detector.service";
import { CreditOffersService } from "../credit/credit-offers.service";
import { ListingsService } from "../listings.service";
import { ReceiptService } from "../receipts/receipt.service";
import { EscrowService } from "./escrow.service";
import {
  ACTIVE_ESCROW_STATUSES,
  CANCELLABLE_BY_BUYER,
  CANCELLABLE_BY_SELLER,
  agreedTermsFromOffer,
  calculateAgreedDealAmount,
  calculateBlockedAmount,
  calculateFinalAmount,
  calculateFinalAmountAtEstimatedWeight,
  creditBalanceHeldOnPlatform,
  creditSettlementAmounts,
  estimatePlatformFee,
  isDefinitiveMobileMoneyFailure,
  isPendingMobileMoneyConfirm,
  isStaleGeniusPayReference,
  isTransientMobileMoneyConfirm,
  lastNMonthKeys,
  needsEscrowRefundOnCancel,
  paymentExpiryDate,
  resolveReceiptRealWeightKg,
  settlementAmounts
} from "./transaction.utils";
import {
  canTransition,
  type MarketplaceTransactionEvent
} from "./transaction-state-machine";
import { classifyIncompleteSettlement } from "./settlement-diagnostics.util";
import {
  SETTLEMENT_LOCK_TTL_MS,
  settlementLockKey
} from "./settlement-lock.util";
import {
  STUCK_SETTLEMENT_MAX_AGE_MS,
  STUCK_SETTLEMENT_MAX_PER_RUN,
  STUCK_SETTLEMENT_MIN_AGE_MS,
  STUCK_SETTLEMENT_SCAN_LIMIT,
  isStuckSettlementAbandonAlertDue,
  isStuckSettlementRetryDue
} from "./settlement-retry.util";
import {
  type BuyerAnimalWeightRow,
  averageRetainedWeightKg,
  canRequestWeightArbitration,
  computeWeightDifferenceKg,
  effectiveWeightToleranceKg,
  isWithinWeightTolerance,
  parseBuyerAnimalWeights,
  resolveDeclaredBuyerWeightKg
} from "./weight-arbitration.util";
import type {
  BuyerAnimalWeightDto,
  DeclareSellerWeightDto,
  DeclareWeightDto
} from "../dto/declare-weight.dto";

/** Statuts d'offre crédit encore « ouverts » (dette ou solde en cours). */
const CREDIT_OFFER_OPEN_STATUSES = [
  OfferStatus.credit_agreed,
  OfferStatus.advance_confirmed,
  OfferStatus.balance_pending,
  OfferStatus.balance_declared,
  OfferStatus.arbitration
] as const;

/** Solde crédit réglé en direct, pas encore confirmé ni déclaré impayé. */
const CREDIT_BALANCE_OPEN_OFFER_STATUSES = [
  OfferStatus.balance_pending,
  OfferStatus.balance_declared,
  OfferStatus.arbitration
];

@Injectable()
export class MarketplaceTransactionService {
  private readonly log = new Logger(MarketplaceTransactionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly escrow: EscrowService,
    private readonly push: PushNotificationsService,
    private readonly platformSettings: PlatformSettingsService,
    private readonly audit: AuditService,
    @Inject(forwardRef(() => ListingsService))
    private readonly listings: ListingsService,
    private readonly receipts: ReceiptService,
    private readonly buyerProfiles: BuyerProfileDetectorService,
    private readonly farmAccess: FarmAccessService,
    @Inject(forwardRef(() => CreditOffersService))
    private readonly creditOffers: CreditOffersService,
    private readonly locks: DistributedLockService
  ) {}

  /** Transaction crédit — avance bloquée en escrow jusqu'à la livraison. */
  async createCreditAdvanceTransaction(
    offerId: string
  ): Promise<{ transactionId: string }> {
    const offer = await this.prisma.marketplaceOffer.findUnique({
      where: { id: offerId },
      include: { listing: true }
    });
    if (!offer || offer.offerType !== OfferType.credit) {
      throw new BadRequestException("Offre crédit invalide");
    }
    const existing = await this.prisma.marketplaceTransaction.findUnique({
      where: { offerId }
    });
    if (existing) {
      return { transactionId: existing.id };
    }
    const advance = Number(offer.advanceAmount ?? 0);
    if (!Number.isFinite(advance) || advance <= 0) {
      throw new BadRequestException("Montant d'avance invalide");
    }
    const listing = offer.listing;
    const terms = agreedTermsFromOffer(offer, listing);
    const commissionRate = await this.platformSettings.getMarketplaceCommissionRate();
    const tx = await this.prisma.marketplaceTransaction.create({
      data: {
        offerId: offer.id,
        listingId: listing.id,
        buyerUserId: offer.buyerUserId,
        sellerUserId: listing.sellerUserId,
        status: MarketplaceTransactionStatus.PAYMENT_PENDING,
        priceType: terms.priceType,
        agreedPricePerKg:
          terms.agreedPricePerKg != null
            ? new Prisma.Decimal(terms.agreedPricePerKg)
            : null,
        agreedFlatPrice:
          terms.agreedFlatPrice != null
            ? new Prisma.Decimal(terms.agreedFlatPrice)
            : null,
        estimatedWeightKg:
          terms.estimatedWeightKg != null
            ? new Prisma.Decimal(terms.estimatedWeightKg)
            : null,
        blockedAmount: new Prisma.Decimal(advance),
        commissionRate: new Prisma.Decimal(commissionRate),
        offerExpiresAt: paymentExpiryDate(),
        currency: listing.currency ?? "XOF",
        isCredit: true
      }
    });
    return { transactionId: tx.id };
  }

  /** Crée une transaction escrow après acceptation d'offre (vendeur ou acheteur). */
  async createFromAcceptedOffer(offerId: string): Promise<{ transactionId: string }> {
    const offer = await this.prisma.marketplaceOffer.findUnique({
      where: { id: offerId },
      include: { listing: true }
    });
    if (!offer || offer.status !== OfferStatus.accepted) {
      throw new BadRequestException("Offre non acceptée");
    }
    const existing = await this.prisma.marketplaceTransaction.findUnique({
      where: { offerId }
    });
    if (existing) {
      return { transactionId: existing.id };
    }

    const listing = offer.listing;
    const terms = agreedTermsFromOffer(offer, listing);
    const [commissionRate, sellerCommissionRate] = await Promise.all([
      this.platformSettings.getMarketplaceCommissionRate(),
      this.platformSettings.getSellerMarketplaceCommissionRate()
    ]);
    const blocked = calculateBlockedAmount({
      priceType: terms.priceType,
      agreedPricePerKg: terms.agreedPricePerKg,
      agreedFlatPrice: terms.agreedFlatPrice,
      estimatedWeightKg: terms.estimatedWeightKg,
      commissionRate
    });

    const tx = await this.prisma.marketplaceTransaction.create({
      data: {
        offerId: offer.id,
        listingId: listing.id,
        buyerUserId: offer.buyerUserId,
        sellerUserId: listing.sellerUserId,
        status: MarketplaceTransactionStatus.PAYMENT_PENDING,
        priceType: terms.priceType,
        agreedPricePerKg:
          terms.agreedPricePerKg != null
            ? new Prisma.Decimal(terms.agreedPricePerKg)
            : null,
        agreedFlatPrice:
          terms.agreedFlatPrice != null
            ? new Prisma.Decimal(terms.agreedFlatPrice)
            : null,
        estimatedWeightKg:
          terms.estimatedWeightKg != null
            ? new Prisma.Decimal(terms.estimatedWeightKg)
            : null,
        blockedAmount: new Prisma.Decimal(blocked),
        commissionRate: new Prisma.Decimal(commissionRate),
        sellerCommissionRate: new Prisma.Decimal(sellerCommissionRate),
        buyerPaysCommission: true,
        offerExpiresAt: paymentExpiryDate(),
        currency: listing.currency ?? "XOF"
      }
    });

    return { transactionId: tx.id };
  }

  async getById(user: User, transactionId: string) {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      include: {
        listing: {
          select: {
            id: true,
            title: true,
            category: true,
            status: true,
            animalId: true,
            animalIds: true
          }
        },
        offer: true,
        receipt: {
          select: {
            id: true,
            receiptNumber: true,
            generatedAt: true
          }
        },
        pendingTransfers: {
          orderBy: { createdAt: "desc" },
          take: 1
        }
      }
    });
    if (!tx) {
      throw new NotFoundException("Transaction introuvable");
    }
    if (tx.buyerUserId !== user.id && tx.sellerUserId !== user.id) {
      throw new ForbiddenException();
    }
    const base = this.serialize(tx);
    if (!base) {
      throw new NotFoundException("Transaction introuvable");
    }
    const thresholds =
      await this.platformSettings.getWeightArbitrationThresholds();
    const buyerKg = base.realWeightKg;
    const sellerKg = base.sellerDeclaredWeightKg;
    let weightDiffKg: number | null = null;
    let canRequestWeightArbitrationFlag = false;
    if (buyerKg != null && sellerKg != null) {
      weightDiffKg = computeWeightDifferenceKg(buyerKg, sellerKg);
      const animalCount = Math.max(base.buyerAnimalWeights.length, 1);
      canRequestWeightArbitrationFlag = canRequestWeightArbitration(
        weightDiffKg,
        animalCount,
        thresholds,
        buyerKg
      );
    }
    return {
      ...base,
      weightArbitrationThresholds: thresholds,
      weightDiffKg,
      canRequestWeightArbitration: canRequestWeightArbitrationFlag
    };
  }

  async getPendingTransfer(user: User, transactionId: string) {
    const tx = await this.requireBuyer(transactionId, user.id);
    const pending = await this.prisma.marketplacePendingTransfer.findFirst({
      where: {
        transactionId: tx.id,
        buyerUserId: user.id,
        completedAt: null,
        cancelledAt: null
      },
      orderBy: { createdAt: "desc" }
    });
    if (!pending) {
      throw new NotFoundException("Aucun transfert en attente");
    }
    return this.serializePendingTransfer(pending);
  }

  async completePendingTransfer(
    user: User,
    transactionId: string,
    params: { buyerFarmId?: string; penId?: string }
  ) {
    const tx = await this.requireBuyer(transactionId, user.id);
    if (tx.status !== MarketplaceTransactionStatus.TRANSACTION_CLOSED) {
      throw new BadRequestException(
        "Le transfert cheptel n'est disponible qu'après clôture de la transaction"
      );
    }
    const pending = await this.prisma.marketplacePendingTransfer.findFirst({
      where: {
        transactionId: tx.id,
        buyerUserId: user.id,
        completedAt: null,
        cancelledAt: null
      },
      include: {
        transaction: {
          include: {
            listing: { include: { farm: { select: { name: true } } } }
          }
        }
      },
      orderBy: { createdAt: "desc" }
    });
    if (!pending) {
      throw new NotFoundException("Aucun transfert en attente");
    }
    if (pending.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException("Ce transfert a expiré");
    }

    const farmId = params.buyerFarmId?.trim() || pending.buyerFarmId;
    if (!farmId) {
      throw new BadRequestException(
        "Sélectionnez la ferme destinataire de vos animaux"
      );
    }
    await this.farmAccess.requireFarmAccess(user.id, farmId);

    if (params.penId) {
      const pen = await this.prisma.pen.findFirst({
        where: { id: params.penId, barn: { farmId } }
      });
      if (!pen) {
        throw new BadRequestException("Loge introuvable sur cette ferme");
      }
    }

    const sourceIds = Array.isArray(pending.animalIds)
      ? pending.animalIds.filter((v): v is string => typeof v === "string")
      : [];
    if (sourceIds.length === 0) {
      throw new BadRequestException("Aucun animal à transférer");
    }

    const sourceAnimals = await this.prisma.animal.findMany({
      where: { id: { in: sourceIds } }
    });
    if (sourceAnimals.length === 0) {
      throw new BadRequestException("Animaux source introuvables");
    }

    const sellerFarmName =
      pending.transaction.listing.farm?.name ?? "Marketplace";
    const entryDate = new Date();
    entryDate.setUTCHours(0, 0, 0, 0);

    const createdAnimalIds = await this.prisma.$transaction(async (db) => {
      const imported: string[] = [];
      for (const src of sourceAnimals) {
        const tag = src.tagCode ?? src.publicId.slice(0, 8);
        const created = await db.animal.create({
          data: {
            farmId,
            speciesId: src.speciesId,
            breedId: src.breedId,
            sex: src.sex,
            productionCategory: src.productionCategory,
            birthDate: src.birthDate,
            ageWeeksAtEntry: src.ageWeeksAtEntry,
            entryDate,
            entryWeightKg: src.soldWeightKg ?? src.entryWeightKg,
            origin: AnimalOrigin.purchased,
            supplier: sellerFarmName,
            notes: `Achat marketplace — transaction ${tx.id} (source ${tag})`,
            status: "active",
            photoUrl: src.photoUrl
          }
        });
        if (params.penId) {
          await db.penPlacement.create({
            data: {
              penId: params.penId,
              animalId: created.id,
              createdByUserId: user.id
            }
          });
        }
        imported.push(created.id);
      }
      await db.marketplacePendingTransfer.update({
        where: { id: pending.id },
        data: {
          completedAt: new Date(),
          buyerFarmId: farmId
        }
      });
      return imported;
    });

    void this.push.sendToUser(
      user.id,
      "Animaux ajoutés au cheptel",
      `${createdAnimalIds.length} animal(aux) importé(s) dans votre ferme.`,
      {
        type: "marketplace_pending_transfer_completed",
        transactionId: tx.id,
        buyerFarmId: farmId
      }
    );

    return {
      ok: true,
      animalIds: createdAnimalIds,
      pendingTransfer: await this.prisma.marketplacePendingTransfer.findUnique({
        where: { id: pending.id }
      }).then((row) => (row ? this.serializePendingTransfer(row) : null))
    };
  }

  /**
   * Résolution admin d'un litige livraison.
   *
   * Sûreté financière :
   * - tout mouvement de fonds (remboursement / partage) et la transition
   *   open → résolu s'exécutent sous le MÊME verrou que le settle
   *   (settlementLockKey + SETTLEMENT_LOCK_TTL_MS) ;
   * - dispute open → résolu et tx DELIVERY_DISPUTED → cible sont des
   *   updateMany conditionnels (count vérifié) dans une transaction ;
   * - les MarketplaceFundMovement existants sont relus avant tout versement
   *   (reprise après crash = pas de double remboursement) ;
   * - vente à crédit : le solde déjà bloqué en escrow (offer.balancePaidAmount,
   *   même base que settleCreditTransaction) est inclus dans le montant détenu.
   */
  async resolveDeliveryDispute(
    adminUserId: string,
    disputeId: string,
    dto: ResolveDeliveryDisputeDto
  ) {
    const dispute = await this.prisma.marketplaceDeliveryDispute.findUnique({
      where: { id: disputeId },
      include: {
        transaction: true,
        listing: true
      }
    });
    if (!dispute) {
      throw new NotFoundException("Litige introuvable");
    }
    if (dispute.status !== MarketplaceDeliveryDisputeStatus.open) {
      throw new BadRequestException("Litige déjà résolu");
    }
    const tx = dispute.transaction;
    // Même état source pour toutes les issues ; l'événement précis est revalidé par branche.
    if (!canTransition(tx.status, "DELIVERY_DISPUTE_VENDOR_WIN").allowed) {
      throw new BadRequestException("Transaction non en litige livraison");
    }
    const event = this.deliveryDisputeEvent(dto.outcome);
    if (!event) {
      throw new BadRequestException("Issue de résolution invalide");
    }
    this.assertCanTransition(
      tx.status,
      event,
      "Transaction non en litige livraison"
    );

    const notes = dto.notes?.trim() || null;
    let result:
      | { kind: "vendor" }
      | { kind: "refund"; refundAmount: number }
      | { kind: "split"; buyerRefund: number; sellerNet: number }
      | null = null;

    const lockOutcome = await this.locks.withLockResult(
      settlementLockKey(tx),
      async () => {
        result = await this.runResolveDeliveryDispute(
          dispute.id,
          tx.id,
          dto,
          notes
        );
      },
      SETTLEMENT_LOCK_TTL_MS
    );
    if (lockOutcome === "busy") {
      throw new ConflictException(
        "Un règlement est déjà en cours sur cette transaction — réessayez dans un instant"
      );
    }
    if (lockOutcome === "unavailable") {
      capturePaymentError("resolveDeliveryDispute: verrou indisponible", {
        transactionId: tx.id
      });
      throw new ServiceUnavailableException(
        "Verrou de règlement indisponible — réessayez plus tard"
      );
    }
    const done = result as
      | { kind: "vendor" }
      | { kind: "refund"; refundAmount: number }
      | { kind: "split"; buyerRefund: number; sellerNet: number }
      | null;
    if (!done) {
      throw new ConflictException("Litige déjà résolu");
    }

    if (done.kind === "vendor") {
      // Le settle prend lui-même le verrou de règlement (libéré ci-dessus).
      if (!tx.isCredit) {
        await this.settleTransaction(tx.id);
      } else {
        await this.trySettleCreditAfterReceipt({
          transactionId: tx.id,
          offerId: tx.offerId,
          sellerUserId: tx.sellerUserId,
          buyerUserId: tx.buyerUserId,
          currency: tx.currency
        });
      }
      void this.push.sendToUser(
        tx.buyerUserId,
        "Litige résolu",
        "Le litige livraison est clos en faveur du vendeur. La transaction est en cours de finalisation.",
        { type: "marketplace_delivery_dispute_resolved", transactionId: tx.id }
      );
      void this.push.sendToUser(
        tx.sellerUserId,
        "Litige résolu",
        "Le litige livraison est clos en votre faveur. Le paiement est en cours de versement.",
        { type: "marketplace_delivery_dispute_resolved", transactionId: tx.id }
      );
      return { ok: true, outcome: dto.outcome, adminUserId, notes };
    }

    if (done.kind === "refund") {
      await this.decrementActiveOfferCount(tx.listingId);
      const amountLabel = `${Math.round(done.refundAmount).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}`;
      void this.push.sendToUser(
        tx.buyerUserId,
        "Litige résolu",
        `Remboursement de ${amountLabel} en cours.`,
        { type: "marketplace_delivery_dispute_resolved", transactionId: tx.id }
      );
      void this.push.sendToUser(
        tx.sellerUserId,
        "Litige résolu",
        "La transaction a été annulée suite à l'arbitrage.",
        { type: "marketplace_delivery_dispute_resolved", transactionId: tx.id }
      );
      return { ok: true, outcome: dto.outcome, adminUserId, notes };
    }

    void this.push.sendToUser(
      tx.buyerUserId,
      "Litige résolu (partagé)",
      `Remboursement de ${done.buyerRefund.toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}.`,
      { type: "marketplace_delivery_dispute_resolved", transactionId: tx.id }
    );
    void this.push.sendToUser(
      tx.sellerUserId,
      "Litige résolu (partagé)",
      `Versement de ${done.sellerNet.toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}.`,
      { type: "marketplace_delivery_dispute_resolved", transactionId: tx.id }
    );
    return {
      ok: true,
      outcome: dto.outcome,
      adminUserId,
      notes,
      buyerRefund: done.buyerRefund,
      sellerNet: done.sellerNet
    };
  }

  private deliveryDisputeEvent(
    outcome: ResolveDeliveryDisputeDto["outcome"]
  ): MarketplaceTransactionEvent | null {
    switch (outcome) {
      case MarketplaceDeliveryDisputeStatus.resolved_vendor:
        return "DELIVERY_DISPUTE_VENDOR_WIN";
      case MarketplaceDeliveryDisputeStatus.resolved_buyer:
        return "DELIVERY_DISPUTE_BUYER_WIN";
      case MarketplaceDeliveryDisputeStatus.cancelled:
        return "DELIVERY_DISPUTE_CANCELLED";
      case MarketplaceDeliveryDisputeStatus.resolved_split:
        return "DELIVERY_DISPUTE_SPLIT";
      default:
        return null;
    }
  }

  /** Corps de la résolution — appelé UNIQUEMENT sous le verrou de règlement. */
  private async runResolveDeliveryDispute(
    disputeId: string,
    transactionId: string,
    dto: ResolveDeliveryDisputeDto,
    notes: string | null
  ): Promise<
    | { kind: "vendor" }
    | { kind: "refund"; refundAmount: number }
    | { kind: "split"; buyerRefund: number; sellerNet: number }
  > {
    // Relecture sous verrou : un autre admin a pu résoudre entre-temps.
    const dispute = await this.prisma.marketplaceDeliveryDispute.findUnique({
      where: { id: disputeId },
      include: { transaction: true }
    });
    if (
      !dispute ||
      dispute.status !== MarketplaceDeliveryDisputeStatus.open ||
      dispute.transaction.id !== transactionId
    ) {
      throw new ConflictException("Litige déjà résolu");
    }
    const tx = dispute.transaction;
    if (tx.status !== MarketplaceTransactionStatus.DELIVERY_DISPUTED) {
      throw new ConflictException("Transaction non en litige livraison");
    }
    const now = new Date();

    if (dto.outcome === MarketplaceDeliveryDisputeStatus.resolved_vendor) {
      // Aucun mouvement de fonds ici : le settle (hors verrou) s'en charge.
      await this.claimDeliveryDisputeResolution({
        disputeId: dispute.id,
        transactionId: tx.id,
        disputeStatus: MarketplaceDeliveryDisputeStatus.resolved_vendor,
        now,
        txData: {
          status: MarketplaceTransactionStatus.BUYER_RECEIVED,
          buyerReceivedAt: tx.buyerReceivedAt ?? now
        },
        listingId: dispute.listingId,
        listingData: {
          deliveredAt: tx.buyerReceivedAt ?? now,
          disputedAt: null
        }
      });
      return { kind: "vendor" };
    }

    const held = await this.escrowHeldTotal(tx);
    const listingReset: Prisma.MarketplaceListingUncheckedUpdateInput = {
      status: ListingStatus.published,
      reservedForBuyerUserId: null,
      shippedAt: null,
      deliveredAt: null,
      disputedAt: null
    };

    if (
      dto.outcome === MarketplaceDeliveryDisputeStatus.resolved_buyer ||
      dto.outcome === MarketplaceDeliveryDisputeStatus.cancelled
    ) {
      await this.applyDisputeFundMovements(tx, {
        buyerRefund: held,
        sellerNet: 0,
        commission: 0
      });
      await this.claimDeliveryDisputeResolution({
        disputeId: dispute.id,
        transactionId: tx.id,
        disputeStatus: dto.outcome,
        now,
        txData: {
          status: MarketplaceTransactionStatus.CANCELLED_BY_SELLER,
          cancelledAt: now,
          cancelReason:
            notes ??
            (dto.outcome === MarketplaceDeliveryDisputeStatus.cancelled
              ? "Litige annulé par arbitrage"
              : "Litige résolu en faveur de l'acheteur"),
          buyerRefundAmount: new Prisma.Decimal(held)
        },
        listingId: tx.listingId,
        listingData: listingReset,
        cancelCreditOfferId: tx.isCredit ? tx.offerId : undefined
      });
      return { kind: "refund", refundAmount: held };
    }

    // resolved_split
    const pct = dto.buyerRefundPercent ?? 50;
    const buyerRefund = Math.round((held * pct) / 100);
    const sellerGross = held - buyerRefund;
    const commission = Math.round(sellerGross * Number(tx.commissionRate));
    const sellerNet = sellerGross - commission;

    await this.applyDisputeFundMovements(tx, {
      buyerRefund,
      sellerNet,
      commission
    });
    await this.claimDeliveryDisputeResolution({
      disputeId: dispute.id,
      transactionId: tx.id,
      disputeStatus: MarketplaceDeliveryDisputeStatus.resolved_split,
      now,
      txData: {
        status: MarketplaceTransactionStatus.CANCELLED_BY_SELLER,
        cancelledAt: now,
        cancelReason:
          notes ?? `Arbitrage partagé — remboursement acheteur ${pct}%`,
        buyerRefundAmount: new Prisma.Decimal(buyerRefund),
        sellerReceivedAmount: new Prisma.Decimal(sellerNet),
        commissionAmount: new Prisma.Decimal(commission)
      },
      listingId: dispute.listingId,
      listingData: listingReset,
      cancelCreditOfferId: tx.isCredit ? tx.offerId : undefined
    });
    return { kind: "split", buyerRefund, sellerNet };
  }

  /**
   * Montant détenu en escrow pour la transaction : avance bloquée
   * (+ solde crédit déjà bloqué sur la plateforme, même base que
   * runSettleCreditTransaction : offer.balancePaidAmount).
   */
  private async escrowHeldTotal(tx: {
    blockedAmount: Prisma.Decimal | number;
    isCredit: boolean;
    offerId: string;
  }): Promise<number> {
    const advance = Number(tx.blockedAmount);
    if (!tx.isCredit) {
      return advance;
    }
    const offer = await this.prisma.marketplaceOffer.findUnique({
      where: { id: tx.offerId },
      select: {
        balancePaidAmount: true,
        balancePaidDeclaredAt: true,
        balancePaymentMode: true
      }
    });
    // Un solde réglé en direct au vendeur n'est pas détenu par la plateforme.
    return advance + creditBalanceHeldOnPlatform(offer);
  }

  /**
   * Mouvements d'un arbitrage litige — idempotents et cohérents :
   * un mouvement déjà journalisé avec le même montant est sauté (reprise) ;
   * un mouvement existant avec un montant différent (ou non prévu) bloque
   * la résolution pour revue manuelle (jamais de double versement).
   */
  private async applyDisputeFundMovements(
    tx: {
      id: string;
      buyerUserId: string;
      sellerUserId: string;
      currency: string;
      paymentProviderRef: string | null;
      paymentMethod: MarketplacePaymentMethod | null;
    },
    planned: { buyerRefund: number; sellerNet: number; commission: number }
  ): Promise<void> {
    const existing = await this.prisma.marketplaceFundMovement.findMany({
      where: {
        transactionId: tx.id,
        kind: {
          in: [
            MarketplaceFundMovementKind.REFUND_BUYER,
            MarketplaceFundMovementKind.RELEASE_TO_SELLER,
            MarketplaceFundMovementKind.COMMISSION
          ]
        }
      },
      select: { kind: true, amount: true }
    });
    const sumOf = (kind: MarketplaceFundMovementKind): number | null => {
      const rows = existing.filter((m) => m.kind === kind);
      return rows.length === 0
        ? null
        : rows.reduce((acc, m) => acc + Number(m.amount), 0);
    };
    const plan: Array<[MarketplaceFundMovementKind, number]> = [
      [MarketplaceFundMovementKind.REFUND_BUYER, planned.buyerRefund],
      [MarketplaceFundMovementKind.RELEASE_TO_SELLER, planned.sellerNet],
      [MarketplaceFundMovementKind.COMMISSION, planned.commission]
    ];
    for (const [kind, amount] of plan) {
      const already = sumOf(kind);
      if (already == null) {
        continue;
      }
      if (amount <= 0 || Math.abs(already - amount) > 1) {
        const msg = `Mouvement ${kind} déjà journalisé (${already}) incompatible avec l'arbitrage (${amount}) — revue manuelle requise`;
        this.log.error(`resolveDeliveryDispute tx=${tx.id}: ${msg}`);
        capturePaymentError(`resolveDeliveryDispute: ${msg}`, {
          transactionId: tx.id
        });
        throw new ConflictException(msg);
      }
    }

    if (
      planned.buyerRefund > 0 &&
      sumOf(MarketplaceFundMovementKind.REFUND_BUYER) == null
    ) {
      await this.escrow.refundBuyer(
        tx.id,
        tx.buyerUserId,
        planned.buyerRefund,
        tx.currency,
        tx.paymentProviderRef,
        tx.paymentMethod
      );
    }
    if (
      planned.sellerNet > 0 &&
      sumOf(MarketplaceFundMovementKind.RELEASE_TO_SELLER) == null
    ) {
      await this.escrow.releaseFundsToSeller(
        tx.id,
        tx.sellerUserId,
        planned.sellerNet,
        tx.currency,
        tx.paymentMethod
      );
    }
    if (
      planned.commission > 0 &&
      sumOf(MarketplaceFundMovementKind.COMMISSION) == null
    ) {
      await this.escrow.collectCommission(
        tx.id,
        planned.commission,
        tx.currency
      );
    }
  }

  /**
   * Transition atomique open → résolu + DELIVERY_DISPUTED → cible.
   * updateMany conditionnels : count ≠ 1 => rollback + Conflict.
   */
  private async claimDeliveryDisputeResolution(params: {
    disputeId: string;
    transactionId: string;
    disputeStatus: MarketplaceDeliveryDisputeStatus;
    now: Date;
    txData: Prisma.MarketplaceTransactionUpdateManyMutationInput;
    listingId: string;
    listingData: Prisma.MarketplaceListingUncheckedUpdateInput;
    /** Vente à crédit remboursée : clôt l'offre (sinon reste balance_pending). */
    cancelCreditOfferId?: string;
  }): Promise<void> {
    await this.prisma.$transaction(async (db) => {
      const disputeClaim = await db.marketplaceDeliveryDispute.updateMany({
        where: {
          id: params.disputeId,
          status: MarketplaceDeliveryDisputeStatus.open
        },
        data: { status: params.disputeStatus, resolvedAt: params.now }
      });
      if (disputeClaim.count !== 1) {
        throw new ConflictException("Litige déjà résolu");
      }
      const txClaim = await db.marketplaceTransaction.updateMany({
        where: {
          id: params.transactionId,
          status: MarketplaceTransactionStatus.DELIVERY_DISPUTED
        },
        data: params.txData
      });
      if (txClaim.count !== 1) {
        throw new ConflictException("Transaction non en litige livraison");
      }
      await db.marketplaceListing.update({
        where: { id: params.listingId },
        data: params.listingData
      });
      if (params.cancelCreditOfferId) {
        await db.marketplaceOffer.updateMany({
          where: {
            id: params.cancelCreditOfferId,
            status: { in: [...CREDIT_OFFER_OPEN_STATUSES] }
          },
          data: { status: OfferStatus.cancelled }
        });
      }
    });
  }

  async initiatePayment(
    user: User,
    transactionId: string,
    dto: { paymentMethod: "mobile_money" | "wallet" }
  ) {
    let tx = await this.requireBuyer(transactionId, user.id);
    if (tx.status === MarketplaceTransactionStatus.PAYMENT_HELD) {
      throw new BadRequestException(
        "Paiement déjà effectué pour cette transaction. Passez à l'étape livraison."
      );
    }
    if (canTransition(tx.status, "PAYMENT_RETRY").allowed) {
      await this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: {
          status: MarketplaceTransactionStatus.PAYMENT_PENDING,
          paymentProviderRef: null,
          paymentInitiatedAt: null,
          paymentMethod: null
        }
      });
      tx = await this.prisma.marketplaceTransaction.findUniqueOrThrow({
        where: { id: tx.id }
      });
    } else if (!canTransition(tx.status, "PAYMENT_CONFIRMED").allowed) {
      throw new BadRequestException(
        `Paiement non requis pour cette transaction (statut : ${tx.status})`
      );
    }
    const amount = Number(tx.blockedAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException(
        "Montant à payer invalide pour cette transaction — contactez le support."
      );
    }
    const method =
      dto.paymentMethod === "wallet"
        ? MarketplacePaymentMethod.wallet
        : MarketplacePaymentMethod.mobile_money;

    if (
      method === MarketplacePaymentMethod.wallet &&
      tx.paymentMethod === MarketplacePaymentMethod.mobile_money &&
      tx.paymentProviderRef?.trim()
    ) {
      await this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: {
          paymentProviderRef: null,
          paymentInitiatedAt: null,
          paymentMethod: null
        }
      });
    }

    const existingRef = tx.paymentProviderRef?.trim();
    if (
      method === MarketplacePaymentMethod.mobile_money &&
      existingRef &&
      tx.paymentMethod === MarketplacePaymentMethod.mobile_money
    ) {
      const inspection = await this.escrow.inspectMobileMoneyCheckout(existingRef);
      if (inspection?.status === "completed") {
        // Paiement déjà completed côté GeniusPay : confirmer sans nouvelle ref.
        await this.claimPaymentHeld(tx.id, inspection.providerRef);
        return {
          providerRef: inspection.providerRef,
          amount,
          currency: tx.currency,
          paymentMethod: MarketplacePaymentMethod.mobile_money,
          paymentUrl: null,
          alreadyConfirmed: true
        };
      }
      if (inspection?.status === "pending" && inspection.paymentUrl?.trim()) {
        return {
          providerRef: inspection.providerRef,
          amount,
          currency: tx.currency,
          paymentMethod: MarketplacePaymentMethod.mobile_money,
          paymentUrl: inspection.paymentUrl
        };
      }
      await this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: {
          paymentProviderRef: null,
          paymentInitiatedAt: null,
          paymentMethod: null
        }
      });
    }

    const hold = await this.escrow.holdFunds(
      tx.id,
      tx.buyerUserId,
      amount,
      tx.currency,
      `Marketplace ${tx.listingId}`,
      { paymentMethod: method }
    );
    if (
      method === MarketplacePaymentMethod.mobile_money &&
      !hold.paymentUrl?.trim() &&
      (process.env.MOBILE_MONEY_PROVIDER ?? "dev").trim().toLowerCase() !== "dev"
    ) {
      throw new BadGatewayException(
        "GeniusPay n'a pas renvoyé d'URL de checkout pour ce paiement"
      );
    }
    await this.prisma.marketplaceTransaction.update({
      where: { id: tx.id },
      data: {
        paymentProviderRef: hold.providerRef,
        paymentMethod: hold.paymentMethod,
        paymentInitiatedAt: new Date()
      }
    });
    return {
      providerRef: hold.providerRef,
      amount,
      currency: tx.currency,
      paymentMethod: hold.paymentMethod,
      paymentUrl: hold.paymentUrl ?? null
    };
  }

  async confirmPayment(user: User, transactionId: string, providerRef?: string) {
    const tx = await this.requireBuyer(transactionId, user.id);
    if (tx.status === MarketplaceTransactionStatus.PAYMENT_HELD) {
      return this.getById(user, tx.id);
    }
    this.assertCanTransition(tx.status, "PAYMENT_CONFIRMED", "Statut invalide");
    const ref = tx.paymentProviderRef;
    if (!ref) {
      throw new BadRequestException("Référence paiement manquante — initiez le paiement d'abord");
    }
    if (providerRef && providerRef !== ref) {
      throw new BadRequestException("Référence paiement invalide pour cette transaction");
    }

    if (tx.paymentMethod === MarketplacePaymentMethod.mobile_money) {
      return this.syncPaymentFromProvider(user, transactionId);
    }

    const walletContext =
      tx.paymentMethod === MarketplacePaymentMethod.wallet
        ? {
            buyerUserId: tx.buyerUserId,
            amount: Number(tx.blockedAmount),
            currency: tx.currency,
            label: `Marketplace ${tx.listingId}`
          }
        : undefined;
    const holdResult = await this.escrow.confirmHold(ref, tx.id, walletContext);
    if (!holdResult.success) {
      if (isStaleGeniusPayReference(holdResult.failureReason)) {
        await this.prisma.marketplaceTransaction.update({
          where: { id: tx.id },
          data: {
            paymentProviderRef: null,
            paymentInitiatedAt: null,
            paymentMethod: null
          }
        });
        throw new BadRequestException(
          "Session de paiement expirée. Appuyez à nouveau sur « Payer » pour ouvrir le checkout GeniusPay."
        );
      }
      if (
        isPendingMobileMoneyConfirm(holdResult.failureReason) ||
        isTransientMobileMoneyConfirm(holdResult.failureReason)
      ) {
        throw new BadRequestException(
          "Paiement en attente de confirmation GeniusPay — finalisez le checkout ou attendez la notification."
        );
      }
      if (isDefinitiveMobileMoneyFailure(holdResult.failureReason)) {
        await this.prisma.marketplaceTransaction.updateMany({
          where: {
            id: tx.id,
            status: MarketplaceTransactionStatus.PAYMENT_PENDING
          },
          data: { status: MarketplaceTransactionStatus.PAYMENT_FAILED }
        });
      }
      throw new BadRequestException(
        holdResult.failureReason ?? "Paiement refusé"
      );
    }
    const confirmedRef = holdResult.providerRef ?? ref;

    const claimed = await this.prisma.marketplaceTransaction.updateMany({
      where: {
        id: tx.id,
        status: MarketplaceTransactionStatus.PAYMENT_PENDING,
        buyerUserId: user.id
      },
      data: {
        status: MarketplaceTransactionStatus.PAYMENT_HELD,
        paymentConfirmedAt: new Date(),
        paymentProviderRef: confirmedRef
      }
    });
    if (claimed.count === 0) {
      const current = await this.prisma.marketplaceTransaction.findUnique({
        where: { id: tx.id }
      });
      if (current?.status === MarketplaceTransactionStatus.PAYMENT_HELD) {
        return this.getById(user, tx.id);
      }
      throw new BadRequestException("Confirmation paiement impossible");
    }

    await this.onPaymentHeldSideEffects(tx.id);

    return this.getById(user, tx.id);
  }

  /**
   * Synchronise le statut escrow après checkout GeniusPay (retour app ou polling).
   * Interroge le prestataire puis passe en PAYMENT_HELD si le paiement est complété.
   */
  async syncPaymentFromProvider(user: User, transactionId: string) {
    const tx = await this.requireBuyer(transactionId, user.id);
    if (tx.status === MarketplaceTransactionStatus.PAYMENT_HELD) {
      return this.getById(user, tx.id);
    }
    this.assertCanTransition(
      tx.status,
      "PAYMENT_CONFIRMED",
      `Synchronisation impossible pour le statut : ${tx.status}`
    );
    if (tx.paymentMethod !== MarketplacePaymentMethod.mobile_money) {
      throw new BadRequestException(
        "Synchronisation GeniusPay réservée aux paiements mobile money"
      );
    }
    const ref = tx.paymentProviderRef?.trim();
    if (!ref) {
      throw new BadRequestException(
        "Référence paiement manquante — initiez le paiement d'abord"
      );
    }

    const holdResult = await this.escrow.confirmHold(ref, tx.id);
    if (!holdResult.success) {
      if (isStaleGeniusPayReference(holdResult.failureReason)) {
        await this.prisma.marketplaceTransaction.update({
          where: { id: tx.id },
          data: {
            paymentProviderRef: null,
            paymentInitiatedAt: null,
            paymentMethod: null
          }
        });
        throw new BadRequestException(
          "Session de paiement expirée. Appuyez à nouveau sur « Payer » pour rouvrir le checkout GeniusPay."
        );
      }
      if (isDefinitiveMobileMoneyFailure(holdResult.failureReason)) {
        await this.prisma.marketplaceTransaction.updateMany({
          where: {
            id: tx.id,
            status: MarketplaceTransactionStatus.PAYMENT_PENDING
          },
          data: { status: MarketplaceTransactionStatus.PAYMENT_FAILED }
        });
        throw new BadRequestException(
          holdResult.failureReason ?? "Paiement GeniusPay refusé"
        );
      }
      return this.getById(user, tx.id);
    }

    await this.claimPaymentHeld(transactionId, ref);
    return this.getById(user, tx.id);
  }

  /** Résout une transaction escrow en attente à partir de la référence GeniusPay (webhook). */
  async resolveEscrowWebhookPayment(
    providerRef: string,
    webhookAmount?: number,
    webhookCurrency?: string,
    transactionId?: string
  ): Promise<boolean> {
    const ref = providerRef.trim();
    const txId = transactionId?.trim();
    if (txId) {
      try {
        await this.confirmPaymentFromWebhook(
          txId,
          ref,
          webhookAmount,
          webhookCurrency
        );
        return true;
      } catch {
        return false;
      }
    }
    if (!ref) {
      return false;
    }
    const tx = await this.prisma.marketplaceTransaction.findFirst({
      where: {
        paymentProviderRef: ref,
        status: MarketplaceTransactionStatus.PAYMENT_PENDING
      },
      select: { id: true }
    });
    if (!tx) {
      // Solde de vente à crédit : la référence est portée par l'offre.
      const balanceOffer = await this.prisma.marketplaceOffer.findFirst({
        where: { balancePaymentRef: ref },
        select: { transaction: { select: { id: true } } }
      });
      const balanceTxId = balanceOffer?.transaction?.id;
      if (!balanceTxId) {
        return false;
      }
      return this.creditOffers.confirmBalanceFromWebhook(
        balanceTxId,
        ref,
        webhookAmount,
        webhookCurrency
      );
    }
    await this.confirmPaymentFromWebhook(
      tx.id,
      ref,
      webhookAmount,
      webhookCurrency
    );
    return true;
  }

  /** Confirmation asynchrone via webhook prestataire (sans JWT acheteur). */
  async confirmPaymentFromWebhook(
    transactionId: string,
    providerRef: string,
    webhookAmount?: number,
    webhookCurrency?: string
  ) {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId }
    });
    if (!tx) {
      throw new BadRequestException("Transaction introuvable");
    }
    // Vente à crédit : le checkout du solde porte le même transaction_id que
    // l'avance. Une référence différente de celle de l'avance est routée vers
    // le solde de l'offre (sinon rejet « statut invalide » et solde perdu).
    if (tx.isCredit && tx.paymentProviderRef?.trim() !== providerRef.trim()) {
      const balanceHandled = await this.creditOffers.confirmBalanceFromWebhook(
        tx.id,
        providerRef,
        webhookAmount,
        webhookCurrency
      );
      if (balanceHandled) {
        return { ok: true, balance: true };
      }
    }
    if (tx.status === MarketplaceTransactionStatus.PAYMENT_HELD) {
      return { ok: true, idempotent: true };
    }
    this.assertCanTransition(
      tx.status,
      "PAYMENT_CONFIRMED",
      "Statut invalide pour confirmation webhook"
    );
    if (tx.paymentProviderRef && tx.paymentProviderRef !== providerRef) {
      this.log.warn(
        `Webhook ref=${providerRef} différente de tx ref=${tx.paymentProviderRef} tx=${transactionId} — mise à jour`
      );
    }
    if (webhookAmount !== undefined) {
      const blocked = Number(tx.blockedAmount);
      if (Math.abs(webhookAmount - blocked) > 1) {
        this.log.warn(
          `Webhook montant incohérent tx=${transactionId} webhook=${webhookAmount} blocked=${blocked}`
        );
        throw new BadRequestException("Montant webhook incohérent avec le montant bloqué");
      }
    }
    if (webhookCurrency && webhookCurrency !== tx.currency) {
      throw new BadRequestException("Devise webhook incohérente");
    }

    const claimed = await this.claimPaymentHeld(transactionId, providerRef);
    return { ok: claimed };
  }

  /**
   * Échec / annulation / expiration d'un checkout signalé par webhook.
   * La référence doit être celle du paiement en cours de la transaction :
   * un webhook tardif d'un ancien checkout (ou du solde crédit) ne doit pas
   * faire échouer un paiement relancé ou déjà bloqué.
   */
  async failPaymentFromWebhook(transactionId: string, providerRef: string) {
    const ref = providerRef.trim();
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      select: { id: true, isCredit: true, paymentProviderRef: true }
    });
    if (!tx || !ref) {
      return { ok: true, ignored: true };
    }
    if (tx.isCredit) {
      const balanceHandled = await this.creditOffers.failBalanceFromWebhook(
        tx.id,
        ref
      );
      if (balanceHandled) {
        return { ok: true, balance: true };
      }
    }
    if (tx.paymentProviderRef?.trim() !== ref) {
      this.log.warn(
        `Webhook échec ignoré tx=${transactionId} : référence différente du paiement en cours`
      );
      return { ok: true, ignored: true };
    }
    const failed = await this.prisma.marketplaceTransaction.updateMany({
      where: {
        id: transactionId,
        status: MarketplaceTransactionStatus.PAYMENT_PENDING,
        paymentProviderRef: ref
      },
      data: {
        status: MarketplaceTransactionStatus.PAYMENT_FAILED
      }
    });
    if (failed.count === 0) {
      return { ok: true, ignored: true };
    }
    capturePaymentError("failPaymentFromWebhook: paiement marketplace échoué", {
      transactionId,
      provider: process.env.MOBILE_MONEY_PROVIDER?.trim() || "unknown"
    });
    return { ok: true };
  }

  async schedulePickup(
    user: User,
    transactionId: string,
    pickupDate: string,
    pickupLocation: string,
    notes?: string
  ) {
    const tx = await this.requireBuyer(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "PICKUP_PROPOSED",
      "Proposition de rendez-vous impossible à ce stade"
    );
    const date = new Date(pickupDate);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException("Date invalide");
    }
    await this.prisma.marketplaceTransaction.update({
      where: { id: tx.id },
      data: {
        status: MarketplaceTransactionStatus.PICKUP_PROPOSED,
        pickupDate: date,
        pickupLocation: pickupLocation.trim(),
        cancelReason: notes?.trim() || undefined
      }
    });
    const msg = `L'acheteur propose un rendez-vous le ${date.toLocaleDateString("fr-FR")} à ${pickupLocation.trim()}. Confirmez si cette date vous convient.`;
    void this.push.sendToUser(tx.buyerUserId, "Rendez-vous proposé", msg, {
      type: "marketplace_pickup_proposed",
      transactionId: tx.id
    });
    void this.push.sendToUser(tx.sellerUserId, "Rendez-vous à confirmer", msg, {
      type: "marketplace_pickup_proposed",
      transactionId: tx.id
    });
    return this.getById(user, tx.id);
  }

  async confirmPickup(user: User, transactionId: string) {
    const tx = await this.requireSeller(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "PICKUP_CONFIRMED",
      "Confirmation de rendez-vous impossible à ce stade"
    );
    if (!tx.pickupDate || !tx.pickupLocation?.trim()) {
      throw new BadRequestException("Aucun rendez-vous proposé");
    }
    await this.prisma.marketplaceTransaction.update({
      where: { id: tx.id },
      data: { status: MarketplaceTransactionStatus.PICKUP_SCHEDULED }
    });
    const dateLabel = tx.pickupDate.toLocaleDateString("fr-FR");
    const msg = `Rendez-vous confirmé le ${dateLabel} à ${tx.pickupLocation.trim()}.`;
    void this.push.sendToUser(tx.buyerUserId, "Rendez-vous confirmé", msg, {
      type: "marketplace_pickup_confirmed",
      transactionId: tx.id
    });
    void this.push.sendToUser(tx.sellerUserId, "Rendez-vous confirmé", msg, {
      type: "marketplace_pickup_confirmed",
      transactionId: tx.id
    });
    return this.getById(user, tx.id);
  }

  async confirmShipment(
    user: User,
    transactionId: string,
    params: {
      shippedAt: string;
      method?: MarketplaceShipmentMethod;
      notes?: string;
    }
  ) {
    const tx = await this.requireSeller(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "SELLER_SHIPPED",
      "Confirmation d'envoi impossible à ce stade"
    );
    const shippedAt = new Date(params.shippedAt);
    if (Number.isNaN(shippedAt.getTime())) {
      throw new BadRequestException("Date d'envoi invalide");
    }
    await this.prisma.$transaction([
      this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: {
          status: MarketplaceTransactionStatus.SELLER_SHIPPED,
          sellerShippedAt: shippedAt,
          shipmentMethod: params.method ?? null,
          shipmentNotes: params.notes?.trim() || null
        }
      }),
      this.prisma.marketplaceListing.update({
        where: { id: tx.listingId },
        data: {
          shippedAt
        }
      })
    ]);
    const listing = await this.prisma.marketplaceListing.findUnique({
      where: { id: tx.listingId },
      include: { farm: { select: { name: true } } }
    });
    const farmLabel = listing?.farm?.name ?? "Le vendeur";
    void this.push.sendToUser(
      tx.buyerUserId,
      "Récupération confirmée",
      `${farmLabel} a confirmé la remise des animaux. Confirmez la réception pour finaliser la transaction.`,
      {
        type: "marketplace_shipment_confirmed",
        transactionId: tx.id,
        listingId: tx.listingId
      }
    );
    return this.getById(user, tx.id);
  }

  async confirmReceipt(
    user: User,
    transactionId: string,
    params: {
      receivedAt: string;
      condition: MarketplaceReceiptCondition;
      receivedAnimalIds: string[];
      realWeightKg?: number;
      animalWeights?: { animalId: string; weightKg: number }[];
      receivedHeadcount?: number;
      notes?: string;
    }
  ) {
    const tx = await this.requireBuyer(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "BUYER_RECEIVED",
      "Confirmation de réception impossible à ce stade"
    );
    if (params.condition !== MarketplaceReceiptCondition.conform) {
      return this.openDeliveryDispute(user, transactionId, {
        disputeType:
          params.condition === MarketplaceReceiptCondition.major_issue
            ? "État sanitaire non conforme"
            : "Problème mineur à la réception",
        description:
          params.notes?.trim() ||
          "Problème signalé lors de la confirmation de réception.",
        photoUrls: []
      });
    }
    const receivedAt = new Date(params.receivedAt);
    if (Number.isNaN(receivedAt.getTime())) {
      throw new BadRequestException("Date de réception invalide");
    }
    const listing = await this.prisma.marketplaceListing.findUnique({
      where: { id: tx.listingId }
    });
    if (!listing) {
      throw new NotFoundException("Annonce introuvable");
    }
    const expectedIds = this.listingAnimalIds(listing);
    const receivedIds =
      params.receivedAnimalIds.length > 0
        ? params.receivedAnimalIds
        : expectedIds;
    if (expectedIds.length > 0) {
      const received = new Set(receivedIds);
      const missing = expectedIds.filter((id) => !received.has(id));
      if (missing.length > 0) {
        throw new BadRequestException(
          "Tous les animaux attendus doivent être confirmés"
        );
      }
    } else if (
      params.receivedHeadcount != null &&
      params.receivedHeadcount < 1
    ) {
      throw new BadRequestException("Nombre de sujets reçus invalide");
    }

    const resolvedWeight = resolveReceiptRealWeightKg({
      existingRealWeightKg: tx.realWeightKg?.toNumber() ?? null,
      realWeightKg: params.realWeightKg,
      animalWeights: params.animalWeights
    });
    if (tx.priceType === MarketplacePriceType.per_kg && resolvedWeight == null) {
      throw new BadRequestException(
        "Indiquez le poids réel mesuré à la réception pour recalculer le montant"
      );
    }

    const receiptMeta: Record<string, unknown> = {};
    if (params.animalWeights?.length) {
      receiptMeta.animalWeights = params.animalWeights;
    }
    if (params.receivedHeadcount != null) {
      receiptMeta.receivedHeadcount = params.receivedHeadcount;
    }
    if (params.notes?.trim()) {
      receiptMeta.userNotes = params.notes.trim();
    }
    const receiptNotesPayload =
      Object.keys(receiptMeta).length > 0 ? JSON.stringify(receiptMeta) : null;

    const nextStatus: MarketplaceTransactionStatus =
      MarketplaceTransactionStatus.BUYER_RECEIVED;
    await this.prisma.$transaction([
      this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: {
          status: nextStatus,
          buyerReceivedAt: receivedAt,
          receiptCondition: params.condition,
          receiptNotes: receiptNotesPayload,
          receivedAnimalIds: receivedIds,
          ...(resolvedWeight != null
            ? { realWeightKg: new Prisma.Decimal(resolvedWeight) }
            : {})
        }
      }),
      this.prisma.marketplaceListing.update({
        where: { id: tx.listingId },
        data: {
          deliveredAt: receivedAt
        }
      })
    ]);
    if (tx.isCredit) {
      await this.trySettleCreditAfterReceipt({
        transactionId: tx.id,
        offerId: tx.offerId,
        sellerUserId: tx.sellerUserId,
        buyerUserId: tx.buyerUserId,
        currency: tx.currency
      });
    } else {
      await this.settleTransaction(tx.id);
      void this.push.sendToUser(
        tx.sellerUserId,
        "Réception confirmée",
        "L'acheteur a confirmé la réception. Le paiement est en cours de versement.",
        { type: "marketplace_receipt_confirmed", transactionId: tx.id }
      );
      void this.push.sendToUser(
        tx.buyerUserId,
        "Transaction finalisée",
        "Merci pour votre confirmation. La transaction est en cours de clôture.",
        { type: "marketplace_receipt_confirmed", transactionId: tx.id }
      );
    }
    return this.getById(user, tx.id);
  }

  /**
   * Après réception crédit (retrait des animaux) : l'acompte détenu est versé
   * au vendeur, moins la commission. Le solde éventuel se règle ensuite en
   * direct entre acheteur et vendeur ; le vendeur confirme sa réception ou
   * signale un impayé après l'échéance (credit-offers.service).
   */
  private async trySettleCreditAfterReceipt(params: {
    transactionId: string;
    offerId: string;
    sellerUserId: string;
    buyerUserId: string;
    currency: string;
  }): Promise<void> {
    const offer = await this.prisma.marketplaceOffer.findUnique({
      where: { id: params.offerId }
    });
    if (!offer) {
      return;
    }
    const balanceDue = Number(offer.balanceAmount ?? 0);
    const balanceSettled = balanceDue <= 0 || offer.balancePaidDeclaredAt != null;

    if (balanceDue <= 0) {
      await this.prisma.marketplaceOffer.update({
        where: { id: params.offerId },
        data: {
          balancePaidAmount: offer.balancePaidAmount ?? new Prisma.Decimal(0),
          balanceConfirmedAt: offer.balanceConfirmedAt ?? new Date(),
          status: OfferStatus.completed,
          completedAt: offer.completedAt ?? new Date()
        }
      });
    }

    await this.settleCreditTransaction(params.transactionId);

    if (balanceSettled) {
      void this.push.sendToUser(
        params.sellerUserId,
        "Réception confirmée (crédit)",
        "L'acheteur a confirmé la récupération. Aucun solde restant — transaction en cours de clôture.",
        {
          type: "marketplace_credit_receipt_confirmed",
          transactionId: params.transactionId
        }
      );
      void this.push.sendToUser(
        params.buyerUserId,
        "Transaction crédit finalisée",
        "Réception confirmée. Aucun solde restant — clôture en cours.",
        {
          type: "marketplace_credit_receipt_confirmed",
          transactionId: params.transactionId
        }
      );
      return;
    }

    const currency = params.currency;
    const amountLabel = `${Math.round(balanceDue).toLocaleString("fr-FR")} ${currencyDisplayLabel(currency)}`;
    const dueLabel = offer.balanceDueAt
      ? ` avant le ${offer.balanceDueAt.toLocaleDateString("fr-FR")}`
      : "";
    void this.push.sendToUser(
      params.sellerUserId,
      "Acompte versé (crédit)",
      `L'acheteur a récupéré les animaux. L'acompte vous est versé, moins la commission. Solde de ${amountLabel} attendu de l'acheteur${dueLabel}.`,
      {
        type: "marketplace_credit_receipt_confirmed",
        transactionId: params.transactionId
      }
    );
    void this.push.sendToUser(
      params.buyerUserId,
      "Réception confirmée (crédit)",
      `Solde de ${amountLabel} à régler directement au vendeur${dueLabel}.`,
      {
        type: "marketplace_credit_balance_due",
        offerId: params.offerId,
        transactionId: params.transactionId
      }
    );
  }

  async openDeliveryDispute(
    user: User,
    transactionId: string,
    params: {
      disputeType: string;
      description: string;
      photoUrls?: string[];
    }
  ) {
    const tx = await this.requireParticipant(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "DELIVERY_DISPUTED",
      "Litige livraison impossible à ce stade"
    );
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: { status: MarketplaceTransactionStatus.DELIVERY_DISPUTED }
      }),
      this.prisma.marketplaceListing.update({
        where: { id: tx.listingId },
        data: {
          disputedAt: now
        }
      }),
      this.prisma.marketplaceDeliveryDispute.create({
        data: {
          listingId: tx.listingId,
          offerId: tx.offerId,
          transactionId: tx.id,
          raisedByUserId: user.id,
          disputeType: params.disputeType.trim(),
          description: params.description.trim(),
          photoUrls: (params.photoUrls ?? []) as Prisma.InputJsonValue
        }
      })
    ]);
    const peerId =
      user.id === tx.buyerUserId ? tx.sellerUserId : tx.buyerUserId;
    void this.push.sendToUser(
      peerId,
      "Litige livraison",
      "Un problème a été signalé sur la livraison. Vérifiez les détails.",
      { type: "marketplace_delivery_disputed", transactionId: tx.id }
    );
    const admins = await this.prisma.superAdmin.findMany({
      select: { userId: true }
    });
    for (const a of admins) {
      void this.push.sendToUser(
        a.userId,
        "Litige livraison marketplace",
        `Transaction ${tx.id} — suivi requis.`,
        { type: "marketplace_delivery_dispute_admin", transactionId: tx.id }
      );
    }
    return this.getById(user, tx.id);
  }

  async requireActiveTransactionIdForListing(
    user: User,
    listingId: string
  ): Promise<string> {
    const tx = await this.prisma.marketplaceTransaction.findFirst({
      where: {
        listingId,
        status: {
          notIn: [
            MarketplaceTransactionStatus.CANCELLED_BY_BUYER,
            MarketplaceTransactionStatus.CANCELLED_BY_SELLER,
            MarketplaceTransactionStatus.CANCELLED_SOLD_TO_OTHER,
            MarketplaceTransactionStatus.OFFER_EXPIRED,
            MarketplaceTransactionStatus.PAYMENT_FAILED,
            MarketplaceTransactionStatus.TRANSACTION_CLOSED
          ]
        }
      },
      orderBy: { createdAt: "desc" }
    });
    if (!tx) {
      throw new NotFoundException("Aucune transaction active pour cette annonce");
    }
    if (tx.buyerUserId !== user.id && tx.sellerUserId !== user.id) {
      throw new ForbiddenException("Accès refusé");
    }
    return tx.id;
  }

  async getTransactionStatusForListing(user: User, listingId: string) {
    const listing = await this.prisma.marketplaceListing.findUnique({
      where: { id: listingId },
      select: {
        id: true,
        status: true,
        reservedForBuyerUserId: true,
        shippedAt: true,
        deliveredAt: true,
        disputedAt: true,
        sellerUserId: true,
        animalIds: true,
        animalId: true
      }
    });
    if (!listing) {
      throw new NotFoundException("Annonce introuvable");
    }
    const tx = await this.prisma.marketplaceTransaction.findFirst({
      where: {
        listingId,
        status: {
          notIn: [
            MarketplaceTransactionStatus.CANCELLED_BY_BUYER,
            MarketplaceTransactionStatus.CANCELLED_BY_SELLER,
            MarketplaceTransactionStatus.CANCELLED_SOLD_TO_OTHER,
            MarketplaceTransactionStatus.OFFER_EXPIRED,
            MarketplaceTransactionStatus.PAYMENT_FAILED
          ]
        }
      },
      orderBy: { createdAt: "desc" }
    });
    if (!tx) {
      throw new NotFoundException("Aucune transaction active");
    }
    if (tx.buyerUserId !== user.id && tx.sellerUserId !== user.id) {
      throw new ForbiddenException("Accès refusé");
    }
    return {
      listing,
      transaction: await this.getById(user, tx.id),
      animalIds: this.listingAnimalIds(listing)
    };
  }

  async handleDeliveryReminders(): Promise<{ vendor: number; buyer: number }> {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    let vendor = 0;
    let buyer = 0;
    const heldTransactions = await this.prisma.marketplaceTransaction.findMany({
      where: {
        status: MarketplaceTransactionStatus.PAYMENT_HELD,
        updatedAt: { lte: threeDaysAgo }
      },
      select: { id: true, sellerUserId: true, listingId: true }
    });
    for (const tx of heldTransactions) {
      vendor += 1;
      void this.push.sendToUser(
        tx.sellerUserId,
        "Rappel envoi",
        "N'oubliez pas de proposer ou confirmer le rendez-vous de remise.",
        {
          type: "marketplace_remind_vendor_shipment",
          listingId: tx.listingId,
          transactionId: tx.id
        }
      );
    }
    const shipped = await this.prisma.marketplaceTransaction.findMany({
      where: {
        status: MarketplaceTransactionStatus.SELLER_SHIPPED,
        sellerShippedAt: { lte: threeDaysAgo }
      }
    });
    for (const tx of shipped) {
      buyer += 1;
      void this.push.sendToUser(
        tx.buyerUserId,
        "Rappel réception",
        "Avez-vous bien reçu vos animaux ? Confirmez la réception.",
        { type: "marketplace_remind_buyer_receipt", transactionId: tx.id }
      );
    }
    return { vendor, buyer };
  }

  async handleAutoDeliveryDisputes(): Promise<number> {
    const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const rows = await this.prisma.marketplaceTransaction.findMany({
      where: {
        status: MarketplaceTransactionStatus.SELLER_SHIPPED,
        sellerShippedAt: { lte: cutoff }
      }
    });
    for (const tx of rows) {
      if (!canTransition(tx.status, "DELIVERY_DISPUTE_AUTO").allowed) {
        continue;
      }
      const now = new Date();
      await this.prisma.$transaction([
        this.prisma.marketplaceTransaction.update({
          where: { id: tx.id },
          data: { status: MarketplaceTransactionStatus.DELIVERY_DISPUTED }
        }),
        this.prisma.marketplaceListing.update({
          where: { id: tx.listingId },
          data: { disputedAt: now }
        }),
        this.prisma.marketplaceDeliveryDispute.create({
          data: {
            listingId: tx.listingId,
            offerId: tx.offerId,
            transactionId: tx.id,
            raisedByUserId: tx.buyerUserId,
            disputeType: "Délai dépassé",
            description:
              "Aucune confirmation de réception dans les 14 jours suivant l'envoi.",
            photoUrls: []
          }
        })
      ]);
      void this.push.sendToUser(
        tx.sellerUserId,
        "Litige automatique",
        "Délai de confirmation de réception dépassé.",
        { type: "marketplace_delivery_disputed", transactionId: tx.id }
      );
      void this.push.sendToUser(
        tx.buyerUserId,
        "Litige automatique",
        "Délai de confirmation de réception dépassé.",
        { type: "marketplace_delivery_disputed", transactionId: tx.id }
      );
    }
    return rows.length;
  }

  private listingAnimalIds(
    listing: Pick<
      Prisma.MarketplaceListingGetPayload<object>,
      "animalId" | "animalIds"
    >
  ): string[] {
    const raw = listing.animalIds;
    const fromJson = Array.isArray(raw)
      ? raw.filter((v): v is string => typeof v === "string")
      : [];
    if (listing.animalId && !fromJson.includes(listing.animalId)) {
      return [listing.animalId, ...fromJson];
    }
    return fromJson;
  }

  async declareWeight(
    user: User,
    transactionId: string,
    dto: DeclareWeightDto
  ) {
    const tx = await this.requireBuyer(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "WEIGHT_DECLARED",
      "Le poids réel ne peut être déclaré qu'après confirmation du rendez-vous"
    );

    const listing = await this.prisma.marketplaceListing.findUnique({
      where: { id: tx.listingId },
      select: { animalId: true, animalIds: true, totalWeightKg: true }
    });
    const expectedAnimalIds = listing ? this.listingAnimalIds(listing) : [];
    const animalRows: BuyerAnimalWeightRow[] = (dto.animalWeights ?? []).map(
      (row: BuyerAnimalWeightDto) => ({
        animalId: row.animalId.trim(),
        weightKg: row.weightKg,
        photoUrl: row.photoUrl?.trim() || null
      })
    );

    if (expectedAnimalIds.length > 0) {
      if (animalRows.length === 0) {
        throw new BadRequestException(
          "Indiquez le poids de chaque animal reçu"
        );
      }
      const provided = new Set(animalRows.map((row) => row.animalId));
      const missing = expectedAnimalIds.filter((id) => !provided.has(id));
      if (missing.length > 0) {
        throw new BadRequestException(
          "Le poids de chaque animal attendu doit être renseigné"
        );
      }
    }

    let weight = resolveDeclaredBuyerWeightKg({
      animalWeights: animalRows,
      realWeightKg: dto.realWeightKg
    });

    if (tx.priceType === MarketplacePriceType.flat) {
      weight =
        tx.estimatedWeightKg?.toNumber() ??
        listing?.totalWeightKg?.toNumber() ??
        weight;
    }

    if (weight == null || !Number.isFinite(weight) || weight <= 0) {
      throw new BadRequestException("Poids invalide");
    }

    const legacyPhoto = dto.photoUrl?.trim() || null;
    const buyerAnimalWeightsJson =
      animalRows.length > 0
        ? animalRows
        : legacyPhoto
          ? [{ animalId: "_total", weightKg: weight, photoUrl: legacyPhoto }]
          : undefined;

    await this.prisma.marketplaceTransaction.update({
      where: { id: tx.id },
      data: {
        status: MarketplaceTransactionStatus.WEIGHT_DECLARED,
        realWeightKg: new Prisma.Decimal(weight),
        buyerAnimalWeights: buyerAnimalWeightsJson ?? Prisma.JsonNull,
        weightDeclaredByBuyerAt: new Date(),
        weightScalePhotoUrl: legacyPhoto,
        sellerDeclaredWeightKg: null,
        sellerWeightDeclaredAt: null,
        weightArbitrationRequestedAt: null,
        weightArbitrationRequestedByUserId: null
      }
    });
    void this.push.sendToUser(
      tx.sellerUserId,
      "Poids déclaré",
      `L'acheteur déclare un poids total de ${weight.toLocaleString("fr-FR")} kg. Confirmez ou indiquez votre pesée.`,
      { type: "marketplace_weight_declared", transactionId: tx.id }
    );
    return this.getById(user, tx.id);
  }

  async validateWeight(user: User, transactionId: string) {
    const tx = await this.requireSeller(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "WEIGHT_VALIDATED_BY_SELLER",
      "Aucun poids à valider à ce stade"
    );
    await this.markWeightValidatedBySeller(tx.id);
    return this.getById(user, tx.id);
  }

  /** @deprecated Route conservée — utiliser declareSellerWeight. */
  async disputeWeight(_user: User, _transactionId: string, _reason?: string) {
    throw new BadRequestException(
      "Indiquez votre pesée livrée via POST /weight/seller-declare avant toute contestation."
    );
  }

  async declareSellerWeight(
    user: User,
    transactionId: string,
    dto: DeclareSellerWeightDto
  ) {
    const tx = await this.requireSeller(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "WEIGHT_COUNTER_DECLARED",
      "Contestation impossible à ce stade de la transaction"
    );
    const buyerKg = tx.realWeightKg?.toNumber();
    if (buyerKg == null || buyerKg <= 0) {
      throw new BadRequestException("Poids acheteur manquant");
    }
    const sellerKg = dto.sellerDeclaredWeightKg;
    if (!Number.isFinite(sellerKg) || sellerKg <= 0) {
      throw new BadRequestException("Poids vendeur invalide");
    }

    const thresholds = await this.platformSettings.getWeightArbitrationThresholds();
    const diffKg = computeWeightDifferenceKg(buyerKg, sellerKg);
    const animalRows = parseBuyerAnimalWeights(tx.buyerAnimalWeights);
    const animalCount = Math.max(animalRows.length, 1);

    // Court-circuit : sous tolérance combinée (% + kg) → WEIGHT_VALIDATED direct
    // avec moyenne dans realWeightKg (même chemin calculateFinalAmount au settle).
    if (isWithinWeightTolerance(buyerKg, sellerKg, thresholds)) {
      const retainedKg = averageRetainedWeightKg(buyerKg, sellerKg);
      const tolKg = effectiveWeightToleranceKg(buyerKg, thresholds);
      const listingFarm = await this.prisma.marketplaceListing.findUnique({
        where: { id: tx.listingId },
        select: { farmId: true }
      });
      await this.markWeightValidatedBySeller(tx.id, {
        sellerDeclaredWeightKg: sellerKg,
        sellerPhotoUrl: dto.photoUrl,
        realWeightKg: retainedKg,
        autoTolerance: {
          actorUserId: user.id,
          farmId: listingFarm?.farmId ?? null,
          buyerKg,
          sellerKg,
          retainedKg,
          diffKg,
          toleranceKg: tolKg,
          tolerancePercent: thresholds.tolerancePercent
        }
      });
      return this.getById(user, tx.id);
    }

    await this.prisma.marketplaceTransaction.update({
      where: { id: tx.id },
      data: {
        status: MarketplaceTransactionStatus.WEIGHT_COUNTER_DECLARED,
        sellerDeclaredWeightKg: new Prisma.Decimal(sellerKg),
        sellerWeightDeclaredAt: new Date(),
        weightScalePhotoUrl: dto.photoUrl?.trim() || tx.weightScalePhotoUrl,
        weightArbitrationRequestedAt: null,
        weightArbitrationRequestedByUserId: null
      }
    });

    const diffLabel = diffKg.toLocaleString("fr-FR", {
      maximumFractionDigits: 1
    });
    const canArbitrate = canRequestWeightArbitration(
      diffKg,
      animalCount,
      thresholds,
      buyerKg
    );
    const buyerMsg = canArbitrate
      ? `Écart de ${diffLabel} kg. Vous pouvez demander un arbitrage ou accepter la pesée vendeur.`
      : `Écart de ${diffLabel} kg (sous le seuil d'arbitrage). Négociez ou validez avec le vendeur.`;
    void this.push.sendToUser(tx.buyerUserId, "Poids contesté", buyerMsg, {
      type: "marketplace_weight_counter_declared",
      transactionId: tx.id
    });
    void this.push.sendToUser(
      tx.sellerUserId,
      "Écart de poids enregistré",
      `Écart de ${diffLabel} kg avec l'acheteur.`,
      { type: "marketplace_weight_counter_declared", transactionId: tx.id }
    );
    return this.getById(user, tx.id);
  }

  async requestWeightArbitration(user: User, transactionId: string) {
    const tx = await this.requireParticipant(transactionId, user.id);
    this.assertCanTransition(
      tx.status,
      "WEIGHT_ARBITRATION_REQUESTED",
      "Arbitrage demandable uniquement après contre-déclaration vendeur"
    );
    const buyerKg = tx.realWeightKg?.toNumber();
    const sellerKg = tx.sellerDeclaredWeightKg?.toNumber();
    if (
      buyerKg == null ||
      sellerKg == null ||
      buyerKg <= 0 ||
      sellerKg <= 0
    ) {
      throw new BadRequestException("Poids acheteur/vendeur incomplets");
    }
    const thresholds = await this.platformSettings.getWeightArbitrationThresholds();
    const diffKg = computeWeightDifferenceKg(buyerKg, sellerKg);
    const animalRows = parseBuyerAnimalWeights(tx.buyerAnimalWeights);
    const animalCount = Math.max(animalRows.length, 1);
    if (!canRequestWeightArbitration(diffKg, animalCount, thresholds, buyerKg)) {
      const tolKg = effectiveWeightToleranceKg(buyerKg, thresholds);
      throw new BadRequestException(
        `Écart de ${diffKg.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg insuffisant pour un arbitrage (tolérance : ${tolKg.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} kg = max(${thresholds.tolerancePercent} %, ${thresholds.minDiffKg} kg) ; cumulé lot : ${thresholds.cumulativeMinDiffKg} kg).`
      );
    }

    await this.prisma.marketplaceTransaction.update({
      where: { id: tx.id },
      data: {
        status: MarketplaceTransactionStatus.WEIGHT_DISPUTED,
        weightDisputeOpenedAt: new Date(),
        weightArbitrationRequestedAt: new Date(),
        weightArbitrationRequestedByUserId: user.id
      }
    });

    void this.push.sendToUser(
      tx.buyerUserId,
      "Arbitrage poids demandé",
      "Un arbitrage plateforme a été demandé pour cette transaction.",
      { type: "marketplace_weight_disputed", transactionId: tx.id }
    );
    void this.push.sendToUser(
      tx.sellerUserId,
      "Arbitrage poids demandé",
      "Un arbitrage plateforme a été demandé pour cette transaction.",
      { type: "marketplace_weight_disputed", transactionId: tx.id }
    );
    const admins = await this.prisma.superAdmin.findMany({
      select: { userId: true }
    });
    for (const a of admins) {
      void this.push.sendToUser(
        a.userId,
        "Litige poids marketplace",
        `Transaction ${tx.id} — arbitrage requis.`,
        { type: "marketplace_dispute_admin", transactionId: tx.id }
      );
    }
    return this.getById(user, tx.id);
  }

  private async markWeightValidatedBySeller(
    transactionId: string,
    options?: {
      sellerDeclaredWeightKg?: number;
      sellerPhotoUrl?: string;
      /** Poids retenu (moyenne) — écrit dans realWeightKg pour calculateFinalAmount. */
      realWeightKg?: number;
      autoTolerance?: {
        actorUserId: string;
        farmId: string | null;
        buyerKg: number;
        sellerKg: number;
        retainedKg: number;
        diffKg: number;
        toleranceKg: number;
        tolerancePercent: number;
      };
    }
  ) {
    await this.prisma.marketplaceTransaction.update({
      where: { id: transactionId },
      data: {
        status: MarketplaceTransactionStatus.WEIGHT_VALIDATED,
        weightValidatedAt: new Date(),
        weightValidatedBy: WeightValidatedBy.seller,
        ...(options?.realWeightKg != null
          ? { realWeightKg: new Prisma.Decimal(options.realWeightKg) }
          : {}),
        ...(options?.sellerDeclaredWeightKg != null
          ? {
              sellerDeclaredWeightKg: new Prisma.Decimal(
                options.sellerDeclaredWeightKg
              ),
              sellerWeightDeclaredAt: new Date()
            }
          : {}),
        ...(options?.sellerPhotoUrl?.trim()
          ? { weightScalePhotoUrl: options.sellerPhotoUrl.trim() }
          : {})
      }
    });
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId }
    });
    if (!tx) {
      return;
    }

    if (options?.autoTolerance) {
      const a = options.autoTolerance;
      const retainedLabel = a.retainedKg.toLocaleString("fr-FR", {
        maximumFractionDigits: 2
      });
      const diffLabel = a.diffKg.toLocaleString("fr-FR", {
        maximumFractionDigits: 2
      });
      const tolLabel = a.toleranceKg.toLocaleString("fr-FR", {
        maximumFractionDigits: 2
      });
      await this.audit.record({
        actorUserId: a.actorUserId,
        farmId: a.farmId,
        action: AUDIT_ACTION.marketplaceWeightAutoTolerance,
        resourceType: "MarketplaceTransaction",
        resourceId: transactionId,
        metadata: {
          buyerWeightKg: a.buyerKg,
          sellerWeightKg: a.sellerKg,
          retainedWeightKg: a.retainedKg,
          diffKg: a.diffKg,
          toleranceKg: a.toleranceKg,
          tolerancePercent: a.tolerancePercent,
          note: `Validation automatique au poids moyen (écart ${diffLabel} kg ≤ tolérance ${tolLabel} kg)`
        }
      });
      const body = `Écart de pesée ${diffLabel} kg ≤ tolérance ${tolLabel} kg : validation automatique à ${retainedLabel} kg (moyenne). Le montant final suivra ce poids au règlement.`;
      void this.push.sendToUser(
        tx.buyerUserId,
        "Poids validé automatiquement",
        body,
        {
          type: "marketplace_weight_auto_tolerance",
          transactionId: tx.id,
          retainedWeightKg: String(a.retainedKg)
        }
      );
      void this.push.sendToUser(
        tx.sellerUserId,
        "Poids validé automatiquement",
        body,
        {
          type: "marketplace_weight_auto_tolerance",
          transactionId: tx.id,
          retainedWeightKg: String(a.retainedKg)
        }
      );
      if (tx.isCredit) {
        await this.creditOffers.onCreditWeightValidated(tx.id);
      }
      return;
    }

    if (tx.isCredit) {
      await this.creditOffers.onCreditWeightValidated(tx.id);
      return;
    }
    void this.push.sendToUser(
      tx.buyerUserId,
      "Poids confirmé",
      "Le vendeur a confirmé le poids. Il validera la remise des animaux.",
      { type: "marketplace_weight_validated", transactionId: tx.id }
    );
    void this.push.sendToUser(
      tx.sellerUserId,
      "Poids confirmé",
      "Confirmez la remise des animaux à l'acheteur.",
      { type: "marketplace_weight_validated", transactionId: tx.id }
    );
  }

  async arbitrateWeight(
    adminUserId: string,
    transactionId: string,
    arbitrationWeightKg: number
  ) {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId }
    });
    if (!tx) {
      throw new BadRequestException("Litige introuvable");
    }
    this.assertCanTransition(
      tx.status,
      "WEIGHT_ARBITRATED",
      "Litige introuvable"
    );
    if (!Number.isFinite(arbitrationWeightKg) || arbitrationWeightKg <= 0) {
      throw new BadRequestException("Poids arbitré invalide");
    }
    await this.prisma.marketplaceTransaction.update({
      where: { id: tx.id },
      data: {
        status: MarketplaceTransactionStatus.WEIGHT_VALIDATED,
        arbitrationWeightKg: new Prisma.Decimal(arbitrationWeightKg),
        weightValidatedAt: new Date(),
        weightValidatedBy: WeightValidatedBy.superadmin
      }
    });
    if (tx.isCredit) {
      await this.creditOffers.onCreditWeightValidated(tx.id);
    }
    return { ok: true };
  }

  /** Clôture escrow crédit après paiement du solde (avance + solde sur plateforme). */
  async settleCreditTransaction(transactionId: string): Promise<void> {
    const outcome = await this.locks.withLockResult(
      settlementLockKey({ id: transactionId, isCredit: true }),
      async () => {
        await this.runSettleCreditTransaction(transactionId);
      },
      SETTLEMENT_LOCK_TTL_MS
    );
    this.reportSettlementLockOutcome("settleCreditTransaction", transactionId, outcome);
  }

  /**
   * busy : un autre settle tourne (normal). unavailable : Redis KO — le
   * règlement n'a PAS eu lieu ; la tx reste reprenable (cron retryStuckSettlements
   * + retry admin). Jamais silencieux.
   */
  private reportSettlementLockOutcome(
    op: string,
    transactionId: string,
    outcome: LockRunOutcome
  ): void {
    if (outcome === "busy") {
      this.log.warn(`${op}: verrou occupé pour ${transactionId}`);
      return;
    }
    if (outcome === "unavailable") {
      this.log.error(
        `${op}: verrou indisponible (Redis) — règlement NON exécuté pour ${transactionId}, reprise automatique par le cron`
      );
      capturePaymentError(`${op}: settlement skipped — lock unavailable`, {
        transactionId
      });
    }
  }

  private async runSettleCreditTransaction(
    transactionId: string
  ): Promise<void> {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      include: { listing: true, offer: true }
    });
    if (!tx?.isCredit || !tx.offer) {
      return;
    }

    const SETTABLE_STATUSES: MarketplaceTransactionStatus[] = [
      MarketplaceTransactionStatus.WEIGHT_VALIDATED,
      MarketplaceTransactionStatus.BUYER_RECEIVED
    ];

    // Schéma crédit : l'acompte payé sur la plateforme est versé au vendeur
    // (moins la commission) dès le retrait ; le solde se règle en direct
    // entre acheteur et vendeur. La plateforme ne verse jamais que ce
    // qu'elle détient.
    const advanceHeld = Number(tx.blockedAmount);
    const balanceHeldOnPlatform = creditBalanceHeldOnPlatform(tx.offer);
    const totalHeld = advanceHeld + balanceHeldOnPlatform;
    const finalAmount =
      tx.finalAmount != null
        ? Number(tx.finalAmount)
        : calculateFinalAmount(tx);
    const amounts = creditSettlementAmounts({
      advanceHeld,
      balanceHeldOnPlatform,
      commissionRate: Number(tx.commissionRate),
      sellerCommissionRate: Number(tx.sellerCommissionRate ?? 0)
    });
    if (
      amounts.sellerReceivedAmount + amounts.totalCommissionAmount >
      totalHeld + 0.5
    ) {
      this.log.error(
        `settleCreditTransaction: versement ${amounts.sellerReceivedAmount} + commission ${amounts.totalCommissionAmount} > détenu ${totalHeld} — refusé (${transactionId})`
      );
      capturePaymentError("settleCreditTransaction: payout exceeds held funds", {
        transactionId
      });
      return;
    }

    if (tx.status === MarketplaceTransactionStatus.TRANSACTION_CLOSED) {
      await this.applySettlementFundMovements(tx, amounts);
      await this.finalizeSettlementSideEffects(tx, amounts, {
        settlementFinalAmount: totalHeld,
        skipNotifications: true
      });
      return;
    }

    if (!canTransition(tx.status, "CREDIT_TRANSACTION_SETTLED").allowed) {
      this.log.warn(
        `settleCreditTransaction: transition refusée depuis ${tx.status} (${transactionId})`
      );
      return;
    }

    await this.applySettlementFundMovements(tx, amounts);

    const closed = await this.prisma.marketplaceTransaction.updateMany({
      where: {
        id: transactionId,
        status: { in: SETTABLE_STATUSES }
      },
      data: {
        status: MarketplaceTransactionStatus.TRANSACTION_CLOSED,
        closedAt: new Date(),
        finalAmount: new Prisma.Decimal(finalAmount),
        commissionAmount: new Prisma.Decimal(amounts.commissionAmount),
        sellerCommissionAmount: new Prisma.Decimal(
          amounts.sellerCommissionAmount
        ),
        sellerReceivedAmount: new Prisma.Decimal(amounts.sellerReceivedAmount),
        buyerRefundAmount: new Prisma.Decimal(amounts.buyerRefundAmount),
        buyerAdditionalCharge: new Prisma.Decimal(
          amounts.buyerAdditionalCharge
        )
      }
    });
    if (closed.count === 0) {
      this.log.warn(
        `settleCreditTransaction: close concurrent échoué (${transactionId})`
      );
      return;
    }

    const closedTx = {
      ...tx,
      status: MarketplaceTransactionStatus.TRANSACTION_CLOSED
    };
    await this.finalizeSettlementSideEffects(closedTx, amounts, {
      settlementFinalAmount: totalHeld,
      skipNotifications: false
    });
  }

  async cancelByBuyer(user: User, transactionId: string) {
    const tx = await this.requireBuyer(transactionId, user.id);
    if (tx.status === MarketplaceTransactionStatus.CANCELLED_BY_BUYER) {
      return { ok: true };
    }
    this.assertCanTransition(
      tx.status,
      "BUYER_CANCEL",
      "Annulation impossible à ce stade"
    );
    const needsRefund = needsEscrowRefundOnCancel(tx.status);
    const cancelled = await this.refundAndCancelUnderLock(tx, {
      cancellable: CANCELLABLE_BY_BUYER,
      data: {
        status: MarketplaceTransactionStatus.CANCELLED_BY_BUYER,
        cancelledAt: new Date()
      }
    });
    if (!cancelled) {
      return { ok: true };
    }
    // Marquer l'offre comme annulée pour qu'elle disparaisse des dashboards
    await this.prisma.marketplaceOffer.update({
      where: { id: tx.offerId },
      data: { status: OfferStatus.cancelled }
    });
    if (needsRefund) {
      await this.decrementActiveOfferCount(tx.listingId);
    }
    await this.prisma.marketplaceListing.updateMany({
      where: {
        id: tx.listingId,
        status: {
          in: [
            ListingStatus.published,
            ListingStatus.reserved,
            ListingStatus.reserved_credit,
            ListingStatus.shipped,
            ListingStatus.delivered,
            ListingStatus.disputed
          ]
        }
      },
      data: {
        status: ListingStatus.published,
        reservedForBuyerUserId: null,
        shippedAt: null,
        deliveredAt: null,
        disputedAt: null
      }
    });
    const listing = await this.prisma.marketplaceListing.findUnique({
      where: { id: tx.listingId },
      select: { title: true }
    });
    void this.push.sendToUser(
      tx.sellerUserId,
      "Vente annulée",
      `L'acheteur a annulé la vente de « ${listing?.title ?? "votre annonce"} ». L'annonce est de nouveau disponible.`,
      { type: "marketplace_cancelled_buyer", transactionId: tx.id }
    );
    return { ok: true };
  }

  async cancelBySeller(user: User, listingId: string, reason?: string) {
    const listing = await this.prisma.marketplaceListing.findFirst({
      where: { id: listingId, sellerUserId: user.id }
    });
    if (!listing) {
      throw new NotFoundException("Annonce introuvable");
    }
    const active = await this.prisma.marketplaceTransaction.findMany({
      where: {
        listingId,
        status: { in: CANCELLABLE_BY_SELLER }
      }
    });
    let cancelledCount = 0;
    for (const tx of active) {
      if (!canTransition(tx.status, "SELLER_CANCEL").allowed) {
        continue;
      }
      const cancelled = await this.refundAndCancelUnderLock(tx, {
        cancellable: CANCELLABLE_BY_SELLER,
        data: {
          status: MarketplaceTransactionStatus.CANCELLED_BY_SELLER,
          cancelledAt: new Date(),
          cancelReason: reason?.trim() || null
        }
      });
      if (!cancelled) {
        continue;
      }
      cancelledCount += 1;
      // Marquer l'offre comme annulée pour qu'elle disparaisse des dashboards
      await this.prisma.marketplaceOffer.update({
        where: { id: tx.offerId },
        data: { status: OfferStatus.cancelled }
      });
      const amountLabel = `${Math.round(cancelled.refunded).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}`;
      void this.push.sendToUser(
        tx.buyerUserId,
        "Vente annulée",
        `Le vendeur a annulé. Votre paiement de ${amountLabel} sera remboursé sous 24 h.`,
        { type: "marketplace_cancelled_seller", transactionId: tx.id }
      );
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        reputationScore: { decrement: 1 },
        cancelledAsSellerCount: { increment: 1 }
      }
    });
    await this.prisma.marketplaceListing.update({
      where: { id: listingId },
      data: { activeOfferCount: 0, status: ListingStatus.cancelled }
    });
    return { cancelled: cancelledCount };
  }

  /**
   * Annulation avec remboursement escrow, sous le verrou de règlement.
   * - relit la transaction sous verrou (un settle ou un litige a pu passer) ;
   * - rembourse TOUT ce qui est détenu (avance + solde crédit déjà bloqué),
   *   via le même chemin idempotent que les litiges (pas de double
   *   remboursement, conflit si des fonds ont déjà été versés au vendeur) ;
   * - transition conditionnelle (count vérifié).
   * Retourne null si la transaction n'est plus annulable.
   */
  private async refundAndCancelUnderLock(
    tx: { id: string; isCredit: boolean },
    params: {
      cancellable: readonly MarketplaceTransactionStatus[];
      data: Prisma.MarketplaceTransactionUpdateManyMutationInput;
    }
  ): Promise<{ refunded: number } | null> {
    let result: { refunded: number } | null = null;
    const outcome = await this.locks.withLockResult(
      settlementLockKey(tx),
      async () => {
        const fresh = await this.prisma.marketplaceTransaction.findUnique({
          where: { id: tx.id }
        });
        if (!fresh || !params.cancellable.includes(fresh.status)) {
          return;
        }
        let refunded = 0;
        if (needsEscrowRefundOnCancel(fresh.status)) {
          refunded = await this.escrowHeldTotal(fresh);
          await this.applyDisputeFundMovements(fresh, {
            buyerRefund: refunded,
            sellerNet: 0,
            commission: 0
          });
        }
        const claimed = await this.prisma.marketplaceTransaction.updateMany({
          where: { id: fresh.id, status: { in: [...params.cancellable] } },
          data: {
            ...params.data,
            ...(refunded > 0
              ? { buyerRefundAmount: new Prisma.Decimal(refunded) }
              : {})
          }
        });
        if (claimed.count === 1) {
          result = { refunded };
        }
      },
      SETTLEMENT_LOCK_TTL_MS
    );
    if (outcome === "busy") {
      throw new ConflictException(
        "Un règlement est déjà en cours sur cette transaction — réessayez dans un instant"
      );
    }
    if (outcome === "unavailable") {
      capturePaymentError("annulation: verrou de règlement indisponible", {
        transactionId: tx.id
      });
      throw new ServiceUnavailableException(
        "Verrou de règlement indisponible — réessayez plus tard"
      );
    }
    return result;
  }

  async handleExpiredPayments(): Promise<number> {
    const now = new Date();
    const expired = await this.prisma.marketplaceTransaction.findMany({
      where: {
        status: MarketplaceTransactionStatus.PAYMENT_PENDING,
        offerExpiresAt: { lt: now }
      }
    });
    for (const tx of expired) {
      if (!canTransition(tx.status, "OFFER_EXPIRED").allowed) {
        continue;
      }
      await this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: { status: MarketplaceTransactionStatus.OFFER_EXPIRED, cancelledAt: now }
      });
      await this.prisma.marketplaceOffer.update({
        where: { id: tx.offerId },
        data: { status: OfferStatus.rejected }
      });
      await this.prisma.marketplaceListing.updateMany({
        where: { id: tx.listingId },
        data: {
          reservedForBuyerUserId: null
        }
      });
      void this.push.sendToUser(
        tx.buyerUserId,
        "Offre expirée",
        "Votre offre a expiré faute de paiement. Le sujet est de nouveau disponible.",
        { type: "marketplace_offer_expired", transactionId: tx.id }
      );
    }
    return expired.length;
  }

  async handleAutoValidateWeights(): Promise<number> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const rows = await this.prisma.marketplaceTransaction.findMany({
      where: {
        status: MarketplaceTransactionStatus.WEIGHT_DECLARED,
        weightDeclaredByBuyerAt: { lte: cutoff }
      }
    });
    for (const tx of rows) {
      if (!canTransition(tx.status, "WEIGHT_AUTO_VALIDATED").allowed) {
        continue;
      }
      await this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: {
          status: MarketplaceTransactionStatus.WEIGHT_VALIDATED,
          weightValidatedAt: new Date(),
          weightValidatedBy: WeightValidatedBy.auto
        }
      });
      void this.push.sendToUser(
        tx.buyerUserId,
        "Poids validé",
        "Poids validé automatiquement. Le vendeur peut confirmer la remise.",
        { type: "marketplace_weight_auto_validated", transactionId: tx.id }
      );
      void this.push.sendToUser(
        tx.sellerUserId,
        "Poids validé",
        "Poids validé automatiquement. Confirmez la remise des animaux.",
        { type: "marketplace_weight_auto_validated", transactionId: tx.id }
      );
    }
    return rows.length;
  }

  async settleTransaction(transactionId: string): Promise<void> {
    const outcome = await this.locks.withLockResult(
      settlementLockKey({ id: transactionId, isCredit: false }),
      async () => {
        await this.runSettleTransaction(transactionId);
      },
      SETTLEMENT_LOCK_TTL_MS
    );
    this.reportSettlementLockOutcome("settleTransaction", transactionId, outcome);
  }

  private async runSettleTransaction(transactionId: string): Promise<void> {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      include: { listing: true, offer: true }
    });
    if (!tx) {
      return;
    }
    if (tx.isCredit) {
      return;
    }

    const blocked = Number(tx.blockedAmount);
    const rate = Number(tx.commissionRate);
    let settlementFinalAmount = calculateFinalAmount(tx);
    let amounts = settlementAmounts({
      blockedAmount: blocked,
      finalAmount: settlementFinalAmount,
      commissionRate: rate,
      buyerPaysCommission: tx.buyerPaysCommission,
      sellerCommissionRate: Number(tx.sellerCommissionRate ?? 0)
    });

    if (tx.status === MarketplaceTransactionStatus.TRANSACTION_CLOSED) {
      const storedFinal =
        tx.finalAmount != null ? Number(tx.finalAmount) : settlementFinalAmount;
      const recoveryAmounts =
        tx.sellerReceivedAmount != null
          ? settlementAmounts({
              blockedAmount: blocked,
              finalAmount: storedFinal,
              commissionRate: rate,
              buyerPaysCommission: tx.buyerPaysCommission,
              sellerCommissionRate: Number(tx.sellerCommissionRate ?? 0)
            })
          : amounts;
      await this.applySettlementFundMovements(tx, recoveryAmounts);
      if (tx.sellerReceivedAmount == null || tx.buyerRefundAmount == null) {
        await this.prisma.marketplaceTransaction.update({
          where: { id: tx.id },
          data: {
            finalAmount: new Prisma.Decimal(storedFinal),
            commissionAmount: new Prisma.Decimal(
              recoveryAmounts.commissionAmount
            ),
            sellerCommissionAmount: new Prisma.Decimal(
              recoveryAmounts.sellerCommissionAmount
            ),
            sellerReceivedAmount: new Prisma.Decimal(
              recoveryAmounts.sellerReceivedAmount
            ),
            buyerRefundAmount: new Prisma.Decimal(
              recoveryAmounts.buyerRefundAmount
            ),
            buyerAdditionalCharge: new Prisma.Decimal(
              recoveryAmounts.buyerAdditionalCharge
            )
          }
        });
      }
      await this.finalizeSettlementSideEffects(tx, recoveryAmounts, {
        settlementFinalAmount: storedFinal,
        skipNotifications: true
      });
      return;
    }

    if (!canTransition(tx.status, "TRANSACTION_SETTLED").allowed) {
      this.log.warn(
        `settleTransaction: transition refusée depuis ${tx.status} (${transactionId})`
      );
      return;
    }

    if (amounts.buyerAdditionalCharge > 0) {
      const charged = await this.escrow.chargeAdditional(
        tx.id,
        tx.buyerUserId,
        amounts.buyerAdditionalCharge,
        tx.currency
      );
      if (!charged) {
        settlementFinalAmount = calculateFinalAmountAtEstimatedWeight(tx);
        amounts = settlementAmounts({
          blockedAmount: blocked,
          finalAmount: settlementFinalAmount,
          commissionRate: rate,
          buyerPaysCommission: tx.buyerPaysCommission,
          sellerCommissionRate: Number(tx.sellerCommissionRate ?? 0)
        });
        const extraLabel = `${Math.round(
          calculateFinalAmount(tx) - settlementFinalAmount
        ).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}`;
        void this.push.sendToUser(
          tx.buyerUserId,
          "Complément à régler au vendeur",
          `Le poids réel dépasse l'estimation. Réglez ${extraLabel} au vendeur (espèces ou mobile money).`,
          {
            type: "marketplace_additional_charge_due",
            transactionId: tx.id,
            amount: String(calculateFinalAmount(tx) - settlementFinalAmount)
          }
        );
        void this.push.sendToUser(
          tx.sellerUserId,
          "Complément dû par l'acheteur",
          `L'acheteur doit vous verser ${extraLabel} hors plateforme (poids réel supérieur).`,
          {
            type: "marketplace_additional_charge_due",
            transactionId: tx.id,
            amount: String(calculateFinalAmount(tx) - settlementFinalAmount)
          }
        );
      }
    }

    // Fonds d'abord (idempotents) — puis close — puis side-effects + facture.
    // Évite le chemin priorRelease qui fermait + facturait sans finir le travail.
    await this.applySettlementFundMovements(tx, amounts);

    const closed = await this.prisma.marketplaceTransaction.updateMany({
      where: {
        id: tx.id,
        status: MarketplaceTransactionStatus.BUYER_RECEIVED
      },
      data: {
        status: MarketplaceTransactionStatus.TRANSACTION_CLOSED,
        closedAt: new Date(),
        finalAmount: new Prisma.Decimal(settlementFinalAmount),
        commissionAmount: new Prisma.Decimal(amounts.commissionAmount),
        sellerCommissionAmount: new Prisma.Decimal(
          amounts.sellerCommissionAmount
        ),
        sellerReceivedAmount: new Prisma.Decimal(amounts.sellerReceivedAmount),
        buyerRefundAmount: new Prisma.Decimal(amounts.buyerRefundAmount),
        buyerAdditionalCharge: new Prisma.Decimal(
          amounts.buyerAdditionalCharge
        )
      }
    });
    if (closed.count === 0) {
      this.log.warn(
        `settleTransaction: close concurrent échoué (${transactionId})`
      );
      return;
    }

    const closedTx = {
      ...tx,
      status: MarketplaceTransactionStatus.TRANSACTION_CLOSED
    };
    await this.finalizeSettlementSideEffects(closedTx, amounts, {
      settlementFinalAmount,
      skipNotifications: false
    });
  }

  private async hasFundMovement(
    transactionId: string,
    kind: MarketplaceFundMovementKind
  ): Promise<boolean> {
    const row = await this.prisma.marketplaceFundMovement.findFirst({
      where: { transactionId, kind },
      select: { id: true }
    });
    return Boolean(row);
  }

  /** Refund / release / commission — idempotents via mouvements existants. */
  private async applySettlementFundMovements(
    tx: {
      id: string;
      buyerUserId: string;
      sellerUserId: string;
      currency: string;
      paymentProviderRef: string | null;
      paymentMethod: MarketplacePaymentMethod | null;
    },
    amounts: ReturnType<typeof settlementAmounts>
  ): Promise<void> {
    if (
      amounts.buyerRefundAmount > 0 &&
      !(await this.hasFundMovement(
        tx.id,
        MarketplaceFundMovementKind.REFUND_BUYER
      ))
    ) {
      await this.escrow.refundBuyer(
        tx.id,
        tx.buyerUserId,
        amounts.buyerRefundAmount,
        tx.currency,
        tx.paymentProviderRef,
        tx.paymentMethod
      );
    }

    if (
      !(await this.hasFundMovement(
        tx.id,
        MarketplaceFundMovementKind.RELEASE_TO_SELLER
      ))
    ) {
      await this.escrow.releaseFundsToSeller(
        tx.id,
        tx.sellerUserId,
        amounts.sellerReceivedAmount,
        tx.currency,
        tx.paymentMethod
      );
    }

    if (
      amounts.totalCommissionAmount > 0 &&
      !(await this.hasFundMovement(
        tx.id,
        MarketplaceFundMovementKind.COMMISSION
      ))
    ) {
      await this.escrow.collectCommission(
        tx.id,
        amounts.totalCommissionAmount,
        tx.currency
      );
    }
  }

  private async isSettlementComplete(
    transactionId: string,
    listingId: string,
    amounts: ReturnType<typeof settlementAmounts>
  ): Promise<boolean> {
    const [tx, listing, hasRelease, hasRefund] = await Promise.all([
      this.prisma.marketplaceTransaction.findUnique({
        where: { id: transactionId },
        select: { status: true }
      }),
      this.prisma.marketplaceListing.findUnique({
        where: { id: listingId },
        select: { status: true }
      }),
      this.hasFundMovement(
        transactionId,
        MarketplaceFundMovementKind.RELEASE_TO_SELLER
      ),
      amounts.buyerRefundAmount > 0
        ? this.hasFundMovement(
            transactionId,
            MarketplaceFundMovementKind.REFUND_BUYER
          )
        : Promise.resolve(true)
    ]);
    return (
      tx?.status === MarketplaceTransactionStatus.TRANSACTION_CLOSED &&
      listing?.status === ListingStatus.sold &&
      hasRelease &&
      hasRefund
    );
  }

  /**
   * Délitage, offre, revenus, transfert, remboursements concurrents, notifs, facture.
   * La facture n'est émise que si le règlement est vérifiable (release + refund + sold).
   */
  private async finalizeSettlementSideEffects(
    tx: Prisma.MarketplaceTransactionGetPayload<{
      include: { listing: true; offer: true };
    }>,
    amounts: ReturnType<typeof settlementAmounts>,
    options: { settlementFinalAmount: number; skipNotifications: boolean }
  ): Promise<void> {
    try {
      await this.prisma.platformRevenue.create({
        data: {
          transactionId: tx.id,
          sellerId: tx.sellerUserId,
          buyerId: tx.buyerUserId,
          grossAmount: new Prisma.Decimal(options.settlementFinalAmount),
          commissionRate: tx.commissionRate,
          commissionAmount: new Prisma.Decimal(amounts.totalCommissionAmount)
        }
      });
    } catch (e) {
      if (
        !(
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        )
      ) {
        throw e;
      }
    }

    // Crédit : la TX se clôt au retrait (acompte versé) alors que le solde
    // reste dû en direct — l'offre reste ouverte jusqu'à confirmation du
    // vendeur ou impayé déclaré (credit-offers.service).
    await this.prisma.marketplaceOffer.updateMany({
      where: {
        id: tx.offerId,
        status: {
          notIn: tx.isCredit
            ? [OfferStatus.completed, ...CREDIT_BALANCE_OPEN_OFFER_STATUSES]
            : [OfferStatus.completed]
        }
      },
      data: { status: OfferStatus.completed, completedAt: new Date() }
    });

    const seller = await this.prisma.user.findUnique({
      where: { id: tx.sellerUserId }
    });
    if (seller) {
      const weightKg =
        tx.arbitrationWeightKg?.toNumber() ??
        tx.realWeightKg?.toNumber() ??
        tx.estimatedWeightKg?.toNumber() ??
        0;
      try {
        await this.listings.completeHandover(seller, tx.listingId, {
          offerId: tx.offerId,
          soldWeightKg: weightKg,
          totalPrice: amounts.sellerReceivedAmount,
          soldAt: new Date().toISOString()
        });
      } catch (e) {
        this.log.warn(
          `handover after settle ${tx.id}: ${(e as Error).message}`
        );
      }
    }

    // Toujours forcer sold + compteurs, même si completeHandover a déjà passé en sold
    // sans remettre activeOfferCount à 0.
    await this.prisma.marketplaceListing.update({
      where: { id: tx.listingId },
      data: {
        status: ListingStatus.sold,
        activeOfferCount: 0,
        reservedForBuyerUserId: null
      }
    });

    await this.routePostCloseBuyerTransfer(tx);
    await this.refundOtherHeldTransactions(tx.listingId, tx.id);

    if (!options.skipNotifications) {
      const sellerLabel = `${Math.round(amounts.sellerReceivedAmount).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}`;
      void this.push.sendToUser(
        tx.sellerUserId,
        "Transaction finalisée",
        `Paiement reçu : ${sellerLabel}. Transaction finalisée.`,
        { type: "marketplace_transaction_closed", transactionId: tx.id }
      );
      const refundNote =
        amounts.buyerRefundAmount > 0
          ? ` Remboursement de ${Math.round(amounts.buyerRefundAmount).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)} en cours.`
          : "";
      void this.push.sendToUser(
        tx.buyerUserId,
        "Transaction finalisée",
        `Transaction finalisée.${refundNote}`,
        { type: "marketplace_transaction_closed", transactionId: tx.id }
      );
    }

    const complete = await this.isSettlementComplete(
      tx.id,
      tx.listingId,
      amounts
    );
    if (complete) {
      void this.receipts.generateReceipt(tx.id);
    } else {
      this.log.warn(
        `settle: facture différée — règlement incomplet (${tx.id})`
      );
    }
  }

  private async routePostCloseBuyerTransfer(
    tx: Prisma.MarketplaceTransactionGetPayload<{
      include: { listing: true; offer: true };
    }>
  ): Promise<void> {
    const existing = await this.prisma.marketplacePendingTransfer.findFirst({
      where: { transactionId: tx.id },
      select: { id: true }
    });
    if (existing) {
      return;
    }

    const profile = await this.buyerProfiles.detect(
      tx.buyerUserId,
      tx.offer.buyerFarmId
    );
    const animalIds = this.listingAnimalIds(tx.listing);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    if (profile.kind === "PLATFORM_USER_WITH_FARM") {
      await this.prisma.marketplacePendingTransfer.create({
        data: {
          transactionId: tx.id,
          buyerUserId: tx.buyerUserId,
          buyerFarmId: profile.buyerFarmId,
          animalIds,
          expiresAt
        }
      });
      void this.push.sendToUser(
        tx.buyerUserId,
        "🐷 Vos animaux sont prêts",
        "La transaction est close. Vos animaux vont être ajoutés à votre cheptel.",
        {
          type: "marketplace_pending_transfer",
          transactionId: tx.id,
          ...(profile.buyerFarmId
            ? { buyerFarmId: profile.buyerFarmId }
            : {})
        }
      );
      return;
    }

    if (profile.kind === "PLATFORM_USER_WITHOUT_FARM") {
      await this.prisma.marketplacePendingTransfer.create({
        data: {
          transactionId: tx.id,
          buyerUserId: tx.buyerUserId,
          buyerFarmId: null,
          animalIds,
          expiresAt
        }
      });
      void this.push.sendToUser(
        tx.buyerUserId,
        "🐷 Finalisez votre cheptel",
        "La transaction est close. Créez ou rejoignez une ferme pour récupérer vos animaux.",
        { type: "marketplace_pending_transfer_onboarding", transactionId: tx.id }
      );
      return;
    }

    void this.push.sendToUser(
      tx.buyerUserId,
      "✅ Achat confirmé",
      "Votre achat est confirmé.",
      { type: "marketplace_transaction_closed_buyer", transactionId: tx.id }
    );
  }

  private async refundOtherHeldTransactions(
    listingId: string,
    winningTransactionId: string
  ): Promise<void> {
    const others = await this.prisma.marketplaceTransaction.findMany({
      where: {
        listingId,
        id: { not: winningTransactionId },
        status: { in: ACTIVE_ESCROW_STATUSES }
      }
    });
    for (const tx of others) {
      if (!canTransition(tx.status, "CANCELLED_SOLD_TO_OTHER").allowed) {
        continue;
      }
      await this.escrow.refundBuyer(
        tx.id,
        tx.buyerUserId,
        Number(tx.blockedAmount),
        tx.currency,
        tx.paymentProviderRef,
        tx.paymentMethod
      );
      await this.prisma.marketplaceTransaction.update({
        where: { id: tx.id },
        data: {
          status: MarketplaceTransactionStatus.CANCELLED_SOLD_TO_OTHER,
          cancelledAt: new Date(),
          buyerRefundAmount: tx.blockedAmount
        }
      });
      const amountLabel = `${Math.round(Number(tx.blockedAmount)).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}`;
      void this.push.sendToUser(
        tx.buyerUserId,
        "Sujet vendu ailleurs",
        `Ce sujet a été vendu à un autre acheteur. Votre paiement de ${amountLabel} sera remboursé sous 24 h.`,
        { type: "marketplace_cancelled_sold_to_other", transactionId: tx.id }
      );
    }
  }

  private async decrementActiveOfferCount(listingId: string) {
    await this.prisma.marketplaceListing.update({
      where: { id: listingId },
      data: { activeOfferCount: { decrement: 1 } }
    });
  }

  private async claimPaymentHeld(
    transactionId: string,
    providerRef: string
  ): Promise<boolean> {
    const claimed = await this.prisma.marketplaceTransaction.updateMany({
      where: {
        id: transactionId,
        status: MarketplaceTransactionStatus.PAYMENT_PENDING
      },
      data: {
        status: MarketplaceTransactionStatus.PAYMENT_HELD,
        paymentConfirmedAt: new Date(),
        paymentProviderRef: providerRef
      }
    });
    if (claimed.count === 1) {
      await this.onPaymentHeldSideEffects(transactionId);
      return true;
    }
    return false;
  }

  /** Effets métier après passage en PAYMENT_HELD (REST ou webhook GeniusPay). */
  private async onPaymentHeldSideEffects(transactionId: string): Promise<void> {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      include: { listing: { select: { title: true } } }
    });
    if (!tx) {
      return;
    }

    await this.prisma.marketplaceListing.update({
      where: { id: tx.listingId },
      data: { activeOfferCount: { increment: 1 } }
    });

    const amountLabel = `${Math.round(Number(tx.blockedAmount)).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}`;
    if (tx.isCredit) {
      await this.prisma.marketplaceOffer.update({
        where: { id: tx.offerId },
        data: {
          status: OfferStatus.advance_confirmed,
          advanceConfirmedAt: new Date(),
          advancePaymentMode: "escrow"
        }
      });
      void this.push.sendToUser(
        tx.buyerUserId,
        "Avance sécurisée",
        `${amountLabel} est bloqué sur la plateforme jusqu'à la livraison.`,
        { type: "marketplace_credit_advance_held", transactionId: tx.id }
      );
      void this.push.sendToUser(
        tx.sellerUserId,
        "Avance en escrow",
        `L'acheteur a sécurisé ${amountLabel} sur la plateforme. Coordonnez la remise des animaux.`,
        { type: "marketplace_credit_advance_held_seller", transactionId: tx.id }
      );
      return;
    }

    void this.push.sendToUser(
      tx.sellerUserId,
      "Paiement sécurisé",
      `Un acheteur a sécurisé ${amountLabel} pour « ${tx.listing?.title ?? "votre annonce"} ». Coordonnez la livraison.`,
      { type: "marketplace_payment_held", transactionId: tx.id, listingId: tx.listingId }
    );
    // Confirmation acheteur (vente standard) — moment de confiance escrow.
    // Branche crédit : return ci-dessus → pas de double notification.
    void this.push.sendToUser(
      tx.buyerUserId,
      "Paiement sécurisé",
      `${amountLabel} est bloqué en sécurité sur la plateforme jusqu'à la réception et la validation du poids.`,
      {
        type: "marketplace_payment_held_buyer",
        transactionId: tx.id,
        listingId: tx.listingId
      }
    );
  }

  private assertCanTransition(
    status: MarketplaceTransactionStatus,
    event: MarketplaceTransactionEvent,
    message: string
  ): void {
    if (!canTransition(status, event).allowed) {
      throw new BadRequestException(message);
    }
  }

  private async requireBuyer(transactionId: string, userId: string) {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId }
    });
    if (!tx) throw new NotFoundException("Transaction introuvable");
    if (tx.buyerUserId !== userId) throw new ForbiddenException();
    return tx;
  }

  private async requireSeller(transactionId: string, userId: string) {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId }
    });
    if (!tx) throw new NotFoundException("Transaction introuvable");
    if (tx.sellerUserId !== userId) throw new ForbiddenException();
    return tx;
  }

  private async requireParticipant(transactionId: string, userId: string) {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId }
    });
    if (!tx) throw new NotFoundException("Transaction introuvable");
    if (tx.buyerUserId !== userId && tx.sellerUserId !== userId) {
      throw new ForbiddenException();
    }
    return tx;
  }

  private serializePendingTransfer(
    pending: Prisma.MarketplacePendingTransferGetPayload<object>
  ) {
    return {
      id: pending.id,
      transactionId: pending.transactionId,
      buyerFarmId: pending.buyerFarmId,
      animalIds: Array.isArray(pending.animalIds)
        ? pending.animalIds.filter((v): v is string => typeof v === "string")
        : [],
      expiresAt: pending.expiresAt.toISOString(),
      completedAt: pending.completedAt?.toISOString() ?? null,
      cancelledAt: pending.cancelledAt?.toISOString() ?? null,
      createdAt: pending.createdAt.toISOString()
    };
  }

  private serialize(
    tx: Awaited<
      ReturnType<PrismaService["marketplaceTransaction"]["findUnique"]>
    > & {
      listing?: {
        id: string;
        title: string;
        category: string | null;
        status?: ListingStatus;
        animalId?: string | null;
        animalIds?: Prisma.JsonValue;
      };
      receipt?: {
        id: string;
        receiptNumber: string;
        generatedAt: Date;
      } | null;
      pendingTransfers?: Prisma.MarketplacePendingTransferGetPayload<object>[];
    }
  ) {
    if (!tx) return null;
    const pending = tx.pendingTransfers?.[0] ?? null;
    const deadline = escrowDeadlineAt(tx);
    return {
      id: tx.id,
      listingId: tx.listingId,
      offerId: tx.offerId,
      buyerUserId: tx.buyerUserId,
      sellerUserId: tx.sellerUserId,
      status: tx.status,
      priceType: tx.priceType,
      agreedPricePerKg: tx.agreedPricePerKg ? Number(tx.agreedPricePerKg) : null,
      agreedFlatPrice: tx.agreedFlatPrice ? Number(tx.agreedFlatPrice) : null,
      estimatedWeightKg: tx.estimatedWeightKg
        ? Number(tx.estimatedWeightKg)
        : null,
      blockedAmount: Number(tx.blockedAmount),
      finalAmount: tx.finalAmount ? Number(tx.finalAmount) : null,
      realWeightKg: tx.realWeightKg ? Number(tx.realWeightKg) : null,
      sellerDeclaredWeightKg: tx.sellerDeclaredWeightKg
        ? Number(tx.sellerDeclaredWeightKg)
        : null,
      sellerWeightDeclaredAt:
        tx.sellerWeightDeclaredAt?.toISOString() ?? null,
      buyerAnimalWeights: parseBuyerAnimalWeights(tx.buyerAnimalWeights),
      weightScalePhotoUrl: tx.weightScalePhotoUrl ?? null,
      pickupDate: tx.pickupDate?.toISOString().slice(0, 10) ?? null,
      pickupLocation: tx.pickupLocation,
      sellerShippedAt: tx.sellerShippedAt?.toISOString() ?? null,
      shipmentMethod: tx.shipmentMethod,
      shipmentNotes: tx.shipmentNotes,
      buyerReceivedAt: tx.buyerReceivedAt?.toISOString() ?? null,
      receiptCondition: tx.receiptCondition,
      receiptNotes: tx.receiptNotes,
      receivedAnimalIds: Array.isArray(tx.receivedAnimalIds)
        ? tx.receivedAnimalIds.filter((v): v is string => typeof v === "string")
        : [],
      listingStatus:
        tx.listing && "status" in tx.listing ? tx.listing.status ?? null : null,
      listingAnimalIds:
        tx.listing && "animalIds" in tx.listing
          ? this.listingAnimalIds(
              tx.listing as Pick<
                Prisma.MarketplaceListingGetPayload<object>,
                "animalId" | "animalIds"
              >
            )
          : [],
      currency: tx.currency,
      offerExpiresAt: tx.offerExpiresAt.toISOString(),
      deadlineAt: deadline?.toISOString() ?? null,
      timeoutOutcomeKey: deadline ? escrowTimeoutOutcomeKey(tx.status) : null,
      listingTitle: tx.listing?.title ?? null,
      receiptGenerationStatus: tx.receiptGenerationStatus,
      receipt: tx.receipt
        ? {
            id: tx.receipt.id,
            receiptNumber: tx.receipt.receiptNumber,
            generatedAt: tx.receipt.generatedAt.toISOString()
          }
        : null,
      pendingTransfer: pending ? this.serializePendingTransfer(pending) : null,
      isCredit: tx.isCredit ?? false,
      buyerPaysCommission: tx.buyerPaysCommission ?? false,
      commissionRate: Number(tx.commissionRate),
      platformFeeEstimate: estimatePlatformFee({
        priceType: tx.priceType,
        agreedPricePerKg: tx.agreedPricePerKg ? Number(tx.agreedPricePerKg) : null,
        agreedFlatPrice: tx.agreedFlatPrice ? Number(tx.agreedFlatPrice) : null,
        estimatedWeightKg: tx.estimatedWeightKg ? Number(tx.estimatedWeightKg) : null,
        commissionRate: Number(tx.commissionRate)
      }),
      sellerCommissionRate: Number(tx.sellerCommissionRate ?? 0),
      sellerPlatformFeeEstimate: estimatePlatformFee({
        priceType: tx.priceType,
        agreedPricePerKg: tx.agreedPricePerKg ? Number(tx.agreedPricePerKg) : null,
        agreedFlatPrice: tx.agreedFlatPrice ? Number(tx.agreedFlatPrice) : null,
        estimatedWeightKg: tx.estimatedWeightKg ? Number(tx.estimatedWeightKg) : null,
        commissionRate: Number(tx.sellerCommissionRate ?? 0)
      }),
      sellerCommissionAmount: tx.sellerCommissionAmount ? Number(tx.sellerCommissionAmount) : null,
      sellerReceivedAmount: tx.sellerReceivedAmount ? Number(tx.sellerReceivedAmount) : null
    };
  }

  async listForUser(user: User) {
    const rows = await this.prisma.marketplaceTransaction.findMany({
      where: {
        OR: [{ buyerUserId: user.id }, { sellerUserId: user.id }]
      },
      orderBy: { updatedAt: "desc" },
      include: {
        listing: {
          select: {
            id: true,
            title: true,
            category: true,
            status: true,
            animalId: true,
            animalIds: true
          }
        }
      },
      take: 100
    });
    return rows.map((tx) => this.serialize(tx));
  }

  /** Synthèse finance marketplace (fonds bloqués acheteur / revenus en attente vendeur). */
  async getFinanceSummary(user: User) {
    const heldStatuses = [
      MarketplaceTransactionStatus.PAYMENT_HELD,
      MarketplaceTransactionStatus.PICKUP_PROPOSED,
      MarketplaceTransactionStatus.PICKUP_SCHEDULED,
      MarketplaceTransactionStatus.SELLER_SHIPPED,
      MarketplaceTransactionStatus.BUYER_RECEIVED,
      MarketplaceTransactionStatus.DELIVERY_DISPUTED,
      MarketplaceTransactionStatus.WEIGHT_DECLARED,
      MarketplaceTransactionStatus.WEIGHT_DISPUTED,
      MarketplaceTransactionStatus.WEIGHT_VALIDATED
    ];

    const financeTxSelect = {
      priceType: true,
      agreedPricePerKg: true,
      agreedFlatPrice: true,
      estimatedWeightKg: true,
      blockedAmount: true,
      offer: { select: { offeredPrice: true } }
    } as const;

    const resolveAgreedAmount = (tx: {
      priceType: MarketplacePriceType;
      agreedPricePerKg: Prisma.Decimal | null;
      agreedFlatPrice: Prisma.Decimal | null;
      estimatedWeightKg: Prisma.Decimal | null;
      offer: { offeredPrice: Prisma.Decimal };
    }) =>
      calculateAgreedDealAmount({
        priceType: tx.priceType,
        agreedPricePerKg: tx.agreedPricePerKg
          ? Number(tx.agreedPricePerKg)
          : null,
        agreedFlatPrice: tx.agreedFlatPrice
          ? Number(tx.agreedFlatPrice)
          : null,
        estimatedWeightKg: tx.estimatedWeightKg
          ? Number(tx.estimatedWeightKg)
          : null,
        offeredPrice: Number(tx.offer.offeredPrice)
      });

    const [asBuyer, asSeller, closedBuyer, closedSeller, closedRows, heldRows] =
      await Promise.all([
      this.prisma.marketplaceTransaction.findMany({
        where: {
          buyerUserId: user.id,
          status: { in: heldStatuses }
        },
        include: {
          listing: { select: { id: true, title: true } },
          seller: { select: { id: true, fullName: true } },
          offer: { select: { offeredPrice: true } }
        },
        orderBy: { updatedAt: "desc" }
      }),
      this.prisma.marketplaceTransaction.findMany({
        where: {
          sellerUserId: user.id,
          status: { in: heldStatuses }
        },
        include: {
          listing: { select: { id: true, title: true } },
          buyer: { select: { id: true, fullName: true } },
          offer: { select: { offeredPrice: true } }
        },
        orderBy: { updatedAt: "desc" }
      }),
      this.prisma.marketplaceTransaction.aggregate({
        where: {
          buyerUserId: user.id,
          status: MarketplaceTransactionStatus.TRANSACTION_CLOSED
        },
        _sum: { finalAmount: true }
      }),
      this.prisma.marketplaceTransaction.aggregate({
        where: {
          sellerUserId: user.id,
          status: MarketplaceTransactionStatus.TRANSACTION_CLOSED
        },
        _sum: { sellerReceivedAmount: true }
      }),
      this.prisma.marketplaceTransaction.findMany({
        where: {
          OR: [{ buyerUserId: user.id }, { sellerUserId: user.id }],
          status: MarketplaceTransactionStatus.TRANSACTION_CLOSED,
          updatedAt: {
            gte: new Date(
              Date.UTC(
                new Date().getUTCFullYear(),
                new Date().getUTCMonth() - 5,
                1
              )
            )
          }
        },
        select: {
          buyerUserId: true,
          sellerUserId: true,
          sellerReceivedAmount: true,
          finalAmount: true,
          updatedAt: true
        }
      }),
      this.prisma.marketplaceTransaction.findMany({
        where: {
          OR: [{ buyerUserId: user.id }, { sellerUserId: user.id }],
          status: { in: heldStatuses }
        },
        select: {
          buyerUserId: true,
          sellerUserId: true,
          paymentConfirmedAt: true,
          updatedAt: true,
          ...financeTxSelect
        }
      })
    ]);

    const blockedFunds = asBuyer.reduce(
      (sum, tx) => sum + resolveAgreedAmount(tx),
      0
    );
    const pendingRevenue = asSeller.reduce(
      (sum, tx) => sum + resolveAgreedAmount(tx),
      0
    );

    const monthKeys = lastNMonthKeys(6);
    const monthlyMap = new Map(
      monthKeys.map((month) => [
        month,
        {
          month,
          confirmedRevenue: 0,
          pendingRevenue: 0,
          confirmedSpent: 0,
          blockedFunds: 0
        }
      ])
    );

    for (const tx of closedRows) {
      const month = tx.updatedAt.toISOString().slice(0, 7);
      const bucket = monthlyMap.get(month);
      if (!bucket) continue;
      if (tx.sellerUserId === user.id) {
        bucket.confirmedRevenue += Number(tx.sellerReceivedAmount ?? 0);
      }
      if (tx.buyerUserId === user.id) {
        bucket.confirmedSpent += Number(tx.finalAmount ?? 0);
      }
    }

    for (const tx of heldRows) {
      const ref = tx.paymentConfirmedAt ?? tx.updatedAt;
      const month = ref.toISOString().slice(0, 7);
      const bucket = monthlyMap.get(month);
      if (!bucket) continue;
      const agreed = resolveAgreedAmount(tx);
      if (tx.sellerUserId === user.id) {
        bucket.pendingRevenue += agreed;
      }
      if (tx.buyerUserId === user.id) {
        bucket.blockedFunds += agreed;
      }
    }

    const monthlySeries = monthKeys.map((month) => monthlyMap.get(month)!);

    return {
      blockedFunds,
      pendingRevenue,
      totalSpent: Number(closedBuyer._sum.finalAmount ?? 0),
      confirmedRevenue: Number(closedSeller._sum.sellerReceivedAmount ?? 0),
      currency: asBuyer[0]?.currency ?? asSeller[0]?.currency ?? "XOF",
      monthlySeries,
      blockedTransactions: asBuyer.map((tx) => ({
        id: tx.id,
        listingId: tx.listingId,
        listingTitle: tx.listing.title,
        agreedAmount: resolveAgreedAmount(tx),
        blockedAmount: Number(tx.blockedAmount),
        status: tx.status,
        sellerName: tx.seller.fullName
      })),
      pendingTransactions: asSeller.map((tx) => ({
        id: tx.id,
        listingId: tx.listingId,
        listingTitle: tx.listing.title,
        agreedAmount: resolveAgreedAmount(tx),
        blockedAmount: Number(tx.blockedAmount),
        status: tx.status,
        buyerName: tx.buyer.fullName
      }))
    };
  }

  async listDisputesForAdmin() {
    const [weightDisputes, deliveryDisputes] = await Promise.all([
      this.prisma.marketplaceTransaction.findMany({
        where: { status: MarketplaceTransactionStatus.WEIGHT_DISPUTED },
        orderBy: { weightDisputeOpenedAt: "asc" },
        include: {
          listing: { select: { title: true } },
          buyer: { select: { fullName: true, email: true } },
          seller: { select: { fullName: true, email: true } }
        }
      }),
      this.prisma.marketplaceDeliveryDispute.findMany({
        where: { status: MarketplaceDeliveryDisputeStatus.open },
        orderBy: { createdAt: "asc" },
        include: {
          transaction: {
            include: {
              listing: { select: { title: true } },
              buyer: { select: { fullName: true, email: true } },
              seller: { select: { fullName: true, email: true } }
            }
          }
        }
      })
    ]);

    return [
      ...weightDisputes.map((tx) => ({
        kind: "weight" as const,
        id: tx.id,
        transactionId: tx.id,
        listingTitle: tx.listing.title,
        buyerName: tx.buyer.fullName,
        buyerEmail: tx.buyer.email,
        sellerName: tx.seller.fullName,
        sellerEmail: tx.seller.email,
        status: tx.status,
        openedAt: tx.weightDisputeOpenedAt?.toISOString() ?? null
      })),
      ...deliveryDisputes.map((d) => ({
        kind: "delivery" as const,
        id: d.id,
        transactionId: d.transactionId,
        listingTitle: d.transaction.listing.title,
        buyerName: d.transaction.buyer.fullName,
        buyerEmail: d.transaction.buyer.email,
        sellerName: d.transaction.seller.fullName,
        sellerEmail: d.transaction.seller.email,
        disputeType: d.disputeType,
        description: d.description,
        status: d.status,
        openedAt: d.createdAt.toISOString()
      }))
    ];
  }

  async listForAdmin(status?: string) {
    const where: Prisma.MarketplaceTransactionWhereInput = status
      ? { status: status as MarketplaceTransactionStatus }
      : {};
    const rows = await this.prisma.marketplaceTransaction.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 200,
      include: {
        listing: { select: { id: true, title: true } },
        buyer: { select: { id: true, fullName: true, email: true } },
        seller: { select: { id: true, fullName: true, email: true } }
      }
    });
    return rows.map((tx) => ({
      id: tx.id,
      status: tx.status,
      isCredit: tx.isCredit,
      blockedAmount: Number(tx.blockedAmount),
      finalAmount: tx.finalAmount != null ? Number(tx.finalAmount) : null,
      estimatedWeightKg:
        tx.estimatedWeightKg != null ? Number(tx.estimatedWeightKg) : null,
      realWeightKg: tx.realWeightKg != null ? Number(tx.realWeightKg) : null,
      arbitrationWeightKg:
        tx.arbitrationWeightKg != null ? Number(tx.arbitrationWeightKg) : null,
      sellerReceivedAmount:
        tx.sellerReceivedAmount != null
          ? Number(tx.sellerReceivedAmount)
          : null,
      buyerRefundAmount:
        tx.buyerRefundAmount != null ? Number(tx.buyerRefundAmount) : null,
      commissionAmount:
        tx.commissionAmount != null ? Number(tx.commissionAmount) : null,
      sellerCommissionAmount:
        tx.sellerCommissionAmount != null
          ? Number(tx.sellerCommissionAmount)
          : null,
      buyerAdditionalCharge:
        tx.buyerAdditionalCharge != null
          ? Number(tx.buyerAdditionalCharge)
          : null,
      currency: tx.currency,
      updatedAt: tx.updatedAt.toISOString(),
      closedAt: tx.closedAt?.toISOString() ?? null,
      weightDisputeOpenedAt: tx.weightDisputeOpenedAt?.toISOString() ?? null,
      weightDeclaredByBuyerAt: tx.weightDeclaredByBuyerAt?.toISOString() ?? null,
      listing: tx.listing,
      buyer: tx.buyer,
      seller: tx.seller
    }));
  }

  /**
   * Diagnostic SuperAdmin : règlements incomplets (CLOSED partiel ou BUYER_RECEIVED bloqué).
   * Lecture seule — utiliser retrySettlementForAdmin pour rejouer le settle.
   */
  async listIncompleteSettlementsForAdmin(take = 100) {
    const limit = Math.min(Math.max(take, 1), 200);
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 90);
    const stuckBefore = new Date(Date.now() - 5 * 60 * 1000);

    const candidates = await this.prisma.marketplaceTransaction.findMany({
      where: {
        updatedAt: { gte: since },
        OR: [
          { status: MarketplaceTransactionStatus.TRANSACTION_CLOSED },
          {
            status: MarketplaceTransactionStatus.BUYER_RECEIVED,
            updatedAt: { lte: stuckBefore }
          }
        ]
      },
      orderBy: { updatedAt: "desc" },
      take: Math.min(limit * 3, 400),
      include: {
        listing: { select: { id: true, title: true, status: true } },
        offer: {
          select: {
            balanceAmount: true,
            balancePaidDeclaredAt: true
          }
        },
        buyer: { select: { id: true, fullName: true, email: true } },
        seller: { select: { id: true, fullName: true, email: true } },
        fundMovements: {
          where: {
            kind: {
              in: [
                MarketplaceFundMovementKind.RELEASE_TO_SELLER,
                MarketplaceFundMovementKind.REFUND_BUYER
              ]
            }
          },
          select: { kind: true }
        }
      }
    });

    const rows: Array<{
      id: string;
      status: MarketplaceTransactionStatus;
      isCredit: boolean;
      issues: string[];
      blockedAmount: number;
      finalAmount: number | null;
      sellerReceivedAmount: number | null;
      buyerRefundAmount: number | null;
      currency: string;
      updatedAt: string;
      closedAt: string | null;
      listing: { id: string; title: string; status: string };
      buyer: { id: string; fullName: string | null; email: string | null };
      seller: { id: string; fullName: string | null; email: string | null };
    }> = [];

    for (const tx of candidates) {
      const hasRelease = tx.fundMovements.some(
        (m) => m.kind === MarketplaceFundMovementKind.RELEASE_TO_SELLER
      );
      const hasRefund = tx.fundMovements.some(
        (m) => m.kind === MarketplaceFundMovementKind.REFUND_BUYER
      );
      const buyerRefundAmount = Number(tx.buyerRefundAmount ?? 0);
      // Crédit : l'acompte se règle dès la réception, solde payé ou non
      // (le solde se règle en direct entre acheteur et vendeur).
      const creditReadyToSettle = tx.isCredit;

      const issues = classifyIncompleteSettlement({
        status: tx.status,
        isCredit: tx.isCredit,
        listingStatus: tx.listing.status,
        hasRelease,
        hasRefund,
        buyerRefundAmount,
        creditReadyToSettle
      });
      if (issues.length === 0) {
        continue;
      }

      rows.push({
        id: tx.id,
        status: tx.status,
        isCredit: tx.isCredit,
        issues,
        blockedAmount: Number(tx.blockedAmount),
        finalAmount: tx.finalAmount != null ? Number(tx.finalAmount) : null,
        sellerReceivedAmount:
          tx.sellerReceivedAmount != null
            ? Number(tx.sellerReceivedAmount)
            : null,
        buyerRefundAmount:
          tx.buyerRefundAmount != null ? Number(tx.buyerRefundAmount) : null,
        currency: tx.currency,
        updatedAt: tx.updatedAt.toISOString(),
        closedAt: tx.closedAt?.toISOString() ?? null,
        listing: {
          id: tx.listing.id,
          title: tx.listing.title,
          status: tx.listing.status
        },
        buyer: tx.buyer,
        seller: tx.seller
      });
      if (rows.length >= limit) {
        break;
      }
    }

    return rows;
  }

  /**
   * Chemin unique de rejeu du règlement (retry admin, cron de reprise, webhook
   * payout). Idempotent : fonds déjà journalisés sautés, verrou de règlement.
   */
  private async replaySettlement(tx: {
    id: string;
    isCredit: boolean;
  }): Promise<void> {
    if (tx.isCredit) {
      await this.settleCreditTransaction(tx.id);
    } else {
      await this.settleTransaction(tx.id);
    }
  }

  /**
   * Tx BUYER_RECEIVED dont le règlement est attendu. Crédit compris : l'acompte
   * est versé au vendeur dès la réception, le solde se règle en direct.
   */
  private isSettlementExpectedAtBuyerReceived(tx: {
    status: MarketplaceTransactionStatus;
    isCredit: boolean;
    offer: {
      balanceAmount: Prisma.Decimal | null;
      balancePaidDeclaredAt: Date | null;
    } | null;
  }): boolean {
    return tx.status === MarketplaceTransactionStatus.BUYER_RECEIVED;
  }

  /**
   * Cron : reprise automatique des règlements bloqués à BUYER_RECEIVED
   * (payout GeniusPay non terminé pendant le polling, Redis indisponible…).
   * Backoff selon l'âge du blocage, plafond par passage, alerte au-delà de 7 j.
   */
  async retryStuckSettlements(now: Date = new Date()): Promise<{
    attempted: number;
    closed: number;
    abandoned: number;
  }> {
    const stuckBefore = new Date(now.getTime() - STUCK_SETTLEMENT_MIN_AGE_MS);
    const candidates = await this.prisma.marketplaceTransaction.findMany({
      where: {
        status: MarketplaceTransactionStatus.BUYER_RECEIVED,
        updatedAt: { lte: stuckBefore }
      },
      orderBy: { updatedAt: "asc" },
      take: STUCK_SETTLEMENT_SCAN_LIMIT,
      select: {
        id: true,
        status: true,
        isCredit: true,
        updatedAt: true,
        offer: {
          select: { balanceAmount: true, balancePaidDeclaredAt: true }
        }
      }
    });

    let attempted = 0;
    let closed = 0;
    let abandoned = 0;
    for (const tx of candidates) {
      if (!this.isSettlementExpectedAtBuyerReceived(tx)) {
        continue;
      }
      const ageMs = now.getTime() - tx.updatedAt.getTime();
      if (ageMs > STUCK_SETTLEMENT_MAX_AGE_MS) {
        abandoned++;
        if (isStuckSettlementAbandonAlertDue(ageMs)) {
          this.log.error(
            `retryStuckSettlements: tx=${tx.id} bloquée à BUYER_RECEIVED depuis ${Math.round(ageMs / 3_600_000)} h — reprise auto abandonnée, retry admin requis`
          );
          capturePaymentError(
            "retryStuckSettlements: règlement bloqué hors délai de reprise auto",
            { transactionId: tx.id }
          );
        }
        continue;
      }
      if (!isStuckSettlementRetryDue(ageMs)) {
        continue;
      }
      if (attempted >= STUCK_SETTLEMENT_MAX_PER_RUN) {
        this.log.warn(
          `retryStuckSettlements: plafond ${STUCK_SETTLEMENT_MAX_PER_RUN}/passage atteint — reste au prochain passage`
        );
        break;
      }
      attempted++;
      this.log.warn(
        `retryStuckSettlements: reprise settle tx=${tx.id} (bloquée depuis ${Math.round(ageMs / 60_000)} min)`
      );
      try {
        await this.replaySettlement(tx);
      } catch (e) {
        this.log.warn(
          `retryStuckSettlements: échec tx=${tx.id}: ${(e as Error).message}`
        );
        capturePaymentError("retryStuckSettlements: reprise settle échouée", {
          transactionId: tx.id
        });
        continue;
      }
      const after = await this.prisma.marketplaceTransaction.findUnique({
        where: { id: tx.id },
        select: { status: true }
      });
      if (after?.status === MarketplaceTransactionStatus.TRANSACTION_CLOSED) {
        closed++;
        this.log.log(`retryStuckSettlements: tx=${tx.id} clôturée`);
      }
    }
    return { attempted, closed, abandoned };
  }

  /**
   * Webhook GeniusPay payout.completed (versement vendeur / remboursement
   * marketplace). Ne journalise rien lui-même : rejoue le settle sous verrou
   * (chemin retry existant, idempotent). Le payout étant terminé côté
   * prestataire, le rejeu (même idempotency_key GeniusPay) le constate et
   * journalise RELEASE_TO_SELLER / REFUND_BUYER puis clôture.
   * Ignoré si la tx n'est pas en attente de règlement.
   */
  async onMarketplacePayoutCompleted(transactionId: string): Promise<boolean> {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      select: {
        id: true,
        status: true,
        isCredit: true,
        offer: {
          select: { balanceAmount: true, balancePaidDeclaredAt: true }
        }
      }
    });
    if (!tx || !this.isSettlementExpectedAtBuyerReceived(tx)) {
      return false;
    }
    await this.replaySettlement(tx);
    return true;
  }

  /** Rejoue settle / settle crédit (idempotent) — recovery manuelle SuperAdmin. */
  async retrySettlementForAdmin(
    adminUserId: string,
    transactionId: string
  ): Promise<{ ok: true; status: MarketplaceTransactionStatus; isCredit: boolean }> {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      select: { id: true, status: true, isCredit: true }
    });
    if (!tx) {
      throw new NotFoundException("Transaction introuvable");
    }

    await this.replaySettlement(tx);

    const after = await this.prisma.marketplaceTransaction.findUniqueOrThrow({
      where: { id: tx.id },
      select: { status: true, isCredit: true }
    });

    await this.audit.record({
      actorUserId: adminUserId,
      action: AUDIT_ACTION.marketplaceSettlementRetry,
      resourceType: "MarketplaceTransaction",
      resourceId: tx.id,
      metadata: {
        previousStatus: tx.status,
        status: after.status,
        isCredit: after.isCredit
      }
    });

    return {
      ok: true,
      status: after.status,
      isCredit: after.isCredit
    };
  }

  async getOverviewForAdmin() {
    const closedStatuses: MarketplaceTransactionStatus[] = [
      MarketplaceTransactionStatus.TRANSACTION_CLOSED,
      MarketplaceTransactionStatus.CANCELLED_BY_BUYER,
      MarketplaceTransactionStatus.CANCELLED_BY_SELLER,
      MarketplaceTransactionStatus.CANCELLED_SOLD_TO_OTHER,
      MarketplaceTransactionStatus.PAYMENT_FAILED,
      MarketplaceTransactionStatus.OFFER_EXPIRED
    ];

    const [
      listingByStatus,
      transactionByStatus,
      activeTransactions,
      openDisputes,
      totalViews,
      incompleteSettlements
    ] = await Promise.all([
      this.prisma.marketplaceListing.groupBy({
        by: ["status"],
        where: { archived: false },
        _count: { _all: true }
      }),
      this.prisma.marketplaceTransaction.groupBy({
        by: ["status"],
        _count: { _all: true }
      }),
      this.prisma.marketplaceTransaction.count({
        where: { status: { notIn: closedStatuses } }
      }),
      this.prisma.marketplaceTransaction.count({
        where: { status: MarketplaceTransactionStatus.WEIGHT_DISPUTED }
      }),
      this.prisma.marketplaceListing.aggregate({
        where: { archived: false },
        _sum: { viewsCount: true }
      }),
      this.listIncompleteSettlementsForAdmin(50)
    ]);

    const listingCounts: Record<string, number> = {};
    for (const row of listingByStatus) {
      listingCounts[row.status] = row._count._all;
    }

    const transactionCounts: Record<string, number> = {};
    for (const row of transactionByStatus) {
      transactionCounts[row.status] = row._count._all;
    }

    const totalListings = Object.values(listingCounts).reduce((sum, n) => sum + n, 0);

    return {
      listings: {
        total: totalListings,
        published: listingCounts[ListingStatus.published] ?? 0,
        byStatus: listingCounts
      },
      transactions: {
        active: activeTransactions,
        openDisputes,
        incompleteSettlements: incompleteSettlements.length,
        byStatus: transactionCounts
      },
      totalViews: totalViews._sum.viewsCount ?? 0
    };
  }

  async listListingsForAdmin(status?: string) {
    const where: Prisma.MarketplaceListingWhereInput = {
      archived: false,
      ...(status && status !== "all"
        ? { status: status as ListingStatus }
        : {})
    };

    const rows = await this.prisma.marketplaceListing.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 200,
      include: {
        seller: { select: { id: true, fullName: true, email: true } },
        farm: { select: { id: true, name: true } },
        _count: { select: { transactions: true, offers: true } }
      }
    });

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      category: row.category,
      totalPrice: row.totalPrice != null ? Number(row.totalPrice) : null,
      pricePerKg: row.pricePerKg != null ? Number(row.pricePerKg) : null,
      totalWeightKg: row.totalWeightKg != null ? Number(row.totalWeightKg) : null,
      currency: row.currency,
      locationLabel: row.locationLabel,
      viewsCount: row.viewsCount,
      activeOfferCount: row.activeOfferCount,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
      seller: row.seller,
      farm: row.farm,
      transactionCount: row._count.transactions,
      offerCount: row._count.offers
    }));
  }

  /** Dashboard commissions plateforme (superadmin). */
  async getPlatformRevenueAdmin(period?: string) {
    const days =
      period === "7d" ? 7 : period === "90d" ? 90 : period === "all" ? 0 : 30;
    const since =
      days > 0 ? new Date(Date.now() - days * 86_400_000) : undefined;
    const where = since ? { collectedAt: { gte: since } } : {};

    const [rows, agg] = await Promise.all([
      this.prisma.platformRevenue.findMany({
        where,
        orderBy: { collectedAt: "desc" },
        take: 100,
        include: {
          transaction: {
            select: {
              listing: { select: { title: true } }
            }
          }
        }
      }),
      this.prisma.platformRevenue.aggregate({
        where,
        _sum: { commissionAmount: true, grossAmount: true },
        _count: true
      })
    ]);

    const byDay = new Map<string, number>();
    for (const row of rows) {
      const key = row.collectedAt.toISOString().slice(0, 10);
      const cur = byDay.get(key) ?? 0;
      byDay.set(key, cur + Number(row.commissionAmount));
    }

    const series = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, commission]) => ({ date, commission }));

    return {
      period: days === 0 ? "all" : `${days}d`,
      totalCommission: Number(agg._sum.commissionAmount ?? 0),
      totalGross: Number(agg._sum.grossAmount ?? 0),
      transactionCount: agg._count,
      series,
      recent: rows.map((r) => ({
        id: r.id,
        transactionId: r.transactionId,
        listingTitle:
          r.transaction?.listing?.title ??
          r.transactionId?.slice(0, 8) ??
          r.id.slice(0, 8),
        commissionAmount: Number(r.commissionAmount),
        grossAmount: Number(r.grossAmount),
        commissionRate: Number(r.commissionRate),
        collectedAt: r.collectedAt.toISOString()
      }))
    };
  }

  /**
   * Partenaires dédupliqués : transactions escrow marketplace + ventes directes cheptel.
   */
  async listPartners(user: User, role: "seller" | "buyer") {
    const partners = new Map<string, MarketplacePartnerAgg>();
    await this.mergeMarketplacePartners(user, role, partners);

    if (role === "seller") {
      await this.mergeDirectSaleClients(user, partners);
    } else {
      await this.mergeDirectSaleSuppliers(user, partners);
    }

    return [...partners.values()].sort((a, b) =>
      b.lastTransactionAt.localeCompare(a.lastTransactionAt)
    );
  }

  private async mergeMarketplacePartners(
    user: User,
    role: "seller" | "buyer",
    partners: Map<string, MarketplacePartnerAgg>
  ) {
    const asSeller = role === "seller";

    const rows = await this.prisma.marketplaceTransaction.findMany({
      where: asSeller
        ? { sellerUserId: user.id }
        : { buyerUserId: user.id },
      select: {
        updatedAt: true,
        status: true,
        buyer: {
          select: {
            id: true,
            fullName: true,
            buyerProfile: {
              select: { businessName: true, buyerType: true }
            }
          }
        },
        seller: {
          select: {
            id: true,
            fullName: true,
            producerHomeFarmName: true
          }
        },
        listing: {
          select: {
            farm: { select: { name: true } }
          }
        }
      },
      orderBy: { updatedAt: "desc" }
    });

    for (const row of rows) {
      const counterparty = asSeller ? row.buyer : row.seller;
      const partnerId = counterparty.id;
      const isClosed =
        row.status === MarketplaceTransactionStatus.TRANSACTION_CLOSED;
      const at = row.updatedAt.toISOString();

      const existing = partners.get(partnerId);
      if (existing) {
        existing.transactionCount += 1;
        existing.marketplaceCount += 1;
        if (isClosed) {
          existing.closedCount += 1;
        }
        if (at > existing.lastTransactionAt) {
          existing.lastTransactionAt = at;
        }
        continue;
      }

      let displayName: string;
      let subtitle: string | null = null;

      if (asSeller) {
        const businessName = row.buyer.buyerProfile?.businessName?.trim();
        const fullName = row.buyer.fullName?.trim();
        displayName = businessName || fullName || "—";
        subtitle =
          businessName && fullName && businessName !== fullName
            ? fullName
            : null;
      } else {
        const farmName = row.listing.farm?.name?.trim();
        const homeFarm = row.seller.producerHomeFarmName?.trim();
        const sellerName = row.seller.fullName?.trim();
        displayName = farmName || homeFarm || sellerName || "—";
        subtitle =
          (farmName || homeFarm) && sellerName ? sellerName : null;
      }

      partners.set(partnerId, {
        partnerKey: partnerId,
        userId: partnerId,
        displayName,
        subtitle,
        transactionCount: 1,
        closedCount: isClosed ? 1 : 0,
        marketplaceCount: 1,
        directSaleCount: 0,
        lastTransactionAt: at
      });
    }
  }

  private async mergeDirectSaleClients(
    user: User,
    partners: Map<string, MarketplacePartnerAgg>
  ) {
    const farms = await this.prisma.farm.findMany({
      where: {
        OR: [
          { ownerId: user.id },
          { memberships: { some: { userId: user.id } } }
        ]
      },
      select: { id: true }
    });
    const farmIds = farms.map((f) => f.id);
    if (farmIds.length === 0) {
      return;
    }

    const marketplaceAnimalIds = await this.loadMarketplaceAnimalIdsForSeller(
      user.id
    );

    const exits = await this.prisma.livestockExit.findMany({
      where: {
        farmId: { in: farmIds },
        kind: LivestockExitKind.sale,
        buyerName: { not: null }
      },
      select: {
        animalId: true,
        buyerName: true,
        occurredAt: true
      },
      orderBy: { occurredAt: "desc" }
    });

    const directExits = exits.filter((exit) => {
      const name = exit.buyerName?.trim();
      if (!name) {
        return false;
      }
      if (exit.animalId && marketplaceAnimalIds.has(exit.animalId)) {
        return false;
      }
      return true;
    });

    const nameToUserId = this.buildPartnerNameIndex(partners);
    const unresolvedNames = new Set<string>();
    for (const exit of directExits) {
      const norm = normalizePartnerName(exit.buyerName);
      if (norm && !nameToUserId.has(norm)) {
        unresolvedNames.add(exit.buyerName!.trim());
      }
    }
    if (unresolvedNames.size > 0) {
      const resolved = await this.resolveUsersByDisplayNames([
        ...unresolvedNames
      ]);
      for (const [norm, userId] of resolved) {
        nameToUserId.set(norm, userId);
      }
    }

    for (const exit of directExits) {
      const name = exit.buyerName!.trim();
      const norm = normalizePartnerName(name);
      const at = exit.occurredAt.toISOString();
      const matchedUserId = norm ? nameToUserId.get(norm) : undefined;

      if (matchedUserId) {
        this.bumpDirectSalePartner(partners, matchedUserId, {
          userId: matchedUserId,
          displayName: name,
          at
        });
        continue;
      }

      const key = directPartnerKey(norm || name);
      this.bumpDirectSalePartner(partners, key, {
        userId: null,
        displayName: name,
        at
      });
    }
  }

  private async mergeDirectSaleSuppliers(
    user: User,
    partners: Map<string, MarketplacePartnerAgg>
  ) {
    const identityNames = await this.loadBuyerIdentityNames(user.id);
    const buyerNameSet = new Set(
      identityNames.map(normalizePartnerName).filter(Boolean)
    );
    if (buyerNameSet.size === 0) {
      return;
    }

    const marketplaceAnimalIds = await this.loadMarketplaceAnimalIdsForBuyer(
      user.id
    );

    const exits = await this.prisma.livestockExit.findMany({
      where: {
        kind: LivestockExitKind.sale,
        buyerName: { not: null }
      },
      select: {
        animalId: true,
        buyerName: true,
        occurredAt: true,
        farm: {
          select: {
            name: true,
            owner: {
              select: {
                id: true,
                fullName: true,
                producerHomeFarmName: true
              }
            }
          }
        }
      },
      orderBy: { occurredAt: "desc" },
      take: 500
    });

    for (const exit of exits) {
      const norm = normalizePartnerName(exit.buyerName);
      if (!norm || !buyerNameSet.has(norm)) {
        continue;
      }
      if (exit.animalId && marketplaceAnimalIds.has(exit.animalId)) {
        continue;
      }

      const owner = exit.farm.owner;
      const at = exit.occurredAt.toISOString();
      const farmName = exit.farm.name?.trim();
      const homeFarm = owner.producerHomeFarmName?.trim();
      const sellerName = owner.fullName?.trim();
      const displayName = farmName || homeFarm || sellerName || "—";
      const subtitle =
        (farmName || homeFarm) && sellerName ? sellerName : null;

      this.bumpDirectSalePartner(partners, owner.id, {
        userId: owner.id,
        displayName,
        subtitle,
        at
      });
    }
  }

  private bumpDirectSalePartner(
    partners: Map<string, MarketplacePartnerAgg>,
    key: string,
    params: {
      userId: string | null;
      displayName: string;
      subtitle?: string | null;
      at: string;
    }
  ) {
    const existing = partners.get(key);
    if (existing) {
      existing.transactionCount += 1;
      existing.directSaleCount += 1;
      existing.closedCount += 1;
      if (params.at > existing.lastTransactionAt) {
        existing.lastTransactionAt = params.at;
      }
      return;
    }

    partners.set(key, {
      partnerKey: key,
      userId: params.userId,
      displayName: params.displayName,
      subtitle: params.subtitle ?? null,
      transactionCount: 1,
      closedCount: 1,
      marketplaceCount: 0,
      directSaleCount: 1,
      lastTransactionAt: params.at
    });
  }

  private buildPartnerNameIndex(
    partners: Map<string, MarketplacePartnerAgg>
  ): Map<string, string> {
    const index = new Map<string, string>();
    for (const partner of partners.values()) {
      if (!partner.userId) {
        continue;
      }
      const display = normalizePartnerName(partner.displayName);
      const subtitle = normalizePartnerName(partner.subtitle);
      if (display) {
        index.set(display, partner.userId);
      }
      if (subtitle) {
        index.set(subtitle, partner.userId);
      }
    }
    return index;
  }

  private async resolveUsersByDisplayNames(
    names: string[]
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (names.length === 0) {
      return result;
    }

    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          ...names.map((name) => ({
            fullName: { equals: name, mode: "insensitive" as const }
          })),
          ...names.map((name) => ({
            buyerProfile: {
              businessName: { equals: name, mode: "insensitive" as const }
            }
          }))
        ]
      },
      select: {
        id: true,
        fullName: true,
        buyerProfile: { select: { businessName: true } }
      }
    });

    for (const row of users) {
      if (row.fullName?.trim()) {
        result.set(normalizePartnerName(row.fullName), row.id);
      }
      if (row.buyerProfile?.businessName?.trim()) {
        result.set(
          normalizePartnerName(row.buyerProfile.businessName),
          row.id
        );
      }
    }
    return result;
  }

  private async loadBuyerIdentityNames(userId: string): Promise<string[]> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        fullName: true,
        buyerProfile: { select: { businessName: true } }
      }
    });
    if (!row) {
      return [];
    }
    const names: string[] = [];
    if (row.fullName?.trim()) {
      names.push(row.fullName.trim());
    }
    if (row.buyerProfile?.businessName?.trim()) {
      names.push(row.buyerProfile.businessName.trim());
    }
    return names;
  }

  private async loadMarketplaceAnimalIdsForSeller(
    sellerUserId: string
  ): Promise<Set<string>> {
    return this.loadMarketplaceAnimalIds({
      sellerUserId
    });
  }

  private async loadMarketplaceAnimalIdsForBuyer(
    buyerUserId: string
  ): Promise<Set<string>> {
    return this.loadMarketplaceAnimalIds({
      buyerUserId
    });
  }

  private async loadMarketplaceAnimalIds(
    filter: { sellerUserId: string } | { buyerUserId: string }
  ): Promise<Set<string>> {
    const cancelledStatuses: MarketplaceTransactionStatus[] = [
      MarketplaceTransactionStatus.CANCELLED_BY_BUYER,
      MarketplaceTransactionStatus.CANCELLED_BY_SELLER,
      MarketplaceTransactionStatus.CANCELLED_SOLD_TO_OTHER,
      MarketplaceTransactionStatus.PAYMENT_FAILED,
      MarketplaceTransactionStatus.OFFER_EXPIRED
    ];

    const rows = await this.prisma.marketplaceTransaction.findMany({
      where: {
        ...filter,
        status: { notIn: cancelledStatuses }
      },
      select: {
        listing: {
          select: { animalId: true, animalIds: true }
        }
      }
    });

    const ids = new Set<string>();
    for (const row of rows) {
      for (const animalId of this.listingAnimalIds(row.listing)) {
        ids.add(animalId);
      }
    }
    return ids;
  }
}

type MarketplacePartnerAgg = {
  partnerKey: string;
  userId: string | null;
  displayName: string;
  subtitle: string | null;
  transactionCount: number;
  closedCount: number;
  marketplaceCount: number;
  directSaleCount: number;
  lastTransactionAt: string;
};

function normalizePartnerName(value: string | null | undefined): string {
  if (!value?.trim()) {
    return "";
  }
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function directPartnerKey(normalizedName: string): string {
  return `direct:${normalizedName}`;
}
