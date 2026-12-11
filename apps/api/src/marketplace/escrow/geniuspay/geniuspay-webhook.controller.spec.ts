import { createHmac } from "crypto";
import { GeniusPayWebhookController } from "./geniuspay-webhook.controller";

describe("GeniusPayWebhookController — payouts marketplace", () => {
  const secret = "whsec_unit_test_secret";
  const onMarketplacePayoutCompleted = jest.fn();
  const completeWithdrawalFromPayoutWebhook = jest.fn();
  let originalSecret: string | undefined;

  beforeAll(() => {
    originalSecret = process.env.GENIUSPAY_WEBHOOK_SECRET;
    process.env.GENIUSPAY_WEBHOOK_SECRET = secret;
  });
  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env.GENIUSPAY_WEBHOOK_SECRET;
    } else {
      process.env.GENIUSPAY_WEBHOOK_SECRET = originalSecret;
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    onMarketplacePayoutCompleted.mockResolvedValue(true);
    completeWithdrawalFromPayoutWebhook.mockResolvedValue(true);
  });

  function buildController() {
    return new GeniusPayWebhookController(
      { onMarketplacePayoutCompleted } as never,
      {} as never,
      { completeWithdrawalFromPayoutWebhook } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never
    );
  }

  function signedRequest(payload: Record<string, unknown>) {
    const raw = JSON.stringify(payload);
    const ts = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", secret)
      .update(`${ts}.${raw}`)
      .digest("hex");
    return {
      req: { rawBody: Buffer.from(raw, "utf8") } as never,
      ts,
      signature,
      event: String(payload.event)
    };
  }

  function payoutPayload(event: string, kind: string, txId?: string) {
    return {
      id: `evt-${event}-${kind}`,
      event,
      timestamp: Math.floor(Date.now() / 1000),
      data: {
        payout: {
          id: "po-1",
          reference: "PO-REF-1",
          amount: 95_000,
          status: event.endsWith("completed") ? "completed" : "failed",
          metadata: {
            kind,
            user_id: "seller-1",
            ...(txId ? { transaction_id: txId } : {}),
            amount: "95000"
          }
        }
      }
    };
  }

  it("payout.completed versement vendeur : rejoue le settle de la tx (ACK immédiat)", async () => {
    const { req, ts, signature, event } = signedRequest(
      payoutPayload("payout.completed", "marketplace_seller_payout", "tx-1")
    );
    const res = await buildController().handle(req, signature, ts, event);
    expect(res).toEqual({ ok: true, scheduled: true });
    expect(onMarketplacePayoutCompleted).toHaveBeenCalledWith("tx-1");
    expect(completeWithdrawalFromPayoutWebhook).not.toHaveBeenCalled();
  });

  it("payout.failed marketplace : aucune écriture, pas de rejeu", async () => {
    const { req, ts, signature, event } = signedRequest(
      payoutPayload("payout.failed", "marketplace_refund", "tx-2")
    );
    const controller = buildController();
    jest
      .spyOn(
        (controller as unknown as { log: { error: (m: string) => void } }).log,
        "error"
      )
      .mockImplementation(() => undefined);
    const res = await controller.handle(req, signature, ts, event);
    expect(res).toEqual({ ok: true, failed: true });
    expect(onMarketplacePayoutCompleted).not.toHaveBeenCalled();
  });

  it("payout marketplace sans transaction_id : ignoré", async () => {
    const { req, ts, signature, event } = signedRequest(
      payoutPayload("payout.completed", "marketplace_seller_payout")
    );
    const res = await buildController().handle(req, signature, ts, event);
    expect(res).toMatchObject({ ok: true, ignored: true });
    expect(onMarketplacePayoutCompleted).not.toHaveBeenCalled();
  });

  it("retrait wallet : chemin existant inchangé", async () => {
    const { req, ts, signature, event } = signedRequest(
      payoutPayload("payout.completed", "wallet_withdraw")
    );
    const res = await buildController().handle(req, signature, ts, event);
    expect(res).toEqual({ ok: true, completed: true });
    expect(completeWithdrawalFromPayoutWebhook).toHaveBeenCalledWith(
      "PO-REF-1",
      "seller-1"
    );
  });
});
