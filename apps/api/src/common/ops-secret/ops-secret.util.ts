import { createHash, timingSafeEqual } from "crypto";

/**
 * Longueur minimale d'un secret partagé ops (routes script / internes).
 * En dessous, la route est considérée comme désactivée (404).
 * Générer par ex. : `openssl rand -hex 32` (64 caractères).
 */
export const MIN_OPS_SECRET_LENGTH = 32;

/** Secret configuré et suffisamment long, sinon `null` (route désactivée). */
export function resolveOpsSecret(raw: string | null | undefined): string | null {
  const value = raw?.trim() ?? "";
  if (value.length < MIN_OPS_SECRET_LENGTH) {
    return null;
  }
  return value;
}

/**
 * Comparaison en temps constant, y compris quand les longueurs diffèrent :
 * on compare les condensés SHA-256 (taille fixe) pour ne pas révéler la
 * longueur du secret attendu.
 */
export function opsSecretMatches(
  provided: string | null | undefined,
  expected: string
): boolean {
  const candidate = provided?.trim() ?? "";
  if (!candidate || !expected) {
    return false;
  }
  const a = createHash("sha256").update(candidate, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

/** Interprète un flag d'environnement booléen (défaut : désactivé). */
export function isEnvFlagEnabled(raw: string | null | undefined): boolean {
  const v = raw?.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes" || v === "on";
}
