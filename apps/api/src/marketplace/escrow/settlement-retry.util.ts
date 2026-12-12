/**
 * Reprise automatique des règlements bloqués à BUYER_RECEIVED (payout
 * GeniusPay non terminé pendant le polling, verrou Redis indisponible, crash).
 *
 * Backoff sans état : l'âge du blocage (now − updatedAt, inchangé tant que le
 * settle échoue) détermine l'intervalle entre deux tentatives. Au-delà de
 * STUCK_SETTLEMENT_MAX_AGE_MS : plus de reprise auto, alerte + retry admin.
 */
export const STUCK_SETTLEMENT_RETRY_CRON_PERIOD_MS = 15 * 60_000;

/** Laisse le settle initial (et son polling payout) se terminer. */
export const STUCK_SETTLEMENT_MIN_AGE_MS = 10 * 60_000;

export const STUCK_SETTLEMENT_MAX_AGE_MS = 7 * 24 * 60 * 60_000;

/** Plafond de tentatives par passage du cron (chaque settle peut durer ~minutes). */
export const STUCK_SETTLEMENT_MAX_PER_RUN = 5;

/** Nombre max de candidats lus par passage. */
export const STUCK_SETTLEMENT_SCAN_LIMIT = 100;

const HOUR_MS = 60 * 60_000;

/** Intervalle entre tentatives selon l'âge du blocage ; null = pas de reprise auto. */
export function stuckSettlementRetryIntervalMs(ageMs: number): number | null {
  if (!Number.isFinite(ageMs) || ageMs < STUCK_SETTLEMENT_MIN_AGE_MS) {
    return null;
  }
  if (ageMs > STUCK_SETTLEMENT_MAX_AGE_MS) {
    return null;
  }
  if (ageMs < 2 * HOUR_MS) {
    return STUCK_SETTLEMENT_RETRY_CRON_PERIOD_MS;
  }
  if (ageMs < 24 * HOUR_MS) {
    return HOUR_MS;
  }
  return 6 * HOUR_MS;
}

/**
 * true si le passage courant du cron tombe dans la fenêtre de tentative :
 * ~1 tentative par intervalle (15 min < 2 h, 1 h < 24 h, 6 h ensuite).
 */
export function isStuckSettlementRetryDue(
  ageMs: number,
  cronPeriodMs: number = STUCK_SETTLEMENT_RETRY_CRON_PERIOD_MS
): boolean {
  const interval = stuckSettlementRetryIntervalMs(ageMs);
  if (interval == null) {
    return false;
  }
  if (interval <= cronPeriodMs) {
    return true;
  }
  return (ageMs - STUCK_SETTLEMENT_MIN_AGE_MS) % interval < cronPeriodMs;
}

/** Hors délai de reprise auto : à escalader (une alerte par jour environ). */
export function isStuckSettlementAbandonAlertDue(
  ageMs: number,
  cronPeriodMs: number = STUCK_SETTLEMENT_RETRY_CRON_PERIOD_MS
): boolean {
  if (!Number.isFinite(ageMs) || ageMs <= STUCK_SETTLEMENT_MAX_AGE_MS) {
    return false;
  }
  return (ageMs - STUCK_SETTLEMENT_MAX_AGE_MS) % (24 * HOUR_MS) < cronPeriodMs;
}
