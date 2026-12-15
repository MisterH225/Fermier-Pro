import { currencyDisplayLabel } from "@fermier/types";
import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException
} from "@nestjs/common";
import type { User } from "@prisma/client";
import {
  ListingMarketCategory,
  ListingStatus,
  MarketplaceTransactionStatus,
  OfferStatus,
  OfferType,
  Prisma
} from "@prisma/client";
import { FarmAccessService } from "../../common/farm-access.service";
import { FARM_SCOPE } from "../../common/farm-scopes.constants";
import { creditBalanceTimeoutOutcomeKey } from "../../common/deadline-outcome";
import { PrismaService } from "../../prisma/prisma.service";
import { PushNotificationsService } from "../../push-notifications/push-notifications.service";
import { EscrowService } from "../escrow/escrow.service";
import {
  ACTIVE_DEAL_TRANSACTION_STATUSES,
  calculateFinalAmount
} from "../escrow/transaction.utils";
import { CreditScoreService } from "./credit-score.service";
import { ProducerScoreService } from "../../producer-score/producer-score.service";
import { MarketplaceTransactionService } from "../escrow/marketplace-transaction.service";

const DIRECT_BALANCE_MSG =
  "Le solde se règle directement avec le vendeur. Il confirmera sa réception dans l'application.";

/** Offre crédit dont le solde reste à confirmer par le vendeur. */
const CREDIT_BALANCE_OPEN_STATUSES: OfferStatus[] = [
  OfferStatus.balance_pending,
  OfferStatus.balance_declared,
  OfferStatus.arbitration
];

const ESCROW_PAYMENT_MSG =
  "Utilisez le paiement sécurisé sur la plateforme via l'écran transaction marketplace.";

const CREDIT_CATEGORY = ListingMarketCategory.butcher;
const MIN_ADVANCE_PCT = 20;
const MAX_ADVANCE_PCT = 50;
const MAX_BALANCE_DAYS = 7;

@Injectable()
export class CreditOffersService {
  private readonly log = new Logger(CreditOffersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly farmAccess: FarmAccessService,
    private readonly push: PushNotificationsService,
    private readonly creditScore: CreditScoreService,
    private readonly producerScore: ProducerScoreService,
    private readonly escrow: EscrowService,
    @Inject(forwardRef(() => MarketplaceTransactionService))
    private readonly transactions: MarketplaceTransactionService
  ) {}

  private assertCreditEligible(listing: {
    category: ListingMarketCategory | null;
    creditEnabled: boolean;
  }) {
    this.assertCreditCategory(listing.category);
    if (!listing.creditEnabled) {
      throw new BadRequestException(
        "Cette annonce n'accepte pas les ventes à crédit"
      );
    }
  }

  private assertCreditCategory(category: ListingMarketCategory | null) {
    if (category !== CREDIT_CATEGORY) {
      throw new BadRequestException(
        "Les offres à crédit sont réservées aux annonces charcutier"
      );
    }
  }

  private parseCreditTerms(params: {
    offeredPrice: number;
    advancePercentage: number;
    balanceDueDays: number;
  }) {
    if (!Number.isFinite(params.offeredPrice) || params.offeredPrice <= 0) {
      throw new BadRequestException("Prix total invalide");
    }
    const pct = Math.round(params.advancePercentage);
    if (pct < MIN_ADVANCE_PCT || pct > MAX_ADVANCE_PCT) {
      throw new BadRequestException(
        `L'avance doit être entre ${MIN_ADVANCE_PCT}% et ${MAX_ADVANCE_PCT}%`
      );
    }
    const days = Math.round(params.balanceDueDays);
    if (days < 1 || days > MAX_BALANCE_DAYS) {
      throw new BadRequestException(
        `Le délai de solde doit être entre 1 et ${MAX_BALANCE_DAYS} jours`
      );
    }
    const advanceAmount = Math.round((params.offeredPrice * pct) / 100);
    const balanceAmount = Math.round(params.offeredPrice - advanceAmount);
    if (balanceAmount <= 0) {
      throw new BadRequestException("Le solde doit être supérieur à zéro");
    }
    return { pct, days, advanceAmount, balanceAmount };
  }

  async createCreditOffer(
    user: User,
    listingId: string,
    dto: {
      offeredPrice: number;
      advancePercentage: number;
      balanceDueDays: number;
      message?: string;
      buyerFarmId?: string;
    }
  ) {
    await this.creditScore.assertBuyerNotSuspended(user.id);
    if (await this.creditScore.isCreditBlocked(user.id)) {
      throw new ForbiddenException(
        "Votre score crédit ne vous permet pas de faire des offres à crédit pour le moment"
      );
    }
    const listing = await this.prisma.marketplaceListing.findUnique({
      where: { id: listingId }
    });
    if (!listing || listing.status !== ListingStatus.published) {
      throw new BadRequestException("Annonce non disponible");
    }
    const dealInProgress = await this.prisma.marketplaceTransaction.findFirst({
      where: {
        listingId,
        status: { in: ACTIVE_DEAL_TRANSACTION_STATUSES }
      },
      select: { id: true }
    });
    if (dealInProgress) {
      throw new BadRequestException(
        "Une transaction est déjà en cours sur cette annonce"
      );
    }
    if (listing.sellerUserId === user.id) {
      throw new ForbiddenException("Offre impossible sur votre annonce");
    }
    this.assertCreditEligible(listing);
    await this.producerScore.assertSellerCreditSalesAllowed(listing.sellerUserId);
    const terms = this.parseCreditTerms(dto);

    const created = await this.prisma.marketplaceOffer.create({
      data: {
        listingId,
        buyerUserId: user.id,
        buyerFarmId: dto.buyerFarmId?.trim() || null,
        offerType: OfferType.credit,
        offeredPrice: new Prisma.Decimal(dto.offeredPrice),
        advancePercentage: terms.pct,
        advanceAmount: new Prisma.Decimal(terms.advanceAmount),
        balanceAmount: new Prisma.Decimal(terms.balanceAmount),
        balanceDueDays: terms.days,
        message: dto.message?.trim() || null,
        status: OfferStatus.pending
      },
      include: { buyer: { select: { fullName: true } } }
    });

    const buyerName = created.buyer.fullName?.trim() || "Un acheteur";
    void this.push.sendToUser(
      listing.sellerUserId,
      "💳 Nouvelle offre à crédit",
      `${buyerName} propose ${Math.round(dto.offeredPrice).toLocaleString("fr-FR")} ${currencyDisplayLabel(listing.currency)} avec ${terms.pct}% d'avance et solde à ${terms.days} jours`,
      { type: "marketplace_credit_offer", listingId, offerId: created.id }
    );
    return this.serializeOffer(created.id, user.id);
  }

  async counterCredit(
    user: User,
    listingId: string,
    offerId: string,
    dto: {
      offeredPrice: number;
      advancePercentage: number;
      balanceDueDays: number;
      message?: string;
    }
  ) {
    const _listing = await this.requireSellerListing(user, listingId);
    const offer = await this.requireCreditOffer(offerId, listingId);
    if (offer.status !== OfferStatus.pending) {
      throw new BadRequestException("Contre-proposition impossible");
    }
    const terms = this.parseCreditTerms(dto);
    await this.prisma.marketplaceOffer.update({
      where: { id: offerId },
      data: {
        offeredPrice: new Prisma.Decimal(dto.offeredPrice),
        advancePercentage: terms.pct,
        advanceAmount: new Prisma.Decimal(terms.advanceAmount),
        balanceAmount: new Prisma.Decimal(terms.balanceAmount),
        balanceDueDays: terms.days,
        message: dto.message?.trim() || offer.message,
        status: OfferStatus.countered
      }
    });
    void this.push.sendToUser(
      offer.buyerUserId,
      "🔄 Contre-proposition crédit",
      `Le vendeur contre-propose : ${terms.pct}% d'avance, solde sous ${terms.days} jours`,
      { type: "marketplace_credit_counter", listingId, offerId }
    );
    return this.serializeOffer(offerId, user.id);
  }

  async agreeCredit(user: User, listingId: string, offerId: string) {
    const listing = await this.prisma.marketplaceListing.findUnique({
      where: { id: listingId }
    });
    if (!listing) {
      throw new NotFoundException("Annonce introuvable");
    }
    if (listing.status !== ListingStatus.published) {
      throw new BadRequestException("Annonce non eligible");
    }
    const offer = await this.requireCreditOffer(offerId, listingId);
    const isSeller = listing.sellerUserId === user.id;
    const isBuyer = offer.buyerUserId === user.id;
    if (!isSeller && !isBuyer) {
      throw new ForbiddenException();
    }
    if (
      isSeller &&
      offer.status !== OfferStatus.pending &&
      offer.status !== OfferStatus.countered
    ) {
      throw new BadRequestException("Accord impossible");
    }
    if (isBuyer && offer.status !== OfferStatus.countered) {
      throw new BadRequestException(
        "L'acheteur ne peut accepter qu'une contre-proposition"
      );
    }
    await this.creditScore.assertBuyerNotSuspended(offer.buyerUserId, {
      asSeller: isSeller
    });
    if (await this.creditScore.isCreditBlocked(offer.buyerUserId)) {
      throw new ForbiddenException(
        isSeller
          ? "Le crédit de cet acheteur est bloqué : accord à crédit impossible."
          : "Votre score crédit ne vous permet pas d'acheter à crédit pour le moment"
      );
    }

    await this.prisma.$transaction([
      this.prisma.marketplaceOffer.update({
        where: { id: offerId },
        data: { status: OfferStatus.credit_agreed }
      }),
      this.prisma.marketplaceOffer.updateMany({
        where: {
          listingId,
          id: { not: offerId },
          status: { in: [OfferStatus.pending, OfferStatus.countered] }
        },
        data: { status: OfferStatus.rejected }
      }),
      this.prisma.marketplaceListing.update({
        where: { id: listingId },
        data: {
          reservedForBuyerUserId: offer.buyerUserId
        }
      })
    ]);

    const { transactionId } =
      await this.transactions.createCreditAdvanceTransaction(offerId);
    const advance = Number(offer.advanceAmount ?? 0);
    void this.push.sendToUser(
      offer.buyerUserId,
      "✅ Accord crédit conclu",
      `Sécurisez l'avance de ${Math.round(advance).toLocaleString("fr-FR")} ${currencyDisplayLabel(listing.currency)} sur la plateforme pour lancer la livraison.`,
      { type: "marketplace_credit_agreed", listingId, offerId, transactionId }
    );
    void this.push.sendToUser(
      listing.sellerUserId,
      "Accord crédit conclu",
      isBuyer
        ? `L'acheteur a accepté votre contre-proposition sur « ${listing.title} ». En attente de son paiement d'avance.`
        : `En attente du paiement d'avance de l'acheteur pour « ${listing.title} ».`,
      {
        type: "marketplace_credit_agreed_seller",
        listingId,
        offerId,
        transactionId
      }
    );
    const serialized = await this.serializeOffer(offerId, user.id);
    return { ...serialized, transactionId };
  }

  async declareAdvancePaid(
    _user: User,
    _offerId: string,
    _dto: { paymentMode: string; paymentRef?: string }
  ) {
    throw new BadRequestException(ESCROW_PAYMENT_MSG);
  }

  async confirmAdvanceReceived(
    _user: User,
    _offerId: string,
    _received: boolean
  ) {
    throw new BadRequestException(ESCROW_PAYMENT_MSG);
  }

  /** Après validation du poids réel — recalcule le solde dû (prix réel − avance escrow). */
  async onCreditWeightValidated(transactionId: string) {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      include: { offer: true, listing: true }
    });
    if (!tx?.offer || tx.offer.offerType !== OfferType.credit) {
      return;
    }
    const finalAmount = calculateFinalAmount(tx);
    const advanceHeld = Number(tx.blockedAmount);
    const balanceAmount = Math.max(0, Math.round(finalAmount - advanceHeld));
    const dueAt = new Date();
    dueAt.setDate(
      dueAt.getDate() + (tx.offer.balanceDueDays ?? MAX_BALANCE_DAYS)
    );
    await this.prisma.$transaction([
      this.prisma.marketplaceTransaction.update({
        where: { id: transactionId },
        data: { finalAmount: new Prisma.Decimal(finalAmount) }
      }),
      this.prisma.marketplaceOffer.update({
        where: { id: tx.offerId },
        data: {
          status: OfferStatus.balance_pending,
          balanceAmount: new Prisma.Decimal(balanceAmount),
          balanceDueAt: dueAt,
          deliveredAt: tx.buyerReceivedAt ?? new Date(),
          balancePaymentRef: null,
          ...(balanceAmount <= 0
            ? { balancePaidAmount: new Prisma.Decimal(0) }
            : {})
        }
      })
    ]);
    if (balanceAmount <= 0) {
      void this.push.sendToUser(
        tx.buyerUserId,
        "Solde recalculé au poids réel",
        `Prix réel : ${Math.round(finalAmount).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}. Aucun solde restant — confirmez la réception pour clôturer.`,
        {
          type: "marketplace_credit_balance_due",
          offerId: tx.offerId,
          transactionId
        }
      );
      return;
    }
    const amountLabel = `${Math.round(balanceAmount).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}`;
    void this.push.sendToUser(
      tx.buyerUserId,
      "Solde recalculé au poids réel",
      `Prix réel : ${Math.round(finalAmount).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)}. Solde de ${amountLabel} à régler directement au vendeur avant le ${dueAt.toLocaleDateString("fr-FR")}.`,
      { type: "marketplace_credit_balance_due", offerId: tx.offerId, transactionId }
    );
  }

  /**
   * Schéma crédit : le solde se règle en direct entre acheteur et vendeur,
   * hors plateforme. Un paiement du solde en escrow déjà lancé reste
   * confirmable (confirmBalancePayment, webhooks).
   */
  async initiateBalancePayment(
    user: User,
    offerId: string,
    _dto: { paymentMethod: "mobile_money" | "wallet" }
  ): Promise<never> {
    await this.requireBuyerCreditOffer(offerId, user.id);
    throw new BadRequestException(DIRECT_BALANCE_MSG);
  }

  async confirmBalancePayment(user: User, offerId: string, providerRef?: string) {
    const offer = await this.requireBuyerCreditOffer(offerId, user.id);
    if (
      offer.status !== OfferStatus.balance_pending &&
      offer.status !== OfferStatus.arbitration
    ) {
      throw new BadRequestException("Confirmation du solde impossible");
    }
    if (offer.balancePaidDeclaredAt) {
      return this.serializeOffer(offerId, user.id);
    }
    const ref = offer.balancePaymentRef?.trim();
    if (!ref) {
      throw new BadRequestException("Initiez d'abord le paiement du solde");
    }
    if (providerRef && providerRef !== ref) {
      throw new BadRequestException("Référence paiement invalide");
    }
    const isDevMobileMoney =
      (process.env.MOBILE_MONEY_PROVIDER ?? "dev").trim().toLowerCase() ===
      "dev";
    // GeniusPay : confirmation via webhook. Gateway DEV / wallet : confirm HTTP.
    if (offer.balancePaymentMode !== "wallet" && !isDevMobileMoney) {
      throw new BadRequestException(
        "Paiement en attente de confirmation GeniusPay — finalisez le checkout ou attendez la notification."
      );
    }
    const tx = await this.prisma.marketplaceTransaction.findUniqueOrThrow({
      where: { offerId }
    });
    const walletContext =
      offer.balancePaymentMode === "wallet"
        ? {
            buyerUserId: user.id,
            amount: Number(offer.balanceAmount ?? 0),
            currency: tx.currency,
            label: `Solde crédit ${offerId}`
          }
        : undefined;
    const ok = await this.escrow.confirmHold(ref, tx.id, walletContext);
    if (!ok.success) {
      if (
        ok.failureReason?.toLowerCase().includes("référence geniuspay expirée") ||
        ok.failureReason?.toLowerCase().includes("relancez le paiement")
      ) {
        await this.prisma.marketplaceOffer.update({
          where: { id: offerId },
          data: { balancePaymentRef: null, balancePaymentMode: null }
        });
        throw new BadRequestException(
          "Session de paiement expirée. Relancez le paiement du solde."
        );
      }
      throw new BadRequestException(
        ok.failureReason ?? "Paiement du solde refusé"
      );
    }
    await this.prisma.marketplaceOffer.update({
      where: { id: offerId },
      data: {
        status: OfferStatus.balance_declared,
        balancePaidDeclaredAt: new Date(),
        balancePaidAmount: offer.balanceAmount,
        balancePaymentMode: "escrow"
      }
    });
    const balance = Number(offer.balanceAmount ?? 0);
    void this.push.sendToUser(
      tx.sellerUserId,
      "💰 Solde sécurisé sur la plateforme",
      `L'acheteur a bloqué ${Math.round(balance).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)} en escrow. Confirmez pour clôturer.`,
      { type: "marketplace_credit_balance_declared", offerId }
    );
    return this.serializeOffer(offerId, user.id);
  }

  /**
   * Webhook GeniusPay payment.success pour le SOLDE d'une vente à crédit.
   * Le checkout du solde porte le même transaction_id que l'avance : sans ce
   * routage, le webhook était rejeté (la transaction n'est plus en attente
   * de paiement) et le solde n'était jamais marqué bloqué.
   * Retourne false si la référence n'est pas celle du solde de l'offre.
   */
  async confirmBalanceFromWebhook(
    transactionId: string,
    providerRef: string,
    webhookAmount?: number,
    webhookCurrency?: string
  ): Promise<boolean> {
    const ref = providerRef.trim();
    if (!ref) {
      return false;
    }
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      include: { offer: true }
    });
    const offer = tx?.offer;
    if (!tx || !offer || offer.offerType !== OfferType.credit) {
      return false;
    }
    if (offer.balancePaymentRef?.trim() !== ref) {
      return false;
    }
    if (offer.balancePaidDeclaredAt) {
      return true; // idempotent : livraison webhook rejouée
    }
    if (
      offer.status !== OfferStatus.balance_pending &&
      offer.status !== OfferStatus.arbitration
    ) {
      this.log.warn(
        `Webhook solde crédit ignoré offer=${offer.id} statut=${offer.status}`
      );
      return true;
    }
    const expected = Number(offer.balanceAmount ?? 0);
    if (webhookAmount !== undefined && Math.abs(webhookAmount - expected) > 1) {
      throw new BadRequestException(
        "Montant webhook incohérent avec le solde à payer"
      );
    }
    if (webhookCurrency && webhookCurrency !== tx.currency) {
      throw new BadRequestException("Devise webhook incohérente");
    }
    const claimed = await this.prisma.marketplaceOffer.updateMany({
      where: {
        id: offer.id,
        balancePaymentRef: ref,
        balancePaidDeclaredAt: null
      },
      data: {
        status: OfferStatus.balance_declared,
        balancePaidDeclaredAt: new Date(),
        balancePaidAmount: offer.balanceAmount,
        balancePaymentMode: "escrow"
      }
    });
    if (claimed.count === 1) {
      void this.push.sendToUser(
        tx.sellerUserId,
        "💰 Solde sécurisé sur la plateforme",
        `L'acheteur a bloqué ${Math.round(expected).toLocaleString("fr-FR")} ${currencyDisplayLabel(tx.currency)} en escrow. Confirmez pour clôturer.`,
        { type: "marketplace_credit_balance_declared", offerId: offer.id }
      );
    }
    return true;
  }

  /**
   * Webhook GeniusPay payment.failed/cancelled/expired pour le solde crédit :
   * libère la référence pour que l'acheteur relance, sans toucher la
   * transaction. Retourne false si la référence n'est pas celle du solde.
   */
  async failBalanceFromWebhook(
    transactionId: string,
    providerRef: string
  ): Promise<boolean> {
    const ref = providerRef.trim();
    if (!ref) {
      return false;
    }
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: transactionId },
      select: { offerId: true }
    });
    if (!tx) {
      return false;
    }
    const offer = await this.prisma.marketplaceOffer.findUnique({
      where: { id: tx.offerId },
      select: { id: true, offerType: true, balancePaymentRef: true }
    });
    if (
      !offer ||
      offer.offerType !== OfferType.credit ||
      offer.balancePaymentRef?.trim() !== ref
    ) {
      return false;
    }
    await this.prisma.marketplaceOffer.updateMany({
      where: { id: offer.id, balancePaymentRef: ref, balancePaidDeclaredAt: null },
      data: { balancePaymentRef: null, balancePaymentMode: null }
    });
    return true;
  }

  /** @deprecated Utiliser initiateBalancePayment + confirmBalancePayment (escrow). */
  async declareBalancePaid(
    _user: User,
    _offerId: string,
    _dto: { amount: number; paymentMode: string; paymentRef?: string }
  ) {
    throw new BadRequestException(ESCROW_PAYMENT_MSG);
  }

  /**
   * Le vendeur confirme avoir reçu le solde en direct (received = true), ou
   * signale un impayé après l'échéance (received = false). L'acompte détenu
   * par la plateforme lui est versé dans les deux cas, s'il ne l'est pas déjà.
   */
  async confirmBalanceReceived(
    user: User,
    offerId: string,
    received: boolean,
    notes?: string
  ) {
    const offer = await this.requireSellerCreditOffer(offerId, user.id);
    if (!CREDIT_BALANCE_OPEN_STATUSES.includes(offer.status)) {
      throw new BadRequestException(
        "Aucun solde en attente sur cette offre"
      );
    }
    if (!received) {
      if (
        offer.balancePaidDeclaredAt &&
        (offer.balancePaymentMode === "escrow" ||
          offer.balancePaymentMode === "wallet")
      ) {
        // Solde déjà bloqué en escrow par la plateforme : il sera versé.
        throw new BadRequestException(
          "Le solde est bloqué sur la plateforme et vous sera versé à la clôture. En cas de problème, ouvrez un litige."
        );
      }
      const now = new Date();
      if (offer.balanceDueAt && now <= offer.balanceDueAt) {
        throw new BadRequestException(
          `Le solde est dû le ${offer.balanceDueAt.toLocaleDateString("fr-FR")}. Vous pourrez signaler un impayé après cette date.`
        );
      }
      await this.declareDefault(offer, notes);
      return this.serializeOffer(offerId, user.id);
    }

    await this.releaseAdvanceToSeller(offerId);

    const now = new Date();
    const wasInArbitration = offer.status === OfferStatus.arbitration;
    const onTime =
      !wasInArbitration && (!offer.balanceDueAt || now <= offer.balanceDueAt);
    const claimed = await this.prisma.$transaction(async (db) => {
      const res = await db.marketplaceOffer.updateMany({
        where: { id: offerId, status: { in: CREDIT_BALANCE_OPEN_STATUSES } },
        data: {
          balancePaidDeclaredAt: offer.balancePaidDeclaredAt ?? now,
          balancePaidAmount: offer.balancePaidAmount ?? offer.balanceAmount,
          balancePaymentMode: offer.balancePaymentMode ?? "direct",
          balanceConfirmedAt: now,
          status: OfferStatus.completed,
          completedAt: now
        }
      });
      if (res.count === 0) {
        return false;
      }
      await db.marketplaceCreditArbitration.updateMany({
        where: { offerId, resolvedAt: null },
        data: {
          resolvedAt: now,
          resolution: "paid_late",
          notes: notes?.trim() || null
        }
      });
      await db.marketplaceListing.update({
        where: { id: offer.listingId },
        data: {
          status: ListingStatus.sold,
          reservedForBuyerUserId: null,
          disputedAt: null,
          activeOfferCount: 0
        }
      });
      return true;
    });
    if (!claimed) {
      return this.serializeOffer(offerId, user.id);
    }
    if (onTime) {
      await this.creditScore.recordOnTimePayment(offer.buyerUserId);
    } else {
      await this.creditScore.recordLatePayment(offer.buyerUserId);
    }
    void this.push.sendToUser(
      offer.buyerUserId,
      "Solde confirmé",
      "Le vendeur a confirmé la réception du solde. Transaction crédit close.",
      { type: "marketplace_credit_completed", offerId }
    );
    return this.serializeOffer(offerId, user.id);
  }

  /**
   * Verse au vendeur l'acompte détenu (moins la commission), s'il ne l'est
   * pas déjà. Idempotent : le règlement est rejoué sous verrou.
   */
  private async releaseAdvanceToSeller(offerId: string): Promise<void> {
    const tx = await this.prisma.marketplaceTransaction.findUnique({
      where: { offerId },
      select: { id: true, status: true }
    });
    if (!tx) {
      throw new BadRequestException("Transaction introuvable");
    }
    if (tx.status === MarketplaceTransactionStatus.TRANSACTION_CLOSED) {
      return;
    }
    await this.transactions.settleCreditTransaction(tx.id);
    const after = await this.prisma.marketplaceTransaction.findUnique({
      where: { id: tx.id },
      select: { status: true }
    });
    if (after?.status !== MarketplaceTransactionStatus.TRANSACTION_CLOSED) {
      throw new BadRequestException(
        "Versement de l'acompte impossible à ce stade (remise des animaux non validée)"
      );
    }
  }

  /**
   * Impayé déclaré par le vendeur après l'échéance : l'acompte lui est versé,
   * l'acheteur est bloqué pour le crédit, l'annonce reste vendue (les
   * animaux sont partis).
   */
  private async declareDefault(
    offer: {
      id: string;
      listingId: string;
      buyerUserId: string;
      balanceAmount: Prisma.Decimal | null;
      listing: { sellerUserId: string; currency: string };
    },
    notes?: string
  ): Promise<void> {
    await this.releaseAdvanceToSeller(offer.id);
    const now = new Date();
    const claimed = await this.prisma.$transaction(async (db) => {
      const res = await db.marketplaceOffer.updateMany({
        where: { id: offer.id, status: { in: CREDIT_BALANCE_OPEN_STATUSES } },
        data: { status: OfferStatus.cancelled }
      });
      if (res.count === 0) {
        return false;
      }
      const resolved = await db.marketplaceCreditArbitration.updateMany({
        where: { offerId: offer.id, resolvedAt: null },
        data: {
          resolvedAt: now,
          resolution: "defaulted",
          notes: notes?.trim() || null
        }
      });
      if (resolved.count === 0) {
        await db.marketplaceCreditArbitration.create({
          data: {
            offerId: offer.id,
            listingId: offer.listingId,
            buyerUserId: offer.buyerUserId,
            sellerUserId: offer.listing.sellerUserId,
            balanceAmount: offer.balanceAmount ?? new Prisma.Decimal(0),
            resolvedAt: now,
            resolution: "defaulted",
            notes: notes?.trim() || null
          }
        });
      }
      await db.marketplaceListing.update({
        where: { id: offer.listingId },
        data: {
          status: ListingStatus.sold,
          reservedForBuyerUserId: null,
          disputedAt: null,
          activeOfferCount: 0
        }
      });
      return true;
    });
    if (!claimed) {
      return;
    }
    await this.creditScore.recordDefault(offer.buyerUserId);
    const balance = Number(offer.balanceAmount ?? 0);
    const amountLabel = `${Math.round(balance).toLocaleString("fr-FR")} ${currencyDisplayLabel(offer.listing.currency)}`;
    void this.push.sendToUser(
      offer.buyerUserId,
      "🔴 Impayé signalé par le vendeur",
      `Le vendeur signale ne pas avoir reçu le solde de ${amountLabel}. Vos achats sur la marketplace sont suspendus jusqu'au règlement. Vous pouvez contester dans l'application.`,
      { type: "marketplace_credit_defaulted", offerId: offer.id }
    );
    void this.push.sendToUser(
      offer.listing.sellerUserId,
      "Impayé enregistré",
      "L'acompte vous est versé. Les achats de l'acheteur sont suspendus. Si vous recevez le solde, levez l'impayé dans l'application.",
      { type: "marketplace_credit_defaulted", offerId: offer.id }
    );
  }

  async listCreditPending(user: User, farmId?: string) {
    if (farmId) {
      await this.farmAccess.requireFarmScopes(user.id, farmId, [
        FARM_SCOPE.marketplaceWrite
      ]);
    }
    const rows = await this.prisma.marketplaceOffer.findMany({
      where: {
        offerType: OfferType.credit,
        status: {
          in: [
            OfferStatus.balance_pending,
            OfferStatus.balance_declared,
            OfferStatus.arbitration
          ]
        },
        ...(farmId
          ? { listing: { farmId, sellerUserId: user.id } }
          : { buyerUserId: user.id })
      },
      orderBy: { balanceDueAt: "asc" },
      include: {
        listing: { select: { id: true, title: true, currency: true, farmId: true } },
        buyer: { select: { fullName: true } }
      },
      take: 50
    });
    return rows.map((r) => {
      const balancePending =
        r.status === OfferStatus.balance_pending &&
        r.balanceDueAt != null &&
        r.balancePaidDeclaredAt == null;
      return {
        id: r.id,
        listingId: r.listingId,
        listingTitle: r.listing.title,
        currency: r.listing.currency,
        balanceAmount: Number(r.balanceAmount ?? 0),
        balanceDueAt: r.balanceDueAt?.toISOString() ?? null,
        deadlineAt: balancePending
          ? r.balanceDueAt?.toISOString() ?? null
          : null,
        timeoutOutcomeKey: balancePending
          ? creditBalanceTimeoutOutcomeKey()
          : null,
        status: r.status,
        buyerName: r.buyer.fullName
      };
    });
  }

  async handleCreditReminders(): Promise<{ reminders: number; arbitrations: number }> {
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(startOfToday);
    endOfToday.setDate(endOfToday.getDate() + 1);

    let reminders = 0;
    let arbitrations = 0;

    const pending = await this.prisma.marketplaceOffer.findMany({
      where: {
        offerType: OfferType.credit,
        status: OfferStatus.balance_pending,
        balanceDueAt: { not: null },
        balancePaidDeclaredAt: null
      },
      include: {
        listing: { include: { farm: { select: { name: true } } } },
        buyer: { select: { fullName: true } }
      }
    });

    for (const offer of pending) {
      const due = offer.balanceDueAt!;
      const msPerDay = 86_400_000;
      if (now.getTime() <= due.getTime()) {
        continue;
      }
      const daysLate = Math.floor((now.getTime() - due.getTime()) / msPerDay);
      const balance = Number(offer.balanceAmount ?? 0);
      const farmName = offer.listing.farm?.name ?? "la ferme";
      const amountLabel = `${Math.round(balance).toLocaleString("fr-FR")} ${currencyDisplayLabel(offer.listing.currency)}`;

      if (daysLate === 1) {
        reminders += 2;
        void this.push.sendToUser(
          offer.buyerUserId,
          "🔴 Retard de paiement — solde dépassé",
          `Le solde de ${amountLabel} pour ${farmName} est en retard. Réglez le vendeur au plus vite.`,
          { type: "marketplace_credit_reminder", offerId: offer.id }
        );
        void this.push.sendToUser(
          offer.listing.sellerUserId,
          "⚠️ Solde acheteur en retard",
          `Le solde de ${amountLabel} est dépassé. Confirmez-le dès réception, ou signalez l'impayé dans l'application.`,
          { type: "marketplace_credit_reminder_seller", offerId: offer.id }
        );
      } else if (daysLate >= 2) {
        // Un seul arbitrage automatique par offre : si le vendeur l'a déjà
        // clos (« annulé »), on ne le relance pas chaque jour.
        const existing = await this.prisma.marketplaceCreditArbitration.findFirst({
          where: { offerId: offer.id }
        });
        if (existing) {
          continue;
        }
        arbitrations += 1;
        await this.prisma.$transaction([
          this.prisma.marketplaceOffer.update({
            where: { id: offer.id },
            data: { status: OfferStatus.arbitration }
          }),
          this.prisma.marketplaceListing.update({
            where: { id: offer.listingId },
            data: { disputedAt: now }
          }),
          this.prisma.marketplaceCreditArbitration.create({
            data: {
              offerId: offer.id,
              listingId: offer.listingId,
              buyerUserId: offer.buyerUserId,
              sellerUserId: offer.listing.sellerUserId,
              balanceAmount: offer.balanceAmount ?? new Prisma.Decimal(0)
            }
          })
        ]);
        await this.creditScore.recordArbitrationTriggered(offer.buyerUserId);
        void this.push.sendToUser(
          offer.buyerUserId,
          "🔴 Délai dépassé — arbitrage en cours",
          `Résolvez le paiement de ${amountLabel} immédiatement`,
          { type: "marketplace_credit_arbitration", offerId: offer.id }
        );
        void this.push.sendToUser(
          offer.listing.sellerUserId,
          "⚠️ Arbitrage automatique lancé",
          `Délai de solde dépassé pour ${offer.buyer.fullName ?? "l'acheteur"}`,
          { type: "marketplace_credit_arbitration", offerId: offer.id }
        );
      }
    }
    return { reminders, arbitrations };
  }

  async resolveArbitration(
    user: User,
    arbitrationId: string,
    resolution: "paid_late" | "defaulted" | "cancelled",
    notes?: string
  ) {
    const row = await this.prisma.marketplaceCreditArbitration.findUnique({
      where: { id: arbitrationId }
    });
    if (!row || row.resolvedAt) {
      throw new BadRequestException("Arbitrage introuvable ou déjà résolu");
    }
    // Seul le vendeur clôt l'arbitrage : l'acheteur ne peut pas s'en
    // libérer seul. Son recours passe par la contestation d'un impayé.
    if (row.sellerUserId !== user.id) {
      throw new ForbiddenException("Seul le vendeur peut clore l'arbitrage");
    }
    if (resolution === "paid_late") {
      await this.confirmBalanceReceived(user, row.offerId, true, notes);
      return { ok: true };
    }
    if (resolution === "defaulted") {
      const offer = await this.requireSellerCreditOffer(row.offerId, user.id);
      if (!CREDIT_BALANCE_OPEN_STATUSES.includes(offer.status)) {
        throw new BadRequestException("Aucun solde en attente sur cette offre");
      }
      await this.declareDefault(offer, notes);
      return { ok: true };
    }
    // « Annulé » par le vendeur : il laisse plus de temps. L'arbitrage est
    // clos et l'offre revient en attente de solde (la dette reste due) ;
    // le vendeur peut toujours confirmer le solde ou signaler l'impayé.
    const now = new Date();
    await this.prisma.$transaction(async (db) => {
      await db.marketplaceCreditArbitration.update({
        where: { id: arbitrationId },
        data: {
          resolvedAt: now,
          resolution: "cancelled",
          notes: notes?.trim() || null
        }
      });
      await db.marketplaceOffer.updateMany({
        where: { id: row.offerId, status: OfferStatus.arbitration },
        data: { status: OfferStatus.balance_pending }
      });
      await db.marketplaceListing.update({
        where: { id: row.listingId },
        data: { disputedAt: null }
      });
    });
    return { ok: true };
  }

  private async requireSellerListing(user: User, listingId: string) {
    const listing = await this.prisma.marketplaceListing.findFirst({
      where: { id: listingId, sellerUserId: user.id }
    });
    if (!listing) {
      throw new NotFoundException("Annonce introuvable");
    }
    if (listing.farmId) {
      await this.farmAccess.requireFarmScopes(user.id, listing.farmId, [
        FARM_SCOPE.marketplaceWrite
      ]);
    }
    return listing;
  }

  private async requireCreditOffer(offerId: string, listingId: string) {
    const offer = await this.prisma.marketplaceOffer.findFirst({
      where: { id: offerId, listingId, offerType: OfferType.credit }
    });
    if (!offer) {
      throw new NotFoundException("Offre crédit introuvable");
    }
    return offer;
  }

  private async requireBuyerCreditOffer(offerId: string, userId: string) {
    const offer = await this.prisma.marketplaceOffer.findFirst({
      where: { id: offerId, buyerUserId: userId, offerType: OfferType.credit }
    });
    if (!offer) {
      throw new NotFoundException("Offre introuvable");
    }
    return offer;
  }

  private async requireSellerCreditOffer(offerId: string, userId: string) {
    const offer = await this.prisma.marketplaceOffer.findFirst({
      where: {
        id: offerId,
        offerType: OfferType.credit,
        listing: { sellerUserId: userId }
      },
      include: { listing: true }
    });
    if (!offer) {
      throw new NotFoundException("Offre introuvable");
    }
    return offer;
  }

  async serializeOffer(offerId: string, viewerUserId: string) {
    const offer = await this.prisma.marketplaceOffer.findUnique({
      where: { id: offerId },
      include: {
        listing: { select: { title: true, currency: true, category: true, sellerUserId: true } },
        buyer: { select: { id: true, fullName: true } },
        transaction: { select: { id: true } }
      }
    });
    if (!offer) {
      throw new NotFoundException();
    }
    const isBuyer = offer.buyerUserId === viewerUserId;
    const isSeller = offer.listing.sellerUserId === viewerUserId;
    const creditView =
      isBuyer || isSeller
        ? await this.creditScore.getForUser(offer.buyerUserId)
        : null;
    // Producteur : buyerMeteo sans late/default. Acheteur : vue complète pour soi.
    const buyerMeteo =
      isSeller && creditView
        ? this.creditScore.toBuyerMeteo(creditView)
        : null;
    const buyerCreditScore = creditView
      ? isSeller
        ? {
            score: creditView.score,
            emoji: creditView.emoji,
            label: creditView.label,
            color: creditView.color,
            blocked: creditView.blocked,
            creditTransactionsCount: creditView.creditTransactionsCount,
            creditOnTimeCount: creditView.creditOnTimeCount
          }
        : creditView
      : null;
    // Échéance solde crédit (P-43) : miroir exact du cron dailyCreditReminders
    // (arbitrage à J+2). Uniquement quand un solde reste dû.
    const balanceDeadlinePending =
      offer.status === OfferStatus.balance_pending &&
      offer.balanceDueAt != null &&
      offer.balancePaidDeclaredAt == null;
    return {
      id: offer.id,
      listingId: offer.listingId,
      listingTitle: offer.listing.title,
      currency: offer.listing.currency,
      offerType: offer.offerType,
      status: offer.status,
      offeredPrice: Number(offer.offeredPrice),
      advancePercentage: offer.advancePercentage,
      advanceAmount: offer.advanceAmount ? Number(offer.advanceAmount) : null,
      balanceAmount: offer.balanceAmount ? Number(offer.balanceAmount) : null,
      balanceDueDays: offer.balanceDueDays,
      balanceDueAt: offer.balanceDueAt?.toISOString() ?? null,
      deadlineAt: balanceDeadlinePending
        ? offer.balanceDueAt?.toISOString() ?? null
        : null,
      timeoutOutcomeKey: balanceDeadlinePending
        ? creditBalanceTimeoutOutcomeKey()
        : null,
      deliveredAt: offer.deliveredAt?.toISOString() ?? null,
      advancePaidDeclaredAt: offer.advancePaidDeclaredAt?.toISOString() ?? null,
      advanceConfirmedAt: offer.advanceConfirmedAt?.toISOString() ?? null,
      balancePaidDeclaredAt: offer.balancePaidDeclaredAt?.toISOString() ?? null,
      balanceConfirmedAt: offer.balanceConfirmedAt?.toISOString() ?? null,
      message: offer.message,
      buyerName: offer.buyer.fullName,
      buyerMeteo,
      buyerCreditScore,
      transactionId: offer.transaction?.id ?? null
    };
  }
}
