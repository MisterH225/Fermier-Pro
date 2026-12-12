import {
  GENIUSPAY_HTTP_TIMEOUT_MS,
  GENIUSPAY_PAYOUT_MAX_DURATION_MS,
  GENIUSPAY_PAYOUT_POLL_ATTEMPTS,
  GENIUSPAY_PAYOUT_POLL_DELAY_MS
} from "./geniuspay/geniuspay.constants";
import {
  SETTLEMENT_LOCK_TTL_MS,
  settlementLockKey
} from "./settlement-lock.util";
import { DISTRIBUTED_LOCK_DEFAULT_TTL_MS } from "../../common/distributed-lock.service";

describe("settlement-lock.util", () => {
  it("durée max payout = pire cas HTTP (wallets + POST + lookups) + pauses", () => {
    const lookups = GENIUSPAY_PAYOUT_POLL_ATTEMPTS + 1;
    const expected =
      (2 + lookups) * GENIUSPAY_HTTP_TIMEOUT_MS +
      (GENIUSPAY_PAYOUT_POLL_ATTEMPTS - 1) * GENIUSPAY_PAYOUT_POLL_DELAY_MS;
    expect(GENIUSPAY_PAYOUT_MAX_DURATION_MS).toBe(expected);
  });

  it("TTL du verrou de règlement > 2 payouts au pire cas (refund + release)", () => {
    expect(SETTLEMENT_LOCK_TTL_MS).toBeGreaterThan(
      2 * GENIUSPAY_PAYOUT_MAX_DURATION_MS
    );
  });

  it("TTL du verrou de règlement > TTL par défaut (120 s, trop court)", () => {
    expect(SETTLEMENT_LOCK_TTL_MS).toBeGreaterThan(
      DISTRIBUTED_LOCK_DEFAULT_TTL_MS
    );
  });

  it("clé de verrou identique pour settle et résolution de litige", () => {
    expect(settlementLockKey({ id: "tx-1", isCredit: false })).toBe(
      "settle:tx-1"
    );
    expect(settlementLockKey({ id: "tx-1", isCredit: true })).toBe(
      "settle-credit:tx-1"
    );
  });
});
