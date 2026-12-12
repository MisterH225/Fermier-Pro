import {
  STUCK_SETTLEMENT_MAX_AGE_MS,
  STUCK_SETTLEMENT_MIN_AGE_MS,
  STUCK_SETTLEMENT_RETRY_CRON_PERIOD_MS,
  isStuckSettlementAbandonAlertDue,
  isStuckSettlementRetryDue,
  stuckSettlementRetryIntervalMs
} from "./settlement-retry.util";

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Simule les passages du cron et compte les tentatives sur une plage d'âge. */
function attemptsBetween(fromMs: number, toMs: number): number {
  let n = 0;
  for (
    let age = fromMs;
    age < toMs;
    age += STUCK_SETTLEMENT_RETRY_CRON_PERIOD_MS
  ) {
    if (isStuckSettlementRetryDue(age)) n++;
  }
  return n;
}

describe("settlement-retry.util (backoff reprise settle)", () => {
  it("pas de reprise avant l'âge minimal (settle initial en cours)", () => {
    expect(stuckSettlementRetryIntervalMs(STUCK_SETTLEMENT_MIN_AGE_MS - 1)).toBeNull();
    expect(isStuckSettlementRetryDue(5 * MIN)).toBe(false);
  });

  it("toutes les 15 min pendant 2 h, puis horaire, puis toutes les 6 h", () => {
    expect(stuckSettlementRetryIntervalMs(30 * MIN)).toBe(15 * MIN);
    expect(stuckSettlementRetryIntervalMs(3 * HOUR)).toBe(HOUR);
    expect(stuckSettlementRetryIntervalMs(30 * HOUR)).toBe(6 * HOUR);
  });

  it("≈ 1 tentative par intervalle selon la phase", () => {
    expect(attemptsBetween(2 * HOUR, 24 * HOUR)).toBe(22);
    expect(attemptsBetween(24 * HOUR, 48 * HOUR)).toBe(4);
  });

  it("plus de reprise auto au-delà de 7 jours (cap)", () => {
    expect(stuckSettlementRetryIntervalMs(STUCK_SETTLEMENT_MAX_AGE_MS + 1)).toBeNull();
    expect(isStuckSettlementRetryDue(STUCK_SETTLEMENT_MAX_AGE_MS + MIN)).toBe(false);
  });

  it("alerte d'abandon ~1 fois par jour au-delà du cap", () => {
    let alerts = 0;
    for (
      let age = STUCK_SETTLEMENT_MAX_AGE_MS + 1;
      age < STUCK_SETTLEMENT_MAX_AGE_MS + 24 * HOUR;
      age += STUCK_SETTLEMENT_RETRY_CRON_PERIOD_MS
    ) {
      if (isStuckSettlementAbandonAlertDue(age)) alerts++;
    }
    expect(alerts).toBe(1);
    expect(isStuckSettlementAbandonAlertDue(HOUR)).toBe(false);
  });
});
