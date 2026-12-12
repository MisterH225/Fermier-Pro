import { createHmac } from "crypto";
import {
  GeniusPayWebhookController,
  geniusPayWebhookDedupKey
} from "./geniuspay-webhook.controller";

describe("GeniusPayWebhookController — payouts marketplace + anti-rejeu", () => {
  const secret = "whsec_unit_test_secret";
  const onMarketplacePayoutCompleted = jest.fn();
  const completeWithdrawalFromPayoutWebhook = jest.fn();
  let originalSecret: string | undefined;
  const claims = new Map<string, string>();
  let lockUnavailable = false;
  const locks = {
    acquire: jest.fn(async (key: string) => {
      if (lockUnavailable) return { status: "unavailable", error: "down" };
      if (claims.has(key)) return { status: "busy" };
      const token = `t-${claims.size + 1}`;
      claims.set(key, token);
      return { status: "acquired", token };
    }),
    releaseToken: jest.fn(async (key: string, token: string) => {
      if (claims.get(key) === token) claims.delete(key);
    })
  };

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
    claims.clear();
    lockUnavailable = false;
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
      {} as never,
      locks as never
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

  describe("déduplication des livraisons (anti-rejeu)", () => {
    it("rejeu de la même livraison signée : traitée une seule fois", async () => {
      const controller = buildController();
      jest
        .spyOn(
          (controller as unknown as { log: { warn: (m: string) => void } }).log,
          "warn"
        )
        .mockImplementation(() => undefined);
      const { req, ts, signature, event } = signedRequest(
        payoutPayload("payout.completed", "wallet_withdraw")
      );
      await controller.handle(req, signature, ts, event);
      const replay = await controller.handle(req, signature, ts, event);
      expect(replay).toEqual({ ok: true, duplicate: true });
      expect(completeWithdrawalFromPayoutWebhook).toHaveBeenCalledTimes(1);
    });

    it("livraisons concurrentes identiques : un seul traitement", async () => {
      const controller = buildController();
      jest
        .spyOn(
          (controller as unknown as { log: { warn: (m: string) => void } }).log,
          "warn"
        )
        .mockImplementation(() => undefined);
      const { req, ts, signature, event } = signedRequest(
        payoutPayload("payout.completed", "wallet_withdraw")
      );
      await Promise.all([
        controller.handle(req, signature, ts, event),
        controller.handle(req, signature, ts, event)
      ]);
      expect(completeWithdrawalFromPayoutWebhook).toHaveBeenCalledTimes(1);
    });

    it("échec du traitement : réservation libérée, le retry GeniusPay est retraité", async () => {
      completeWithdrawalFromPayoutWebhook
        .mockRejectedValueOnce(new Error("DB down"))
        .mockResolvedValueOnce(true);
      const controller = buildController();
      const { req, ts, signature, event } = signedRequest(
        payoutPayload("payout.completed", "wallet_withdraw")
      );
      await expect(
        controller.handle(req, signature, ts, event)
      ).rejects.toThrow("DB down");
      const retry = await controller.handle(req, signature, ts, event);
      expect(retry).toEqual({ ok: true, completed: true });
      expect(completeWithdrawalFromPayoutWebhook).toHaveBeenCalledTimes(2);
    });

    it("Redis indisponible : traitement quand même (handlers idempotents)", async () => {
      lockUnavailable = true;
      const { req, ts, signature, event } = signedRequest(
        payoutPayload("payout.completed", "wallet_withdraw")
      );
      const res = await buildController().handle(req, signature, ts, event);
      expect(res).toEqual({ ok: true, completed: true });
    });

    it("clé : id d'événement si présent, sinon hash du corps signé", () => {
      expect(
        geniusPayWebhookDedupKey({
          event: "payment.success",
          eventId: "evt-9",
          timestamp: "1",
          rawBody: Buffer.from("{}")
        })
      ).toBe("webhook:geniuspay:payment.success:evt-9");
      const a = geniusPayWebhookDedupKey({
        event: "payment.success",
        timestamp: "1",
        rawBody: Buffer.from('{"a":1}')
      });
      const b = geniusPayWebhookDedupKey({
        event: "payment.success",
        timestamp: "2",
        rawBody: Buffer.from('{"a":1}')
      });
      expect(a).toMatch(/^webhook:geniuspay:sha256:/);
      expect(a).not.toBe(b);
    });
  });
});
