/** Timeout réseau de chaque appel HTTP GeniusPay (AbortSignal.timeout). */
export const GENIUSPAY_HTTP_TIMEOUT_MS = 30_000;

/** Polling d'un payout sortant (versement vendeur / remboursement acheteur). */
export const GENIUSPAY_PAYOUT_POLL_ATTEMPTS = 6;
export const GENIUSPAY_PAYOUT_POLL_DELAY_MS = 2_000;

/**
 * Durée maximale (pire cas) d'un payout sortant GeniusPay synchrone :
 * - GET /wallets (résolution wallet payout, si non caché / non configuré)
 * - POST /payouts
 * - (attempts + 1) GET /payouts/{ref} (boucle + lookup final)
 * chacun borné par GENIUSPAY_HTTP_TIMEOUT_MS, + (attempts − 1) pauses.
 */
export const GENIUSPAY_PAYOUT_MAX_DURATION_MS =
  (2 + GENIUSPAY_PAYOUT_POLL_ATTEMPTS + 1) * GENIUSPAY_HTTP_TIMEOUT_MS +
  (GENIUSPAY_PAYOUT_POLL_ATTEMPTS - 1) * GENIUSPAY_PAYOUT_POLL_DELAY_MS;
