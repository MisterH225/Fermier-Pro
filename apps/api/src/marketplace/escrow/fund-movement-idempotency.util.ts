import { MarketplaceFundMovementKind } from "@prisma/client";

/**
 * Mouvements uniques par transaction / commande composition
 * (invariant AGENTS.md : au plus un RELEASE_TO_SELLER et un REFUND_BUYER dû).
 */
export const SINGLE_OCCURRENCE_FUND_MOVEMENT_KINDS: readonly MarketplaceFundMovementKind[] =
  [
    MarketplaceFundMovementKind.RELEASE_TO_SELLER,
    MarketplaceFundMovementKind.REFUND_BUYER,
    MarketplaceFundMovementKind.COMMISSION,
    MarketplaceFundMovementKind.ADDITIONAL_CHARGE
  ];

/**
 * Clé d'idempotence (colonne unique MarketplaceFundMovement.idempotencyKey).
 * - mouvements uniques : `tx:<id>:<KIND>` / `composition:<id>:<KIND>`
 * - HOLD : plusieurs par tx (avance + solde crédit, relance) → par providerRef ;
 *   null sans référence.
 */
export function fundMovementIdempotencyKey(
  scope: { transactionId: string } | { compositionOrderId: string },
  kind: MarketplaceFundMovementKind,
  providerRef: string | null
): string | null {
  const prefix =
    "transactionId" in scope
      ? `tx:${scope.transactionId}`
      : `composition:${scope.compositionOrderId}`;
  if (SINGLE_OCCURRENCE_FUND_MOVEMENT_KINDS.includes(kind)) {
    return `${prefix}:${kind}`;
  }
  const ref = providerRef?.trim();
  return ref ? `${prefix}:${kind}:${ref}` : null;
}
