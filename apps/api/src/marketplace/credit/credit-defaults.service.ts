import { currencyDisplayLabel } from "@fermier/types";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException
} from "@nestjs/common";
import type { User } from "@prisma/client";
import {
  MarketplaceCreditArbitrationResolution,
  MarketplaceCreditDefaultReview,
  OfferStatus,
  Prisma
} from "@prisma/client";
import { AUDIT_ACTION } from "../../common/audit.constants";
import { AuditService } from "../../common/audit.service";
import { PrismaService } from "../../prisma/prisma.service";
import { PushNotificationsService } from "../../push-notifications/push-notifications.service";
import { CreditScoreService } from "./credit-score.service";

/** Délai pour contester un impayé, à compter de sa déclaration. */
export const CONTEST_WINDOW_DAYS = 14;
/** Relances à l'acheteur : tous les N jours, pendant M jours après l'impayé. */
export const DEFAULT_REMINDER_EVERY_DAYS = 3;
export const DEFAULT_REMINDER_MAX_DAYS = 30;
export const CONTEST_REASON_MIN = 10;
export const CONTEST_REASON_MAX = 2000;

const DAY_MS = 86_400_000;

export type CreditDefaultStatus =
  | "active"
  | "contested"
  | "upheld"
  | "overturned"
  | "lifted";

export type AdminCreditDefaultFilter = "contested" | "active" | "all";

type DefaultRow = Prisma.MarketplaceCreditArbitrationGetPayload<{
  include: {
    listing: { select: { title: true; currency: true } };
    buyer: { select: { id: true; fullName: true } };
    seller: { select: { id: true; fullName: true } };
  };
}>;

const DEFAULT_INCLUDE = {
  listing: { select: { title: true, currency: true } },
  buyer: { select: { id: true, fullName: true } },
  seller: { select: { id: true, fullName: true } }
} as const;

/** Statut lisible d'un impayé (ordre : levée, revue, contestation). */
export function creditDefaultStatus(row: {
  liftedAt: Date | null;
  reviewOutcome: MarketplaceCreditDefaultReview | null;
  contestedAt: Date | null;
}): CreditDefaultStatus {
  if (row.liftedAt) return "lifted";
  if (row.reviewOutcome === MarketplaceCreditDefaultReview.overturned) {
    return "overturned";
  }
  if (row.reviewOutcome === MarketplaceCreditDefaultReview.upheld) {
    return "upheld";
  }
  if (row.contestedAt) return "contested";
  return "active";
}

/** Fin du délai de contestation (null si l'impayé n'est pas daté). */
export function contestDeadline(resolvedAt: Date | null): Date | null {
  return resolvedAt
    ? new Date(resolvedAt.getTime() + CONTEST_WINDOW_DAYS * DAY_MS)
    : null;
}

/**
 * Relance due ? Pas pendant une contestation en attente de revue, pas après
 * levée ou annulation, au plus tous les N jours, pendant M jours.
 */
export function isDefaultReminderDue(
  row: {
    resolvedAt: Date | null;
    lastReminderAt: Date | null;
    liftedAt: Date | null;
    contestedAt: Date | null;
    reviewedAt: Date | null;
    reviewOutcome: MarketplaceCreditDefaultReview | null;
  },
  now: Date
): boolean {
  if (!row.resolvedAt || row.liftedAt) return false;
  if (row.reviewOutcome === MarketplaceCreditDefaultReview.overturned) {
    return false;
  }
  if (row.contestedAt && !row.reviewedAt) return false;
  const age = now.getTime() - row.resolvedAt.getTime();
  if (age > DEFAULT_REMINDER_MAX_DAYS * DAY_MS) return false;
  const since = row.lastReminderAt ?? row.resolvedAt;
  return now.getTime() - since.getTime() >= DEFAULT_REMINDER_EVERY_DAYS * DAY_MS - 60_000;
}

/**
 * Recours de l'acheteur après un impayé déclaré par le vendeur :
 * contestation (une fois), levée par le vendeur (solde finalement reçu),
 * revue par l'équipe (maintenu / annulé) et relances.
 */
@Injectable()
export class CreditDefaultsService {
  private readonly log = new Logger(CreditDefaultsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushNotificationsService,
    private readonly creditScore: CreditScoreService,
    private readonly audit: AuditService
  ) {}

  /** Impayés de l'acheteur connecté (actifs d'abord) + état de suspension. */
  async listMine(user: User) {
    const rows = await this.prisma.marketplaceCreditArbitration.findMany({
      where: {
        buyerUserId: user.id,
        resolution: MarketplaceCreditArbitrationResolution.defaulted
      },
      include: DEFAULT_INCLUDE,
      orderBy: { resolvedAt: "desc" },
      take: 50
    });
    const items = rows.map((r) => this.serialize(r, "buyer"));
    const activeCount = items.filter((i) => i.isActive).length;
    return { suspended: activeCount > 0, activeCount, items };
  }

  /** Impayés que le vendeur connecté a déclarés (pour lever l'impayé). */
  async listAsSeller(user: User) {
    const rows = await this.prisma.marketplaceCreditArbitration.findMany({
      where: {
        sellerUserId: user.id,
        resolution: MarketplaceCreditArbitrationResolution.defaulted
      },
      include: DEFAULT_INCLUDE,
      orderBy: { resolvedAt: "desc" },
      take: 50
    });
    return rows.map((r) => this.serialize(r, "seller"));
  }

  async contest(user: User, arbitrationId: string, reason: string) {
    const text = (reason ?? "").trim();
    if (text.length < CONTEST_REASON_MIN) {
      throw new BadRequestException(
        `Expliquez votre contestation en au moins ${CONTEST_REASON_MIN} caractères.`
      );
    }
    const row = await this.requireDefault(arbitrationId);
    if (row.buyerUserId !== user.id) {
      throw new ForbiddenException("Cet impayé ne vous concerne pas");
    }
    if (row.liftedAt || row.reviewOutcome) {
      throw new BadRequestException("Cet impayé est déjà clos");
    }
    if (row.contestedAt) {
      throw new BadRequestException("Vous avez déjà contesté cet impayé");
    }
    const deadline = contestDeadline(row.resolvedAt);
    if (deadline && Date.now() > deadline.getTime()) {
      throw new BadRequestException(
        `Le délai de contestation (${CONTEST_WINDOW_DAYS} jours) est dépassé.`
      );
    }
    const now = new Date();
    const res = await this.prisma.marketplaceCreditArbitration.updateMany({
      where: {
        id: row.id,
        contestedAt: null,
        liftedAt: null,
        reviewOutcome: null
      },
      data: {
        contestedAt: now,
        contestReason: text.slice(0, CONTEST_REASON_MAX)
      }
    });
    if (res.count === 0) {
      throw new BadRequestException("Cet impayé a changé entre-temps, rechargez");
    }
    await this.audit.record({
      actorUserId: user.id,
      action: AUDIT_ACTION.marketplaceCreditDefaultContested,
      resourceType: "MarketplaceCreditArbitration",
      resourceId: row.id,
      metadata: { offerId: row.offerId }
    });
    void this.push.sendToUser(
      row.sellerUserId,
      "Impayé contesté par l'acheteur",
      `L'acheteur conteste l'impayé sur « ${row.listing.title} ». L'équipe Fermier Pro va examiner. Si vous avez reçu le solde, confirmez-le dans l'application.`,
      { type: "marketplace_credit_default_contested", offerId: row.offerId }
    );
    this.log.log(`credit default ${row.id} contesté par l'acheteur`);
    return this.serialize(
      await this.requireDefault(arbitrationId),
      "buyer"
    );
  }

  /**
   * Le vendeur a finalement reçu le solde : l'impayé est levé, l'offre
   * close comme payée en retard, la suspension recalculée.
   */
  async lift(user: User, arbitrationId: string, notes?: string) {
    const row = await this.requireDefault(arbitrationId);
    if (row.sellerUserId !== user.id) {
      throw new ForbiddenException("Seul le vendeur peut lever l'impayé");
    }
    if (row.liftedAt) {
      throw new BadRequestException("Impayé déjà levé");
    }
    if (row.reviewOutcome === MarketplaceCreditDefaultReview.overturned) {
      throw new BadRequestException("Impayé déjà annulé par l'équipe");
    }
    const now = new Date();
    const claimed = await this.prisma.$transaction(async (db) => {
      const res = await db.marketplaceCreditArbitration.updateMany({
        where: { id: row.id, liftedAt: null },
        data: { liftedAt: now, notes: this.appendNote(row.notes, notes) }
      });
      if (res.count === 0) return false;
      await this.closeOfferAsPaid(db, row.offerId, now);
      return true;
    });
    if (!claimed) {
      return this.serialize(await this.requireDefault(arbitrationId), "seller");
    }
    const view = await this.creditScore.recordDefaultCleared(row.buyerUserId, {
      asLatePayment: true
    });
    await this.audit.record({
      actorUserId: user.id,
      action: AUDIT_ACTION.marketplaceCreditDefaultLifted,
      resourceType: "MarketplaceCreditArbitration",
      resourceId: row.id,
      metadata: { offerId: row.offerId, buyerUserId: row.buyerUserId }
    });
    void this.push.sendToUser(
      row.buyerUserId,
      "✅ Impayé levé",
      view.blocked
        ? `Le vendeur a confirmé avoir reçu le solde pour « ${row.listing.title} ». D'autres impayés restent en cours : vos achats restent suspendus.`
        : `Le vendeur a confirmé avoir reçu le solde pour « ${row.listing.title} ». Vos achats sont de nouveau ouverts.`,
      { type: "marketplace_credit_default_lifted", offerId: row.offerId }
    );
    return this.serialize(await this.requireDefault(arbitrationId), "seller");
  }

  async adminList(filter: AdminCreditDefaultFilter = "contested") {
    const base: Prisma.MarketplaceCreditArbitrationWhereInput = {
      resolution: MarketplaceCreditArbitrationResolution.defaulted
    };
    let where: Prisma.MarketplaceCreditArbitrationWhereInput = base;
    if (filter === "contested") {
      where = {
        ...base,
        contestedAt: { not: null },
        reviewedAt: null,
        liftedAt: null
      };
    } else if (filter === "active") {
      where = {
        ...base,
        liftedAt: null,
        OR: [
          { reviewOutcome: null },
          { reviewOutcome: { not: MarketplaceCreditDefaultReview.overturned } }
        ]
      };
    }
    const rows = await this.prisma.marketplaceCreditArbitration.findMany({
      where,
      include: DEFAULT_INCLUDE,
      orderBy:
        filter === "contested" ? { contestedAt: "asc" } : { resolvedAt: "desc" },
      take: 200
    });
    return rows.map((r) => this.serialize(r, "admin"));
  }

  /**
   * Revue d'un impayé contesté. `overturned` : l'impayé ne compte plus, la
   * suspension est recalculée. `upheld` : l'impayé est maintenu.
   */
  async adminReview(
    admin: User,
    arbitrationId: string,
    outcome: MarketplaceCreditDefaultReview,
    notes?: string
  ) {
    const row = await this.requireDefault(arbitrationId);
    if (!row.contestedAt) {
      throw new BadRequestException("Seul un impayé contesté peut être examiné");
    }
    if (row.reviewedAt || row.liftedAt) {
      throw new BadRequestException("Impayé déjà examiné ou levé");
    }
    const now = new Date();
    const claimed = await this.prisma.$transaction(async (db) => {
      const res = await db.marketplaceCreditArbitration.updateMany({
        where: { id: row.id, reviewedAt: null, liftedAt: null },
        data: {
          reviewedAt: now,
          reviewedByUserId: admin.id,
          reviewOutcome: outcome,
          reviewNotes: notes?.trim() || null
        }
      });
      if (res.count === 0) return false;
      if (outcome === MarketplaceCreditDefaultReview.overturned) {
        await this.closeOfferAsPaid(db, row.offerId, now);
      }
      return true;
    });
    if (!claimed) {
      throw new BadRequestException("Impayé déjà examiné entre-temps");
    }
    await this.audit.record({
      actorUserId: admin.id,
      action: AUDIT_ACTION.marketplaceCreditDefaultReviewed,
      resourceType: "MarketplaceCreditArbitration",
      resourceId: row.id,
      metadata: {
        offerId: row.offerId,
        buyerUserId: row.buyerUserId,
        outcome
      }
    });
    if (outcome === MarketplaceCreditDefaultReview.overturned) {
      const view = await this.creditScore.recordDefaultCleared(row.buyerUserId, {
        asLatePayment: false
      });
      void this.push.sendToUser(
        row.buyerUserId,
        "✅ Contestation acceptée",
        view.blocked
          ? `L'impayé sur « ${row.listing.title} » est annulé. D'autres impayés restent en cours : vos achats restent suspendus.`
          : `L'impayé sur « ${row.listing.title} » est annulé. Vos achats sont de nouveau ouverts.`,
        { type: "marketplace_credit_default_reviewed", offerId: row.offerId }
      );
      void this.push.sendToUser(
        row.sellerUserId,
        "Impayé annulé après examen",
        `Après examen, l'équipe Fermier Pro a annulé l'impayé sur « ${row.listing.title} ».`,
        { type: "marketplace_credit_default_reviewed", offerId: row.offerId }
      );
    } else {
      await this.creditScore.refreshBuyerSuspension(row.buyerUserId);
      void this.push.sendToUser(
        row.buyerUserId,
        "Contestation rejetée",
        `Après examen, l'impayé sur « ${row.listing.title} » est maintenu. Réglez le vendeur : il pourra lever l'impayé dans l'application.`,
        { type: "marketplace_credit_default_reviewed", offerId: row.offerId }
      );
      void this.push.sendToUser(
        row.sellerUserId,
        "Impayé maintenu après examen",
        `L'impayé sur « ${row.listing.title} » est maintenu. Si l'acheteur vous règle, levez-le dans l'application.`,
        { type: "marketplace_credit_default_reviewed", offerId: row.offerId }
      );
    }
    return this.serialize(await this.requireDefault(arbitrationId), "admin");
  }

  /** Relances aux acheteurs suspendus (cron quotidien). */
  async sendDefaultReminders(now = new Date()): Promise<number> {
    const since = new Date(now.getTime() - DEFAULT_REMINDER_MAX_DAYS * DAY_MS);
    const rows = await this.prisma.marketplaceCreditArbitration.findMany({
      where: {
        resolution: MarketplaceCreditArbitrationResolution.defaulted,
        liftedAt: null,
        resolvedAt: { gte: since }
      },
      include: DEFAULT_INCLUDE,
      take: 500
    });
    let sent = 0;
    for (const row of rows) {
      if (!isDefaultReminderDue(row, now)) continue;
      const res = await this.prisma.marketplaceCreditArbitration.updateMany({
        where: { id: row.id, lastReminderAt: row.lastReminderAt },
        data: { lastReminderAt: now }
      });
      if (res.count === 0) continue;
      sent += 1;
      const amount = `${Math.round(Number(row.balanceAmount)).toLocaleString("fr-FR")} ${currencyDisplayLabel(row.listing.currency)}`;
      const canContest =
        !row.contestedAt &&
        (contestDeadline(row.resolvedAt)?.getTime() ?? 0) > now.getTime();
      void this.push.sendToUser(
        row.buyerUserId,
        "🔴 Solde impayé : achats suspendus",
        canContest
          ? `Réglez les ${amount} dus au vendeur pour « ${row.listing.title} ». Vous pouvez aussi contester dans l'application.`
          : `Réglez les ${amount} dus au vendeur pour « ${row.listing.title} » pour rouvrir vos achats.`,
        { type: "marketplace_credit_default_reminder", offerId: row.offerId }
      );
    }
    return sent;
  }

  private async closeOfferAsPaid(
    db: Prisma.TransactionClient,
    offerId: string,
    now: Date
  ): Promise<void> {
    const offer = await db.marketplaceOffer.findUnique({
      where: { id: offerId },
      select: {
        status: true,
        balanceAmount: true,
        balancePaidAmount: true,
        balancePaymentMode: true,
        balancePaidDeclaredAt: true
      }
    });
    if (!offer || offer.status === OfferStatus.completed) return;
    await db.marketplaceOffer.update({
      where: { id: offerId },
      data: {
        status: OfferStatus.completed,
        completedAt: now,
        balanceConfirmedAt: now,
        balancePaidDeclaredAt: offer.balancePaidDeclaredAt ?? now,
        balancePaidAmount: offer.balancePaidAmount ?? offer.balanceAmount,
        balancePaymentMode: offer.balancePaymentMode ?? "direct"
      }
    });
  }

  private appendNote(existing: string | null, extra?: string): string | null {
    const add = extra?.trim();
    if (!add) return existing;
    return existing ? `${existing}\n${add}` : add;
  }

  private async requireDefault(id: string): Promise<DefaultRow> {
    const row = await this.prisma.marketplaceCreditArbitration.findUnique({
      where: { id },
      include: DEFAULT_INCLUDE
    });
    if (
      !row ||
      row.resolution !== MarketplaceCreditArbitrationResolution.defaulted
    ) {
      throw new NotFoundException("Impayé introuvable");
    }
    return row;
  }

  private serialize(row: DefaultRow, viewer: "buyer" | "seller" | "admin") {
    const status = creditDefaultStatus(row);
    const deadline = contestDeadline(row.resolvedAt);
    const now = Date.now();
    return {
      id: row.id,
      offerId: row.offerId,
      listingId: row.listingId,
      listingTitle: row.listing.title,
      currency: row.listing.currency,
      balanceAmount: Number(row.balanceAmount),
      declaredAt: row.resolvedAt,
      status,
      isActive: status === "active" || status === "contested" || status === "upheld",
      contestedAt: row.contestedAt,
      contestReason: row.contestReason,
      contestDeadline: deadline,
      canContest:
        viewer === "buyer" &&
        status === "active" &&
        !!deadline &&
        now <= deadline.getTime(),
      reviewedAt: row.reviewedAt,
      reviewOutcome: row.reviewOutcome,
      reviewNotes: row.reviewNotes,
      liftedAt: row.liftedAt,
      sellerNotes: viewer === "buyer" ? null : row.notes,
      buyer:
        viewer === "buyer"
          ? undefined
          : { id: row.buyer.id, fullName: row.buyer.fullName },
      seller:
        viewer === "seller"
          ? undefined
          : { id: row.seller.id, fullName: row.seller.fullName }
    };
  }
}
