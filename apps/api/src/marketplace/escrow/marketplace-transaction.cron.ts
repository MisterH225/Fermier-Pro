import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { DistributedLockService } from "../../common/distributed-lock.service";
import { MarketplaceTransactionService } from "./marketplace-transaction.service";
import { SETTLEMENT_LOCK_TTL_MS } from "./settlement-lock.util";
import { STUCK_SETTLEMENT_MAX_PER_RUN } from "./settlement-retry.util";

/** Le passage peut enchaîner jusqu'à MAX_PER_RUN settles (chacun ≤ TTL settle). */
const STUCK_SETTLEMENT_CRON_LOCK_TTL_MS =
  STUCK_SETTLEMENT_MAX_PER_RUN * SETTLEMENT_LOCK_TTL_MS;

@Injectable()
export class MarketplaceTransactionCronService {
  private readonly log = new Logger(MarketplaceTransactionCronService.name);

  constructor(
    private readonly transactions: MarketplaceTransactionService,
    private readonly locks: DistributedLockService
  ) {}

  /** Paiements expirés (48 h) + auto-validation poids (24 h). */
  @Cron("0 * * * *")
  async hourlyEscrowMaintenance(): Promise<void> {
    await this.locks.withLock("cron:marketplace-transaction-hourly", async () => {
      try {
        const expired = await this.transactions.handleExpiredPayments();
        const validated = await this.transactions.handleAutoValidateWeights();
        const reminders = await this.transactions.handleDeliveryReminders();
        const autoDisputes = await this.transactions.handleAutoDeliveryDisputes();
        if (
          expired > 0 ||
          validated > 0 ||
          reminders.vendor > 0 ||
          reminders.buyer > 0 ||
          autoDisputes > 0
        ) {
          this.log.log(
            `Escrow cron: ${expired} expiré(s), ${validated} poids auto-validé(s), rappels V${reminders.vendor}/A${reminders.buyer}, ${autoDisputes} litige(s) auto`
          );
        }
      } catch (e) {
        this.log.warn(`escrow cron: ${(e as Error).message}`);
      }
    });
  }

  /**
   * Reprise automatique des règlements bloqués à BUYER_RECEIVED (payout
   * GeniusPay non terminé, Redis indisponible…) — même chemin que le retry admin.
   */
  @Cron("*/15 * * * *")
  async retryStuckSettlements(): Promise<void> {
    await this.locks.withLock(
      "cron:marketplace-settlement-retry",
      async () => {
        try {
          const res = await this.transactions.retryStuckSettlements();
          if (res.attempted > 0 || res.abandoned > 0) {
            this.log.log(
              `Settlement retry: ${res.attempted} tentative(s), ${res.closed} clôturée(s), ${res.abandoned} hors délai`
            );
          }
        } catch (e) {
          this.log.error(`settlement retry cron: ${(e as Error).message}`);
        }
      },
      STUCK_SETTLEMENT_CRON_LOCK_TTL_MS
    );
  }
}
