/**
 * @deprecated Adaptateur de compatibilité — dérivé de `theme/tokens`.
 * Nouveau code : `import { semantic, spacing, radius, fontSize, typography, elevation } from "theme/tokens"`.
 * Voir `theme/SCALE.md`.
 */
import {
  elevation,
  fontSize,
  palette,
  radius,
  semantic,
  spacing,
  typography
} from "./tokens";

/** @deprecated Utiliser `semantic` (theme/tokens). */
export const mobileColors = {
  /** Fond global des écrans (liste / formulaires), sous les cartes blanches. */
  canvas: semantic.background,
  background: semantic.surface,
  surface: semantic.surfaceMuted,
  surfaceMuted: semantic.surfaceMuted,
  textPrimary: semantic.text,
  textSecondary: semantic.textMuted,
  accent: semantic.accent,
  accentSoft: semantic.accentSoft,
  border: semantic.border,
  success: semantic.status.success.solid,
  error: semantic.status.danger.solid,
  warning: semantic.status.warning.solid,
  /** Texte sur fond accent ou header sombre. */
  onAccent: semantic.onAccent,
  /** Texte tertiaire (adresses, labels discrets). */
  textTertiary: semantic.textMuted,
  shadow: palette.neutral[900]
} as const;

/** @deprecated Utiliser `semantic.status.*` (theme/tokens). */
export const mobileStatusSurfaces = {
  successBg: semantic.status.success.soft,
  successText: semantic.status.success.onSoft,
  warningBg: semantic.status.warning.soft,
  warningText: semantic.status.warning.onSoft,
  infoBg: semantic.status.info.soft,
  infoText: semantic.status.info.onSoft,
  positiveBg: semantic.status.success.soft,
  positiveText: semantic.status.success.onSoft,
  errorBg: semantic.status.danger.soft
} as const;

/** @deprecated Paires bg/accent pour cartes KPI — utiliser `semantic.status` / `semantic.dataviz`. */
export const mobileKpiPalette = {
  gestation: { bg: semantic.status.warning.soft, accent: semantic.dataviz.orange.solid },
  dueSoon: { bg: semantic.status.info.soft, accent: semantic.status.info.onSoft },
  dueMonth: { bg: semantic.status.warning.subtle, accent: semantic.status.warning.onSoft },
  available: { bg: semantic.status.success.soft, accent: semantic.status.success.onSoft }
} as const;

/** @deprecated CTA primaire plein (boutons accent). */
export const mobilePrimaryCta = {
  button: {
    backgroundColor: semantic.accent,
    alignItems: "center" as const,
    justifyContent: "center" as const
  },
  label: {
    color: semantic.onAccent,
    fontWeight: "700" as const
  },
  spinner: semantic.onAccent
} as const;

/** @deprecated Utiliser `spacing` (theme/tokens). */
export const mobileSpacing = spacing;

/** @deprecated Utiliser `radius` (theme/tokens). */
export const mobileRadius = radius;

/** @deprecated Utiliser `fontSize` (theme/tokens). */
export const mobileFontSize = fontSize;

/** @deprecated Utiliser `typography` (theme/tokens). */
export const mobileTypography = typography;

/** @deprecated Cartes sans ombre : `elevation.none` (theme/tokens). */
export const mobileShadows = {
  card: elevation.none
} as const;

/** @deprecated Boutons texte en haut à droite des écrans (header). */
export const mobileHeaderButton = {
  btn: { marginRight: spacing.sm, paddingVertical: spacing.xs, paddingHorizontal: 2 },
  text: {
    color: semantic.accent,
    fontWeight: "600" as const,
    fontSize: fontSize.md
  }
} as const;

/** @deprecated Bouton header sur fond accent / header sombre. */
export const mobileHeaderButtonOnDark = {
  btn: { paddingHorizontal: spacing.sm },
  text: {
    color: semantic.onAccent,
    fontWeight: "600" as const,
    fontSize: fontSize.md
  }
} as const;
