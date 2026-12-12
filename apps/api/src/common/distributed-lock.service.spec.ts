import { ConfigService } from "@nestjs/config";
import { Test, TestingModule } from "@nestjs/testing";
import * as Sentry from "@sentry/nestjs";
import Redis from "ioredis";
import {
  DISTRIBUTED_LOCK_DEFAULT_TTL_MS,
  DistributedLockService
} from "./distributed-lock.service";

type RedisStore = Map<string, { value: string; expiresAt: number }>;

/** Mock ioredis minimal (SET NX PX + EVAL compare-and-delete). */
function createRedisMock(store: RedisStore) {
  return {
    connect: jest.fn().mockResolvedValue(undefined),
    quit: jest.fn().mockResolvedValue("OK"),
    disconnect: jest.fn(),
    set: jest.fn(
      async (
        key: string,
        value: string,
        pxToken?: string,
        ttlMs?: number,
        nxToken?: string
      ) => {
        if (pxToken !== "PX" || nxToken !== "NX" || ttlMs == null) {
          throw new Error("SET attendu avec PX ttl NX");
        }
        const now = Date.now();
        const existing = store.get(key);
        if (existing && existing.expiresAt > now) {
          return null;
        }
        store.set(key, { value, expiresAt: now + ttlMs });
        return "OK";
      }
    ),
    eval: jest.fn(async (_script: string, _n: number, key: string, token: string) => {
      const now = Date.now();
      const existing = store.get(key);
      if (!existing || existing.expiresAt <= now) {
        store.delete(key);
        return 0;
      }
      if (existing.value !== token) {
        return 0;
      }
      store.delete(key);
      return 1;
    })
  };
}

jest.mock("ioredis", () => {
  return jest.fn();
});

jest.mock("@sentry/nestjs", () => ({
  captureMessage: jest.fn()
}));


describe("DistributedLockService", () => {
  const envKeys = [
    "APP_ENV",
    "NODE_ENV",
    "REDIS_URL",
    "ALLOW_NO_REDIS_LOCKS",
    "SENTRY_DSN"
  ] as const;
  const originals: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of envKeys) {
      originals[key] = process.env[key];
      delete process.env[key];
    }
    process.env.NODE_ENV = "test";
    jest.clearAllMocks();
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (originals[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originals[key];
      }
    }
  });

  async function createService(
    configValues: Record<string, string | undefined>
  ): Promise<DistributedLockService> {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DistributedLockService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => configValues[key]
          }
        }
      ]
    }).compile();
    const service = module.get(DistributedLockService);
    service.onModuleInit();
    return service;
  }

  describe("fallback sans REDIS_URL", () => {
    it("autorise le mode mémoire en non-production", async () => {
      process.env.APP_ENV = "development";
      const service = await createService({});
      await expect(service.tryAcquire("cron:test")).resolves.toBe(true);
      await service.release("cron:test");
    });

    it("throw en production sans ALLOW_NO_REDIS_LOCKS", async () => {
      process.env.APP_ENV = "production";
      await expect(createService({})).rejects.toThrow(/REDIS_URL manquant/);
    });

    it("autorise le mode mémoire en production si ALLOW_NO_REDIS_LOCKS=true", async () => {
      process.env.APP_ENV = "production";
      const service = await createService({
        ALLOW_NO_REDIS_LOCKS: "true"
      });
      await expect(service.tryAcquire("cron:mono")).resolves.toBe(true);
      await service.release("cron:mono");
    });
  });

  describe("mode mémoire (mono-instance)", () => {
    let service: DistributedLockService;

    beforeEach(async () => {
      process.env.APP_ENV = "development";
      service = await createService({});
    });

    it("refuse une acquisition concurrente (2e appel)", async () => {
      expect(await service.tryAcquire("cron:escrow")).toBe(true);
      expect(await service.tryAcquire("cron:escrow")).toBe(false);
    });

    it("expire après le TTL", async () => {
      jest.useFakeTimers();
      try {
        expect(await service.tryAcquire("cron:ttl", 1_000)).toBe(true);
        expect(await service.tryAcquire("cron:ttl", 1_000)).toBe(false);
        jest.advanceTimersByTime(1_001);
        expect(await service.tryAcquire("cron:ttl", 1_000)).toBe(true);
        await service.release("cron:ttl");
      } finally {
        jest.useRealTimers();
      }
    });

    it("withLock exécute fn puis libère", async () => {
      let ran = false;
      const ok = await service.withLock("cron:with", async () => {
        ran = true;
        expect(await service.tryAcquire("cron:with")).toBe(false);
      });
      expect(ok).toBe(true);
      expect(ran).toBe(true);
      expect(await service.tryAcquire("cron:with")).toBe(true);
      await service.release("cron:with");
    });

    it("withLock retourne false si verrou déjà pris", async () => {
      expect(await service.tryAcquire("cron:busy")).toBe(true);
      const ok = await service.withLock("cron:busy", async () => {
        throw new Error("ne doit pas s'exécuter");
      });
      expect(ok).toBe(false);
      await service.release("cron:busy");
    });

    it("withLock libère même si fn throw", async () => {
      await expect(
        service.withLock("cron:err", async () => {
          throw new Error("boom");
        })
      ).rejects.toThrow("boom");
      expect(await service.tryAcquire("cron:err")).toBe(true);
      await service.release("cron:err");
    });

    it("withLockResult retourne busy si verrou déjà pris", async () => {
      expect(await service.tryAcquire("cron:busy2")).toBe(true);
      const fn = jest.fn();
      await expect(
        service.withLockResult("cron:busy2", fn)
      ).resolves.toBe("busy");
      expect(fn).not.toHaveBeenCalled();
      await service.release("cron:busy2");
    });

    it("jeton par acquisition : un détenteur expiré ne libère pas la nouvelle acquisition", async () => {
      jest.useFakeTimers();
      try {
        const first = await service.acquire("settle:tx-1", 1_000);
        expect(first.status).toBe("acquired");
        jest.advanceTimersByTime(1_001);
        const second = await service.acquire("settle:tx-1", 1_000);
        expect(second.status).toBe("acquired");
        // Le premier détenteur (TTL expiré) termine et libère avec SON jeton.
        await service.releaseToken(
          "settle:tx-1",
          (first as { token: string }).token
        );
        expect((await service.acquire("settle:tx-1", 1_000)).status).toBe(
          "busy"
        );
        await service.releaseToken(
          "settle:tx-1",
          (second as { token: string }).token
        );
        expect((await service.acquire("settle:tx-1", 1_000)).status).toBe(
          "acquired"
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it("utilise le TTL par défaut (120s) si non précisé", async () => {
      jest.useFakeTimers();
      try {
        expect(await service.tryAcquire("cron:default-ttl")).toBe(true);
        jest.advanceTimersByTime(DISTRIBUTED_LOCK_DEFAULT_TTL_MS - 1);
        expect(await service.tryAcquire("cron:default-ttl")).toBe(false);
        jest.advanceTimersByTime(2);
        expect(await service.tryAcquire("cron:default-ttl")).toBe(true);
        await service.release("cron:default-ttl");
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe("mode Redis", () => {
    let store: RedisStore;
    let a: DistributedLockService;
    let b: DistributedLockService;

    beforeEach(async () => {
      process.env.APP_ENV = "development";
      store = new Map();
      (Redis as unknown as jest.Mock).mockImplementation(() =>
        createRedisMock(store)
      );
      a = await createService({ REDIS_URL: "redis://localhost:6379" });
      b = await createService({ REDIS_URL: "redis://localhost:6379" });
    });

    it("refuse une acquisition concurrente (2e appel)", async () => {
      expect(await a.tryAcquire("cron:escrow")).toBe(true);
      expect(await b.tryAcquire("cron:escrow")).toBe(false);
    });

    it("release ne supprime pas le verrou d'une autre instance", async () => {
      expect(await a.tryAcquire("cron:escrow")).toBe(true);
      await b.release("cron:escrow");
      expect(await b.tryAcquire("cron:escrow")).toBe(false);
      await a.release("cron:escrow");
      expect(await b.tryAcquire("cron:escrow")).toBe(true);
      await b.release("cron:escrow");
    });

    it("expire après le TTL", async () => {
      jest.useFakeTimers();
      try {
        expect(await a.tryAcquire("cron:ttl", 500)).toBe(true);
        expect(await b.tryAcquire("cron:ttl", 500)).toBe(false);
        jest.advanceTimersByTime(501);
        expect(await b.tryAcquire("cron:ttl", 500)).toBe(true);
        await b.release("cron:ttl");
      } finally {
        jest.useRealTimers();
      }
    });

    it("jetons distincts par acquisition (pas un jeton par process)", async () => {
      const mock = (Redis as unknown as jest.Mock).mock.results[0]
        .value as ReturnType<typeof createRedisMock>;
      const r1 = await a.acquire("k:1");
      const r2 = await a.acquire("k:2");
      expect(r1.status).toBe("acquired");
      expect(r2.status).toBe("acquired");
      const t1 = mock.set.mock.calls[0][1];
      const t2 = mock.set.mock.calls[1][1];
      expect(t1).not.toBe(t2);
    });

    it("release après expiration ne supprime pas la ré-acquisition du même process", async () => {
      jest.useFakeTimers();
      try {
        let ran = 0;
        const first = await a.acquire("settle:tx", 500);
        expect(first.status).toBe("acquired");
        jest.advanceTimersByTime(501);
        const outcome = await a.withLockResult(
          "settle:tx",
          async () => {
            ran++;
            // Le détenteur expiré libère pendant que la 2e acquisition tourne.
            await a.releaseToken(
              "settle:tx",
              (first as { token: string }).token
            );
            expect(await b.tryAcquire("settle:tx", 500)).toBe(false);
          },
          500
        );
        expect(outcome).toBe("done");
        expect(ran).toBe(1);
        expect(await b.tryAcquire("settle:tx", 500)).toBe(true);
        await b.release("settle:tx");
      } finally {
        jest.useRealTimers();
      }
    });

    it("Redis indisponible : unavailable + log error + Sentry, fn non exécutée", async () => {
      process.env.SENTRY_DSN = "https://example.invalid/1";
      const mock = (Redis as unknown as jest.Mock).mock.results[0]
        .value as ReturnType<typeof createRedisMock>;
      mock.set.mockRejectedValueOnce(new Error("ECONNREFUSED"));
      const errSpy = jest
        .spyOn(
          (a as unknown as { log: { error: (m: string) => void } }).log,
          "error"
        )
        .mockImplementation(() => undefined);
      const fn = jest.fn();
      await expect(a.withLockResult("settle:tx-down", fn)).resolves.toBe(
        "unavailable"
      );
      expect(fn).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledWith(
        expect.stringContaining("Redis indisponible")
      );
      expect(Sentry.captureMessage as unknown as jest.Mock).toHaveBeenCalledWith(
        expect.stringContaining("settle:tx-down"),
        expect.objectContaining({ level: "error" })
      );

      mock.set.mockRejectedValueOnce(new Error("ECONNREFUSED"));
      await expect(a.withLock("settle:tx-down", fn)).resolves.toBe(false);
      expect(fn).not.toHaveBeenCalled();
    });

    it("SET NX PX avec le TTL demandé", async () => {
      const mock = (Redis as unknown as jest.Mock).mock.results[0]
        .value as ReturnType<typeof createRedisMock>;
      await a.tryAcquire("cron:px", 42_000);
      expect(mock.set).toHaveBeenCalledWith(
        "lock:cron:px",
        expect.any(String),
        "PX",
        42_000,
        "NX"
      );
    });
  });
});
