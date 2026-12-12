import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  NotFoundException,
  SetMetadata,
  UnauthorizedException
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import {
  isEnvFlagEnabled,
  opsSecretMatches,
  resolveOpsSecret
} from "./ops-secret.util";

export const OPS_SECRET_KEY = "fermier:ops-secret";

export type OpsSecretOptions = {
  /** Variable d'environnement qui contient le secret partagé. */
  secretEnv: string;
  /** En-tête HTTP qui transporte le secret (minuscules). */
  header: string;
  /**
   * Flag d'environnement optionnel qui doit valoir `true` pour activer la
   * route (désactivée par défaut). Utile pour les helpers one-shot.
   */
  enabledFlagEnv?: string;
};

/** Déclare une route ops protégée par secret partagé (à combiner avec OpsSecretGuard). */
export const OpsSecret = (options: OpsSecretOptions) =>
  SetMetadata(OPS_SECRET_KEY, options);

/**
 * Garde des routes script / ops sans JWT :
 * - 404 si la route est désactivée (flag absent, secret non configuré ou trop court) ;
 * - 401 si le secret fourni est absent ou faux (comparaison en temps constant) ;
 * - journalise chaque appel (succès comme échec), sans jamais logguer le secret.
 *
 * Le rate limiting strict se pose sur la route via `@Throttle`.
 */
@Injectable()
export class OpsSecretGuard implements CanActivate {
  private readonly logger = new Logger("OpsSecretGuard");

  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<OpsSecretOptions | undefined>(
      OPS_SECRET_KEY,
      [context.getHandler(), context.getClass()]
    );
    const req = context.switchToHttp().getRequest<Request>();
    const route = `${req.method} ${req.originalUrl ?? req.url}`;
    const ip = req.ip ?? "unknown";

    if (!options) {
      // Mauvaise configuration du code : on refuse par défaut.
      this.logger.error(`ops call refused (no @OpsSecret metadata) ${route} ip=${ip}`);
      throw new NotFoundException();
    }

    if (
      options.enabledFlagEnv &&
      !isEnvFlagEnabled(this.config.get<string>(options.enabledFlagEnv))
    ) {
      this.logger.warn(
        `ops call refused (disabled: ${options.enabledFlagEnv} not set) ${route} ip=${ip}`
      );
      throw new NotFoundException();
    }

    const expected = resolveOpsSecret(this.config.get<string>(options.secretEnv));
    if (!expected) {
      this.logger.warn(
        `ops call refused (disabled: ${options.secretEnv} missing or too short) ${route} ip=${ip}`
      );
      throw new NotFoundException();
    }

    const rawHeader = req.headers[options.header];
    const provided = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (!opsSecretMatches(provided, expected)) {
      this.logger.warn(`ops call refused (invalid secret) ${route} ip=${ip}`);
      throw new UnauthorizedException("Secret admin invalide");
    }

    this.logger.log(`ops call authorized ${route} ip=${ip}`);
    return true;
  }
}
