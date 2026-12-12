import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as Sentry from "@sentry/nestjs";
import { randomUUID } from "crypto";
import Redis from "ioredis";
import { isDeploymentProduction } from "../marketplace/escrow/runtime-env.util";

/** TTL par défaut des verrous Redis (ms). */
export const DISTRIBUTED_LOCK_DEFAULT_TTL_MS = 120_000;

const LOCK_KEY_PREFIX = "lock:";

/**
 * Script Lua compare-and-delete : ne supprime la clé que si la valeur
 * correspond au jeton de CETTE acquisition (jeton aléatoire par acquire).
 * Évite qu'un détenteur dont le TTL a expiré libère le verrou repris
 * entre-temps par un autre appel (même process ou autre instance).
 */
const RELEASE_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

type MemoryLock = { value: string; expiresAt: number };

/**
 * Résultat d'une tentative d'acquisition :
 * - acquired : verrou pris, `token` à passer à releaseToken
 * - busy : verrou détenu par quelqu'un d'autre (cas normal, skip)
 * - unavailable : Redis injoignable — l'appelant ne doit PAS supposer qu'un
 *   autre process fait le travail (alerte + reprise ultérieure).
 */
export type LockAcquireResult =
  | { status: "acquired"; token: string }
  | { status: "busy" }
  | { status: "unavailable"; error: string };

/** Issue de withLockResult. */
export type LockRunOutcome = "done" | "busy" | "unavailable";

/**
 * Verrou distribué Redis (SET NX PX + release Lua).
 *
 * Remplace les advisory locks Postgres, incompatibles avec le pooler
 * transactionnel Supabase (port 6543) : chaque requête Prisma peut changer
 * de connexion serveur, donc lock/unlock n'étaient pas fiables.
 *
 * Fallback sans REDIS_URL :
 * - production : erreur fatale au boot, sauf ALLOW_NO_REDIS_LOCKS=true
 *   (déploiement mono-instance explicite) → Map en mémoire + warn
 * - dev/local/test : Map en mémoire + warn
 */
@Injectable()
export class DistributedLockService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(DistributedLockService.name);
  /**
   * Jetons des acquisitions faites via l'API legacy tryAcquire/release(key).
   * withLock / acquire utilisent un jeton explicite par acquisition.
   */
  private readonly legacyTokens = new Map<string, string>();
  private redis: Redis | null = null;
  private readonly memoryLocks = new Map<string, MemoryLock>();
  private usingMemoryFallback = false;

  constructor(private readonly config: ConfigService) {
    const url = this.config.get<string>("REDIS_URL")?.trim();
    if (url) {
      // Même options que pig-price-index-cache / usage Redis API
      this.redis = new Redis(url, {
        maxRetriesPerRequest: 1,
        lazyConnect: true
      });
    } else {
      this.usingMemoryFallback = true;
    }
  }

  onModuleInit(): void {
    if (!this.usingMemoryFallback) {
      void this.redis!.connect().catch((e) => {
        this.log.error(
          `Connexion Redis (verrous distribués) échouée: ${(e as Error).message}`
        );
      });
      return;
    }

    const allowNoRedis =
      (this.config.get<string>("ALLOW_NO_REDIS_LOCKS") ?? "").trim() === "true";

    if (isDeploymentProduction()) {
      if (!allowNoRedis) {
        this.log.error(
          "REDIS_URL est obligatoire en production pour DistributedLockService " +
            "(crons financiers multi-instances). Définir REDIS_URL, ou " +
            "ALLOW_NO_REDIS_LOCKS=true uniquement pour un déploiement mono-instance."
        );
        throw new Error(
          "REDIS_URL manquant : verrous distribués indisponibles en production. " +
            "Définir REDIS_URL ou ALLOW_NO_REDIS_LOCKS=true (mono-instance)."
        );
      }
      this.log.warn(
        "ALLOW_NO_REDIS_LOCKS=true — verrous in-memory (mono-instance uniquement). " +
          "Ne pas utiliser avec plusieurs replicas."
      );
      return;
    }

    this.log.warn(
      "REDIS_URL absent — verrous in-memory (dev/local). " +
        "Non sûr pour plusieurs instances."
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
      this.redis = null;
    }
  }

  /**
   * Tente d'acquérir un verrou nommé avec un jeton aléatoire propre à cette
   * acquisition. Distingue « occupé » de « Redis indisponible ».
   * @param ttlMs durée de vie du verrou (défaut 120_000 ms)
   */
  async acquire(
    lockKey: string,
    ttlMs: number = DISTRIBUTED_LOCK_DEFAULT_TTL_MS
  ): Promise<LockAcquireResult> {
    const redisKey = LOCK_KEY_PREFIX + lockKey;
    const ttl = ttlMs > 0 ? ttlMs : DISTRIBUTED_LOCK_DEFAULT_TTL_MS;
    const token = randomUUID();

    if (this.redis && !this.usingMemoryFallback) {
      try {
        const result = await this.redis.set(redisKey, token, "PX", ttl, "NX");
        if (result === "OK") {
          return { status: "acquired", token };
        }
        this.log.debug(`Verrou occupé — skip: ${lockKey}`);
        return { status: "busy" };
      } catch (e) {
        const error = (e as Error).message;
        this.reportUnavailable(lockKey, error);
        return { status: "unavailable", error };
      }
    }

    return this.tryAcquireMemory(redisKey, ttl, token)
      ? { status: "acquired", token }
      : { status: "busy" };
  }

  /** Libère le verrou seulement s'il porte encore `token` (compare-and-delete). */
  async releaseToken(lockKey: string, token: string): Promise<void> {
    const redisKey = LOCK_KEY_PREFIX + lockKey;

    if (this.redis && !this.usingMemoryFallback) {
      try {
        await this.redis.eval(RELEASE_LUA, 1, redisKey, token);
      } catch (e) {
        // Le verrou expirera via son TTL ; on alerte quand même.
        this.log.error(
          `Échec release Redis (${lockKey}): ${(e as Error).message}`
        );
      }
      return;
    }

    this.releaseMemory(redisKey, token);
  }

  /**
   * API legacy : retourne true si acquis. Préférer acquire / withLock,
   * qui distinguent verrou occupé et Redis indisponible.
   */
  async tryAcquire(
    lockKey: string,
    ttlMs: number = DISTRIBUTED_LOCK_DEFAULT_TTL_MS
  ): Promise<boolean> {
    const res = await this.acquire(lockKey, ttlMs);
    if (res.status !== "acquired") {
      return false;
    }
    this.legacyTokens.set(lockKey, res.token);
    return true;
  }

  /** API legacy : libère une acquisition faite via tryAcquire. */
  async release(lockKey: string): Promise<void> {
    const token = this.legacyTokens.get(lockKey);
    if (!token) {
      return;
    }
    this.legacyTokens.delete(lockKey);
    await this.releaseToken(lockKey, token);
  }

  /**
   * Exécute fn uniquement si le verrou est acquis ; libère en finally
   * (avec le jeton de CETTE acquisition).
   * - "done" : fn exécutée
   * - "busy" : verrou détenu ailleurs (fn non exécutée)
   * - "unavailable" : Redis indisponible (fn non exécutée, erreur déjà loggée
   *   + Sentry) — l'appelant doit prévoir une reprise.
   */
  async withLockResult(
    lockKey: string,
    fn: () => Promise<void>,
    ttlMs: number = DISTRIBUTED_LOCK_DEFAULT_TTL_MS
  ): Promise<LockRunOutcome> {
    const res = await this.acquire(lockKey, ttlMs);
    if (res.status !== "acquired") {
      return res.status;
    }
    try {
      await fn();
      return "done";
    } finally {
      await this.releaseToken(lockKey, res.token);
    }
  }

  /**
   * Exécute fn uniquement si le verrou est acquis ; libère en finally.
   * Retourne false si occupé OU si Redis est indisponible (ce dernier cas est
   * loggé en erreur + Sentry). Utiliser withLockResult pour distinguer.
   */
  async withLock(
    lockKey: string,
    fn: () => Promise<void>,
    ttlMs: number = DISTRIBUTED_LOCK_DEFAULT_TTL_MS
  ): Promise<boolean> {
    return (await this.withLockResult(lockKey, fn, ttlMs)) === "done";
  }

  private reportUnavailable(lockKey: string, error: string): void {
    this.log.error(
      `Redis indisponible — verrou NON acquis (${lockKey}), traitement non exécuté: ${error}`
    );
    if (!process.env.SENTRY_DSN?.trim()) {
      return;
    }
    Sentry.captureMessage(
      `distributed_lock_unavailable: verrou ${lockKey} non acquis (Redis indisponible)`,
      {
        level: "error",
        tags: { lock: "redis_unavailable", lockKey }
      }
    );
  }

  private tryAcquireMemory(
    redisKey: string,
    ttlMs: number,
    token: string
  ): boolean {
    this.purgeExpiredMemory(redisKey);
    if (this.memoryLocks.has(redisKey)) {
      this.log.debug(`Verrou occupé — skip: ${redisKey}`);
      return false;
    }
    this.memoryLocks.set(redisKey, {
      value: token,
      expiresAt: Date.now() + ttlMs
    });
    return true;
  }

  private releaseMemory(redisKey: string, token: string): void {
    const current = this.memoryLocks.get(redisKey);
    if (!current) return;
    if (current.value !== token) return;
    this.memoryLocks.delete(redisKey);
  }

  private purgeExpiredMemory(redisKey: string): void {
    const current = this.memoryLocks.get(redisKey);
    if (current && current.expiresAt <= Date.now()) {
      this.memoryLocks.delete(redisKey);
    }
  }
}
