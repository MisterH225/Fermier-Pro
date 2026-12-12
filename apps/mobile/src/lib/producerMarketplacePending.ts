import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type {
  MarketplaceOfferReceivedRow,
  MarketplaceTransactionDto
} from "./api";
import { TERMINAL_MARKETPLACE_TX_STATUSES } from "./marketplaceOrderStatusUi";
import type { RootStackParamList } from "../types/navigation";

const SELLER_TX_ACTION_STATUSES = new Set([
  "PICKUP_PROPOSED",
  "WEIGHT_VALIDATED",
  "WEIGHT_DECLARED"
]);

const INACTIVE_OFFER_STATUSES = new Set([
  "rejected",
  "withdrawn",
  "completed",
  "cancelled"
]);

export type ProducerPendingMarketplaceItem =
  | {
      kind: "offer";
      id: string;
      title: string;
      subtitle: string;
      offer: MarketplaceOfferReceivedRow;
      priority: number;
      createdAt: string;
    }
  | {
      kind: "transaction";
      id: string;
      title: string;
      subtitle: string;
      transaction: MarketplaceTransactionDto;
      priority: number;
      createdAt: string;
    };

const CREDIT_BALANCE_OPEN_STATUSES = new Set([
  "balance_pending",
  "balance_declared",
  "arbitration"
]);

export function isProducerActionableOffer(
  offer: MarketplaceOfferReceivedRow
): boolean {
  if (offer.status === "pending") return true;
  if (
    offer.status === "credit_agreed" &&
    offer.advancePaidDeclaredAt &&
    !offer.advanceConfirmedAt
  ) {
    return true;
  }
  if (offer.status === "balance_declared") return true;
  if (offer.status === "arbitration") return true;
  if (
    offer.status === "balance_pending" &&
    offer.balanceDueAt != null &&
    new Date(offer.balanceDueAt).getTime() < Date.now()
  ) {
    return true;
  }
  return false;
}

export function isProducerTrackedOffer(
  offer: MarketplaceOfferReceivedRow,
  linkedTxStatus?: string | null
): boolean {
  if (INACTIVE_OFFER_STATUSES.has(offer.status)) return false;
  // Crédit : la TX est clôturée au retrait (acompte versé) mais le solde se
  // règle encore en direct — l'offre reste suivie jusqu'à confirmation/impayé.
  if (CREDIT_BALANCE_OPEN_STATUSES.has(offer.status)) return true;
  // Masquer si la TX liée est terminale (clôturée OU annulée), y compris
  // quand l'offre est restée « accepted » faute de finalizeSettlementSideEffects.
  const txStatus = linkedTxStatus ?? offer.transaction?.status ?? null;
  if (txStatus && TERMINAL_MARKETPLACE_TX_STATUSES.has(txStatus)) return false;
  return true;
}

export function isProducerActionableTransaction(
  tx: MarketplaceTransactionDto,
  sellerUserId: string
): boolean {
  return (
    tx.sellerUserId === sellerUserId &&
    SELLER_TX_ACTION_STATUSES.has(tx.status)
  );
}

function offerPriority(offer: MarketplaceOfferReceivedRow): number {
  if (offer.status === "pending") return 0;
  if (offer.status === "balance_declared" || offer.status === "arbitration") {
    return 1;
  }
  if (offer.status === "credit_agreed") return 2;
  return 3;
}

function transactionPriority(status: string): number {
  switch (status) {
    case "PICKUP_PROPOSED":
      return 0;
    case "WEIGHT_DECLARED":
      return 1;
    case "WEIGHT_VALIDATED":
      return 2;
    default:
      return 3;
  }
}

export function buildProducerPendingMarketplaceItems(
  offers: MarketplaceOfferReceivedRow[],
  transactions: MarketplaceTransactionDto[],
  sellerUserId: string
): ProducerPendingMarketplaceItem[] {
  const items: ProducerPendingMarketplaceItem[] = [];

  for (const offer of offers) {
    if (!isProducerActionableOffer(offer)) continue;
    items.push({
      kind: "offer",
      id: `offer:${offer.id}`,
      title: offer.listing.title,
      subtitle: offer.status,
      offer,
      priority: offerPriority(offer),
      createdAt: offer.createdAt
    });
  }

  for (const tx of transactions) {
    if (!isProducerActionableTransaction(tx, sellerUserId)) continue;
    items.push({
      kind: "transaction",
      id: `tx:${tx.id}`,
      title: tx.listingTitle?.trim() || "Transaction marketplace",
      subtitle: tx.status,
      transaction: tx,
      priority: transactionPriority(tx.status),
      createdAt: tx.offerExpiresAt
    });
  }

  return items.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function buildProducerTrackedOffers(
  offers: MarketplaceOfferReceivedRow[],
  transactions: MarketplaceTransactionDto[] = []
): MarketplaceOfferReceivedRow[] {
  const statusByOfferId = new Map(
    transactions.map((tx) => [tx.offerId, tx.status] as const)
  );
  return offers
    .filter((offer) =>
      isProducerTrackedOffer(offer, statusByOfferId.get(offer.id) ?? null)
    )
    .sort((a, b) => {
      const pa = isProducerActionableOffer(a) ? 0 : 1;
      const pb = isProducerActionableOffer(b) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

export function openProducerOffersHub(
  navigation: NativeStackNavigationProp<RootStackParamList>,
  opts?: {
    highlightOfferId?: string;
    offersListingId?: string;
  }
) {
  navigation.navigate("MarketplaceList", {
    tab: "offers",
    offersSubTab: "received",
    highlightOfferId: opts?.highlightOfferId,
    offersListingId: opts?.offersListingId
  });
}

/** Raccourci hub « Mes ventes » (segment À agir par défaut). */
export function openProducerSalesHub(
  navigation: NativeStackNavigationProp<RootStackParamList>,
  opts?: {
    ordersSegment?:
      | "action_required"
      | "active"
      | "closed"
      | "disputed";
    preferProposals?: boolean;
  }
) {
  if (opts?.preferProposals) {
    openProducerOffersHub(navigation);
    return;
  }
  navigation.navigate("MarketplaceList", {
    tab: "sales",
    ordersSegment: opts?.ordersSegment ?? "action_required"
  });
}

export function openProducerPendingItem(
  navigation: NativeStackNavigationProp<RootStackParamList>,
  item: ProducerPendingMarketplaceItem,
  transactions: MarketplaceTransactionDto[] = []
) {
  if (item.kind === "transaction") {
    navigation.navigate("MarketplaceTransaction", {
      transactionId: item.transaction.id
    });
    return;
  }

  const linkedTx = transactions.find((tx) => tx.offerId === item.offer.id);
  if (
    linkedTx &&
    (item.offer.status === "accepted" ||
      item.offer.status === "credit_agreed" ||
      item.offer.status === "advance_confirmed" ||
      item.offer.status === "balance_pending")
  ) {
    navigation.navigate("MarketplaceTransaction", {
      transactionId: linkedTx.id
    });
    return;
  }

  openProducerOffersHub(navigation, {
    highlightOfferId: item.offer.id,
    offersListingId: item.offer.listing.id
  });
}
