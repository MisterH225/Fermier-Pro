/**
 * @deprecated Adaptateur de compatibilité — dérivé de `theme/tokens`.
 * Nouveau code : `semantic` + `roleAccents.buyer` + `shapeRadius` / `elevation`.
 * Voir `theme/SCALE.md`.
 */
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import { elevation, fontSize, palette, radius, roleAccents, semantic, shapeRadius } from "./tokens";

const { violet } = palette;
const accent = roleAccents.buyer;
const st = semantic.status;

/** @deprecated Utiliser `semantic` / `roleAccents.buyer` (theme/tokens). */
export const buyerColors = {
  primary: accent.accent,
  primarySoft: violet[400],
  primaryLight: accent.accentSoft,
  primaryDark: accent.accentStrong,
  secondary: violet[50],
  accent: violet[400],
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
  /** Thumb Switch inactif (React Native Switch). */
  switchThumbOff: semantic.background,
  modalScrim: semantic.overlay,
  /** Pastels KPI */
  kpiBlue: st.info.soft,
  kpiGreen: st.success.soft,
  kpiAmber: st.warning.subtle,
  kpiRose: st.danger.subtle,
  /** @deprecated alias — préférer kpiBlue */
  kpiPurple: st.info.soft
} as const;

/** @deprecated Rayons partagés : utiliser `shapeRadius` (theme/tokens). */
export const buyerRadius = {
  card: shapeRadius.card,
  button: shapeRadius.button,
  pill: radius.pill
} as const;

/** @deprecated Élévation partagée : utiliser `elevation` (theme/tokens). */
export const buyerShadow = {
  card: elevation.none,
  floating: elevation.lg
} as const;

export const buyerStackScreenOptions: NativeStackNavigationOptions = {
  headerStyle: { backgroundColor: buyerColors.cardBg },
  headerTintColor: buyerColors.primary,
  headerTitleStyle: { fontWeight: "700", fontSize: fontSize.lg, color: buyerColors.textPrimary },
  headerShadowVisible: false,
  headerBackTitle: "",
  contentStyle: { backgroundColor: buyerColors.canvas }
};
