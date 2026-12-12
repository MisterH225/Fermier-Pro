/**
 * Couche 3 — surcharges par rôle : UNIQUEMENT l'accent (et ses variantes) +
 * la couleur de graphique. Fond, texte, bordures, statuts, rayons, ombres,
 * typo et espacements sont partagés (voir `semantic` et `scale`).
 */
import { blue, green, neutral, orange, terracotta, violet, type Ramp } from "./palette";
import { semantic } from "./semantic";

export type RoleKey = "producer" | "veterinarian" | "buyer" | "merchant" | "technician";

export type RoleAccent = {
  /** Rampe complète du rôle (réservée aux adaptateurs de thème). */
  readonly ramp: Ramp;
  /** Boutons, liens, onglets actifs — AA sur blanc et sur `accentSoft`. */
  readonly accent: string;
  readonly accentSoft: string;
  readonly onAccent: string;
  readonly accentStrong: string;
  readonly accentMuted: string;
  /** Série principale des graphiques du rôle. */
  readonly chart: string;
};

function fromRamp(ramp: Ramp, step: 600 | 700): RoleAccent {
  return {
    ramp,
    accent: ramp[step],
    accentSoft: ramp[50],
    onAccent: neutral[0],
    accentStrong: step === 600 ? ramp[700] : ramp[800],
    accentMuted: ramp[100],
    chart: ramp[500]
  };
}

export const roleAccents: Record<RoleKey, RoleAccent> = {
  producer: fromRamp(green, 600),
  veterinarian: fromRamp(blue, 600),
  buyer: fromRamp(violet, 600),
  merchant: fromRamp(terracotta, 600),
  technician: fromRamp(orange, 700)
};

/** Normalise un type de profil (API) en clé de rôle ; producteur par défaut. */
export function roleKeyForProfileType(type: string | null | undefined): RoleKey {
  switch (type) {
    case "veterinarian":
    case "buyer":
    case "merchant":
    case "technician":
      return type;
    default:
      return "producer";
  }
}

/** Couleurs sémantiques complètes pour un rôle (accent surchargé). */
export function semanticForRole(role: RoleKey) {
  const a = roleAccents[role];
  return {
    ...semantic,
    accent: a.accent,
    accentSoft: a.accentSoft,
    onAccent: a.onAccent,
    accentStrong: a.accentStrong,
    accentMuted: a.accentMuted
  };
}
