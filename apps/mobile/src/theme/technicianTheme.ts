/**
 * @deprecated Adaptateur de compatibilité — dérivé de `theme/tokens`.
 * Nouveau code : `semantic` + `roleAccents.technician` + `shapeRadius` / `elevation`.
 * Voir `theme/SCALE.md`.
 */
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import { elevation, fontSize, palette, radius, roleAccents, semantic, shapeRadius } from "./tokens";

const { orange, amber } = palette;
const accent = roleAccents.technician;
const st = semantic.status;

/** @deprecated Utiliser `semantic` / `roleAccents.technician` (theme/tokens). */
export const techColors = {
  primary: accent.accent,
  primarySoft: orange[400],
  primaryLight: accent.accentSoft,
  primaryDark: accent.accentStrong,
  secondary: orange[50],
  accent: amber[400],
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
  border: semantic.border
} as const;

/** @deprecated Rayons partagés : utiliser `shapeRadius` (theme/tokens). */
export const techRadius = {
  card: shapeRadius.card,
  button: shapeRadius.button,
  pill: radius.pill
} as const;

/** @deprecated Élévation partagée : utiliser `elevation` (theme/tokens). */
export const techShadow = {
  card: elevation.none,
  floating: elevation.lg
} as const;

export const techStackScreenOptions: NativeStackNavigationOptions = {
  headerStyle: { backgroundColor: techColors.cardBg },
  headerTintColor: techColors.primary,
  headerTitleStyle: { fontWeight: "700", fontSize: fontSize.lg, color: techColors.textPrimary },
  headerShadowVisible: false,
  headerBackTitle: "",
  contentStyle: { backgroundColor: techColors.canvas }
};
