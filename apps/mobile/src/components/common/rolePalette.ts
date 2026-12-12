/**
 * Palette par rôle — UNIQUE (fusionne l'ancienne palette « commande » de
 * `components/orders/orderTheme.ts`). Dérivée de `theme/tokens` :
 * seul l'accent change selon le rôle ; fonds, textes, statuts, rayons et
 * ombres sont partagés.
 *
 * Nouveau code : préférer `semanticForRole(role)` / `roleAccents` (theme/tokens).
 */
import type { ViewStyle } from "react-native";
import {
  elevation,
  radius,
  roleAccents,
  roleKeyForProfileType,
  semantic,
  shapeRadius,
  type RoleKey
} from "../../theme/tokens";

type BadgeColors = { background: string; foreground: string };

export type RolePalette = {
  role: RoleKey;
  primary: string;
  primarySoft: string;
  primaryLight: string;
  primaryMuted: string;
  primaryDark: string;
  canvas: string;
  cardBg: string;
  onPrimary: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  warning: string;
  danger: string;
  border: string;
  radiusCard: number;
  radiusButton: number;
  radiusPill: number;
  shadowCard: ViewStyle;
  /** Suivi de commande : rail / nœud inactifs, poignée de feuille. */
  railIdle: string;
  nodeIdle: string;
  activityHandle: string;
  radius: {
    card: number;
    button: number;
    pill: number;
  };
  shadow: {
    card: ViewStyle;
    floating: ViewStyle;
  };
  badges: {
    pending: BadgeColors;
    active: BadgeColors;
    success: BadgeColors;
    danger: BadgeColors;
    neutral: BadgeColors;
  };
};

const st = semantic.status;

function buildRolePalette(role: RoleKey): RolePalette {
  const a = roleAccents[role];
  return {
    role,
    primary: a.accent,
    primarySoft: a.ramp[400],
    primaryLight: a.accentSoft,
    primaryMuted: a.accentMuted,
    primaryDark: a.accentStrong,
    canvas: semantic.background,
    cardBg: semantic.surface,
    onPrimary: a.onAccent,
    textPrimary: semantic.text,
    textSecondary: semantic.textMuted,
    textMuted: semantic.textSubtle,
    success: st.success.solid,
    warning: st.warning.solid,
    danger: st.danger.solid,
    border: semantic.border,
    radiusCard: shapeRadius.card,
    radiusButton: shapeRadius.button,
    radiusPill: radius.pill,
    shadowCard: elevation.md,
    railIdle: semantic.border,
    nodeIdle: semantic.background,
    activityHandle: semantic.borderStrong,
    radius: {
      card: shapeRadius.card,
      button: shapeRadius.button,
      pill: radius.pill
    },
    shadow: {
      card: elevation.md,
      floating: elevation.lg
    },
    badges: {
      pending: { background: a.accentSoft, foreground: a.accentStrong },
      active: { background: st.info.soft, foreground: st.info.onSoft },
      success: { background: st.success.soft, foreground: st.success.onSoft },
      danger: { background: st.danger.soft, foreground: st.danger.onSoft },
      neutral: { background: semantic.background, foreground: semantic.textMuted }
    }
  };
}

export const producerPalette: RolePalette = buildRolePalette("producer");
export const vetPalette: RolePalette = buildRolePalette("veterinarian");
export const buyerPalette: RolePalette = buildRolePalette("buyer");
export const merchantPalette: RolePalette = buildRolePalette("merchant");
export const technicianPalette: RolePalette = buildRolePalette("technician");

const palettesByRole: Record<RoleKey, RolePalette> = {
  producer: producerPalette,
  veterinarian: vetPalette,
  buyer: buyerPalette,
  merchant: merchantPalette,
  technician: technicianPalette
};

export function paletteForProfileType(type: string | null | undefined): RolePalette {
  return palettesByRole[roleKeyForProfileType(type)];
}

/** Variante badge « problème » ambre (sémantique, indépendante du rôle). */
export function warningRolePalette(base: RolePalette): RolePalette {
  return {
    ...base,
    badges: {
      ...base.badges,
      danger: { background: st.warning.soft, foreground: st.warning.onSoft }
    }
  };
}
