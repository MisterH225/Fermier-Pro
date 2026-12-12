import { ForbiddenException, Injectable } from "@nestjs/common";
import {
  BuyerCreditScore,
  MarketplaceCreditArbitrationResolution,
  MarketplaceCreditDefaultReview,
  Prisma
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export type CreditScoreView = {
  score: BuyerCreditScore;
  emoji: string;
  label: string;
  color: string;
  blocked: boolean;
  creditTransactionsCount: number;
  creditOnTimeCount: number;
  creditLateCount: number;
  creditDefaultCount: number;
};

/**
 * Vue producteur — Météo Acheteur.
 * Jamais creditLateCount / creditDefaultCount (seulement le niveau agrégé).
 */
export type BuyerMeteoView = {
  creditScore: BuyerCreditScore;
  /** Identifiant MétéoProfil (7 niveaux). */
  meteoLevel: string;
  creditTransactionsCount: number;
  creditOnTimeCount: number;
  creditBlocked: boolean;
};

const SCORE_META: Record<
  BuyerCreditScore,
  { emoji: string; label: string; color: string }
> = {
  excellent: { emoji: "⭐", label: "Excellent", color: "#1D9E75" },
  bon: { emoji: "✅", label: "Bon", color: "#4A90D9" },
  nouveau: { emoji: "🆕", label: "Nouveau", color: "#B4B2A9" },
  attention: { emoji: "⚠️", label: "Attention", color: "#BA7517" },
  risque: { emoji: "🔴", label: "Risqué", color: "#E24B4A" }
};

/** Aligné sur apps/mobile/src/constants/meteoProfil.ts (creditScoreToNumeric + getMeteoLevel). */
const METEO_BY_SCORE: Record<BuyerCreditScore, string> = {
  excellent: "soleil_plomb",
  bon: "grande_chaleur",
  nouveau: "brise",
  attention: "eclaircie",
  risque: "debutant"
};

/** Code d'erreur renvoyé au mobile quand un acheteur a un impayé actif. */
export const BUYER_SUSPENDED_CODE = "BUYER_SUSPENDED_UNPAID_CREDIT";

/**
 * Impayé « actif » : déclaré par le vendeur, ni levé (solde finalement
 * reçu) ni annulé par l'équipe après contestation. Source de vérité de la
 * suspension des achats ; buyerProfile.creditBlocked n'en est qu'un cache.
 */
export function activeDefaultWhere(
  buyerUserId: string
): Prisma.MarketplaceCreditArbitrationWhereInput {
  return {
    buyerUserId,
    resolution: MarketplaceCreditArbitrationResolution.defaulted,
    liftedAt: null,
    OR: [
      { reviewOutcome: null },
      { reviewOutcome: { not: MarketplaceCreditDefaultReview.overturned } }
    ]
  };
}

/**
 * Garde de suspension utilisable hors du module marketplace (boutiques
 * commerçants, commandes de composition) sans dépendance circulaire : un
 * acheteur en défaut est bloqué partout tant que l'impayé reste actif.
 */
export async function assertBuyerNotSuspendedWith(
  prisma: Pick<PrismaService, "marketplaceCreditArbitration">,
  buyerUserId: string,
  opts: { asSeller?: boolean } = {}
): Promise<void> {
  const active = await prisma.marketplaceCreditArbitration.count({
    where: activeDefaultWhere(buyerUserId)
  });
  if (active === 0) {
    return;
  }
  throw new ForbiddenException({
    code: BUYER_SUSPENDED_CODE,
    message: opts.asSeller
      ? "Cet acheteur a un impayé en cours : ses achats sont suspendus. Vous ne pouvez pas accepter son offre."
      : "Vos achats sont suspendus : un vendeur a signalé un solde impayé. Réglez-le ou contestez-le depuis l'application."
  });
}


@Injectable()
export class CreditScoreService {
  constructor(private readonly prisma: PrismaService) {}

  meta(score: BuyerCreditScore) {
    return SCORE_META[score];
  }

  async getForUser(userId: string): Promise<CreditScoreView> {
    const row = await this.ensureProfile(userId);
    return this.toView(row);
  }

  /**
   * Batch de getForUser : 1 findMany (+ createMany si profils manquants).
   * Même vue que getForUser pour chaque userId.
   */
  async getForUsers(userIds: string[]): Promise<Map<string, CreditScoreView>> {
    const unique = [...new Set(userIds.filter(Boolean))];
    const out = new Map<string, CreditScoreView>();
    if (unique.length === 0) return out;

    let rows = await this.prisma.buyerProfile.findMany({
      where: { userId: { in: unique } }
    });
    const found = new Set(rows.map((r) => r.userId));
    const missing = unique.filter((id) => !found.has(id));
    if (missing.length > 0) {
      await this.prisma.buyerProfile.createMany({
        data: missing.map((userId) => ({ userId })),
        skipDuplicates: true
      });
      rows = await this.prisma.buyerProfile.findMany({
        where: { userId: { in: unique } }
      });
    }
    for (const row of rows) {
      out.set(row.userId, this.toView(row));
    }
    return out;
  }

  async getBuyerMeteoForUser(userId: string): Promise<BuyerMeteoView> {
    const view = await this.getForUser(userId);
    return this.toBuyerMeteo(view);
  }

  /** Payload sûr pour les producteurs (propositions reçues). */
  toBuyerMeteo(view: CreditScoreView): BuyerMeteoView {
    return {
      creditScore: view.score,
      meteoLevel: METEO_BY_SCORE[view.score],
      creditTransactionsCount: view.creditTransactionsCount,
      creditOnTimeCount: view.creditOnTimeCount,
      creditBlocked: view.blocked
    };
  }

  async isCreditBlocked(userId: string): Promise<boolean> {
    const row = await this.ensureProfile(userId);
    return (
      row.creditBlocked ||
      (row.creditScore === BuyerCreditScore.risque && row.creditDefaultCount > 0)
    );
  }

  async recordOnTimePayment(userId: string): Promise<CreditScoreView> {
    const row = await this.ensureProfile(userId);
    const onTime = row.creditOnTimeCount + 1;
    const total = row.creditTransactionsCount + 1;
    let score = row.creditScore;
    if (total >= 5 && onTime === total && row.creditLateCount === 0) {
      score = BuyerCreditScore.excellent;
    } else if (total >= 2 && row.creditLateCount <= 1) {
      score = BuyerCreditScore.bon;
    } else if (total === 1) {
      score = BuyerCreditScore.nouveau;
    }
    await this.prisma.buyerProfile.update({
      where: { userId },
      data: {
        creditTransactionsCount: total,
        creditOnTimeCount: onTime,
        creditScore: row.creditDefaultCount > 0 ? BuyerCreditScore.risque : score
      }
    });
    // Un paiement à l'heure ne lève pas un autre impayé encore actif.
    return this.refreshBuyerSuspension(userId);
  }

  async recordLatePayment(userId: string): Promise<CreditScoreView> {
    const row = await this.ensureProfile(userId);
    const late = row.creditLateCount + 1;
    const total = row.creditTransactionsCount + 1;
    let score: BuyerCreditScore =
      late >= 2 || row.creditDefaultCount > 0
        ? BuyerCreditScore.attention
        : BuyerCreditScore.bon;
    if (late >= 3) {
      score = BuyerCreditScore.risque;
    }
    const updated = await this.prisma.buyerProfile.update({
      where: { userId },
      data: {
        creditTransactionsCount: total,
        creditLateCount: late,
        creditScore: score
      }
    });
    return this.toView(updated);
  }

  async recordArbitrationTriggered(userId: string): Promise<CreditScoreView> {
    const updated = await this.prisma.buyerProfile.update({
      where: { userId },
      data: {
        creditScore: BuyerCreditScore.attention,
        creditLateCount: { increment: 1 }
      }
    });
    return this.toView(updated);
  }

  async recordDefault(userId: string): Promise<CreditScoreView> {
    // Un impayé doit toujours bloquer l'acheteur, même sans profil existant.
    await this.ensureProfile(userId);
    const updated = await this.prisma.buyerProfile.update({
      where: { userId },
      data: {
        creditScore: BuyerCreditScore.risque,
        creditDefaultCount: { increment: 1 },
        creditBlocked: true
      }
    });
    return this.toView(updated);
  }

  /** Nombre d'impayés actifs de l'acheteur (voir activeDefaultWhere). */
  async countActiveDefaults(userId: string): Promise<number> {
    return this.prisma.marketplaceCreditArbitration.count({
      where: activeDefaultWhere(userId)
    });
  }

  /**
   * Achats suspendus partout (marketplace, boutiques commerçants,
   * compositions) tant qu'un impayé reste actif. L'accès à
   * l'application, la vente et la gestion de ferme restent ouverts pour
   * que l'acheteur puisse régler et contester.
   */
  async isMarketplaceBuyingSuspended(userId: string): Promise<boolean> {
    return (await this.countActiveDefaults(userId)) > 0;
  }

  /**
   * Refuse un achat d'un acheteur suspendu. `asSeller` : le vendeur tente
   * d'accepter l'offre d'un acheteur suspendu.
   */
  async assertBuyerNotSuspended(
    buyerUserId: string,
    opts: { asSeller?: boolean } = {}
  ): Promise<void> {
    return assertBuyerNotSuspendedWith(this.prisma, buyerUserId, opts);
  }

  /**
   * Recalcule le cache creditBlocked depuis les impayés actifs. Corrige
   * l'ancien comportement qui débloquait l'acheteur à la première levée
   * même s'il restait d'autres impayés.
   */
  async refreshBuyerSuspension(userId: string): Promise<CreditScoreView> {
    await this.ensureProfile(userId);
    const active = await this.countActiveDefaults(userId);
    const updated = await this.prisma.buyerProfile.update({
      where: { userId },
      data: { creditBlocked: active > 0 }
    });
    return this.toView(updated);
  }

  /**
   * Un impayé cesse de compter : levé par le vendeur (solde reçu en retard,
   * `asLatePayment`) ou annulé par l'équipe après contestation.
   */
  async recordDefaultCleared(
    userId: string,
    opts: { asLatePayment: boolean }
  ): Promise<CreditScoreView> {
    const row = await this.ensureProfile(userId);
    const defaults = Math.max(0, row.creditDefaultCount - 1);
    const total = row.creditTransactionsCount + (opts.asLatePayment ? 1 : 0);
    const late = row.creditLateCount + (opts.asLatePayment ? 1 : 0);
    let score: BuyerCreditScore;
    if (defaults > 0) {
      score = BuyerCreditScore.risque;
    } else if (total === 0) {
      score = BuyerCreditScore.nouveau;
    } else if (row.creditOnTimeCount >= 3 && late <= 1) {
      score = BuyerCreditScore.bon;
    } else {
      score = BuyerCreditScore.attention;
    }
    await this.prisma.buyerProfile.update({
      where: { userId },
      data: {
        creditDefaultCount: defaults,
        creditTransactionsCount: total,
        creditLateCount: late,
        creditScore: score
      }
    });
    return this.refreshBuyerSuspension(userId);
  }

  private async ensureProfile(userId: string) {
    return this.prisma.buyerProfile.upsert({
      where: { userId },
      create: { userId },
      update: {}
    });
  }

  private toView(row: {
    creditScore: BuyerCreditScore;
    creditBlocked: boolean;
    creditTransactionsCount: number;
    creditOnTimeCount: number;
    creditLateCount: number;
    creditDefaultCount: number;
  }): CreditScoreView {
    const meta = SCORE_META[row.creditScore];
    return {
      score: row.creditScore,
      emoji: meta.emoji,
      label: meta.label,
      color: meta.color,
      blocked: row.creditBlocked,
      creditTransactionsCount: row.creditTransactionsCount,
      creditOnTimeCount: row.creditOnTimeCount,
      creditLateCount: row.creditLateCount,
      creditDefaultCount: row.creditDefaultCount
    };
  }
}
