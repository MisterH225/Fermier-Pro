import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { CreditDefaultsService } from "./credit-defaults.service";
import { CreditOffersService } from "./credit-offers.service";

@Injectable()
export class CreditCronService {
  private readonly log = new Logger(CreditCronService.name);

  constructor(
    private readonly creditOffers: CreditOffersService,
    private readonly creditDefaults: CreditDefaultsService
  ) {}

  @Cron("0 8 * * *")
  async dailyCreditReminders(): Promise<void> {
    try {
      const { reminders, arbitrations } =
        await this.creditOffers.handleCreditReminders();
      if (reminders > 0 || arbitrations > 0) {
        this.log.log(
          `Credit cron: ${reminders} rappel(s), ${arbitrations} arbitrage(s)`
        );
      }
    } catch (e) {
      this.log.warn(`credit cron: ${(e as Error).message}`);
    }
    try {
      const sent = await this.creditDefaults.sendDefaultReminders();
      if (sent > 0) {
        this.log.log(`Credit cron: ${sent} relance(s) d'impayé`);
      }
    } catch (e) {
      this.log.warn(`credit default reminders: ${(e as Error).message}`);
    }
  }
}
