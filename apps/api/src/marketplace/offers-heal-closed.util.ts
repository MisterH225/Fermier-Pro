import {
  MarketplaceTransactionStatus,
  OfferStatus
} from "@prisma/client";

const TERMINAL_OFFER_STATUSES = new Set<OfferStatus>([
  OfferStatus.completed,
  OfferStatus.cancelled,
  OfferStatus.rejected,
  OfferStatus.withdrawn
]);

/**
 * Crédit : la TX se clôt au retrait (acompte versé) alors que le solde se
 * règle en direct. Ces offres restent ouvertes jusqu'à confirmation du
 * vendeur ou impayé déclaré — ce ne sont pas des offres bloquées.
 */
const CREDIT_BALANCE_OPEN_STATUSES = new Set<OfferStatus>([
  OfferStatus.balance_pending,
  OfferStatus.balance_declared,
  OfferStatus.arbitration
]);

/**
 * Offres encore « actives » alors que la transaction liée est déjà
 * TRANSACTION_CLOSED (ex. finalizeSettlementSideEffects interrompu).
 */
export function staleOfferIdsAfterClosedTransaction(
  rows: Array<{
    id: string;
    status: OfferStatus;
    transaction: { id: string; status: MarketplaceTransactionStatus } | null;
  }>
): string[] {
  return rows
    .filter(
      (row) =>
        row.transaction?.status ===
          MarketplaceTransactionStatus.TRANSACTION_CLOSED &&
        !TERMINAL_OFFER_STATUSES.has(row.status) &&
        !CREDIT_BALANCE_OPEN_STATUSES.has(row.status)
    )
    .map((row) => row.id);
}
