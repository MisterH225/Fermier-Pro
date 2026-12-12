import { GENIUSPAY_PAYOUT_MAX_DURATION_MS } from "./geniuspay/geniuspay.constants";

/**
 * Nombre maximal de payouts GeniusPay synchrones exécutés sous un même verrou
 * de règlement : remboursement acheteur + versement vendeur (settle standard,
 * settle crédit, arbitrage partagé).
 */
export const SETTLEMENT_MAX_PAYOUTS_PER_LOCK = 2;

/** Marge pour les écritures Prisma / side-effects sous verrou. */
export const SETTLEMENT_LOCK_MARGIN_MS = 120_000;

/**
 * TTL du verrou de règlement : doit dépasser la durée maximale du polling
 * payout, sinon un second settle peut démarrer pendant que le premier attend
 * GeniusPay (risque de double versement).
 */
export const SETTLEMENT_LOCK_TTL_MS =
  SETTLEMENT_MAX_PAYOUTS_PER_LOCK * GENIUSPAY_PAYOUT_MAX_DURATION_MS +
  SETTLEMENT_LOCK_MARGIN_MS;

/**
 * Clé unique de verrou par transaction — partagée par le settle, le settle
 * crédit et la résolution de litige livraison (remboursement / partage).
 */
export function settlementLockKey(tx: {
  id: string;
  isCredit: boolean;
}): string {
  return tx.isCredit ? `settle-credit:${tx.id}` : `settle:${tx.id}`;
}
