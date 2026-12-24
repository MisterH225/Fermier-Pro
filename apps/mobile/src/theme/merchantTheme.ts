/**
 * @deprecated Adaptateur de compatibilité — dérivé de `theme/tokens`.
 * Nouveau code : `semantic` + `roleAccents.merchant` + `shapeRadius` / `elevation`.
 * Voir `theme/SCALE.md`.
 */
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import { elevation, palette, radius, roleAccents, semantic, shapeRadius } from "./tokens";

const { terracotta } = palette;
const accent = roleAccents.merchant;
const st = semantic.status;

/** @deprecated Utiliser `semantic` / `roleAccents.merchant` (theme/tokens). */
export const merchantColors = {
  primary: accent.accent,
  primarySoft: terracotta[400],
  primaryLight: accent.accentSoft,
  primaryDark: accent.accentStrong,
  secondary: terracotta[50],
  accent: terracotta[400],
  canvas: semantic.background,
  background: semantic.surface,
  cardBg: semantic.surface,
  onPrimary: accent.onAccent,
  textPrimary: semantic.text,
  textSecondary: semantic.textMuted,
  textMuted: semantic.textSubtle,
  success: st.success.solid,
  warning: st.warning.solid,
  danger: st.danger.solid,
  border: semantic.border,
  /** Ex-tokens en dur de components/merchant → statuts partagés. */
  amberText: st.warning.onSoft,
  amberTextDeep: st.warning.onSoft,
  roseSoftBg: st.danger.soft,
  blueSoftBg: st.info.soft,
  blueText: st.info.onSoft,
  blueTextDeep: st.info.onSoft,
  greenText: st.success.onSoft,
  warnBannerBg: st.warning.subtle,
  orderNeutralBg: semantic.background,
  orderNeutralFg: semantic.textMuted,
  orderProgressBg: st.info.soft,
  orderProgressFg: st.info.onSoft,
  orderDangerBg: st.danger.soft
} as const;

/** @deprecated Rayons partagés : utiliser `shapeRadius` (theme/tokens). */
export const merchantRadius = {
  card: shapeRadius.card,
  button: shapeRadius.button,
  pill: radius.pill
} as const;

/** @deprecated Élévation partagée : utiliser `elevation` (theme/tokens). */
export const merchantShadow = {
  card: elevation.none,
  floating: elevation.lg
} as const;

export const merchantStackScreenOptions: NativeStackNavigationOptions = {
  headerStyle: { backgroundColor: merchantColors.canvas },
  headerTintColor: merchantColors.primary,
  headerTitleStyle: { fontWeight: "700" }
};
