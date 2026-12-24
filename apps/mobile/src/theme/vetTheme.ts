/**
 * @deprecated Adaptateur de compatibilité — dérivé de `theme/tokens`.
 * Nouveau code : `semantic` + `roleAccents.veterinarian` + `shapeRadius` / `elevation`.
 * Le rôle véto ne surcharge plus que l'accent bleu ; fonds, textes, statuts,
 * rayons, ombres et typo sont partagés. Voir `theme/SCALE.md`.
 */
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import {
  elevation,
  fontSize,
  fontWeight,
  palette,
  radius,
  roleAccents,
  semantic,
  shapeRadius
} from "./tokens";

const { blue, neutral } = palette;
const accent = roleAccents.veterinarian;
const st = semantic.status;

/** @deprecated Utiliser `semantic` / `roleAccents.veterinarian` (theme/tokens). */
export const vetColors = {
  primary: accent.accent,
  primarySoft: blue[400],
  primaryLight: accent.accentSoft,
  primaryMuted: accent.accentMuted,
  primaryDark: accent.accentStrong,
  secondary: blue[50],
  accent: semantic.dataviz.teal.solid,
  canvas: semantic.background,
  background: semantic.background,
  cardBg: semantic.surface,
  onPrimary: accent.onAccent,
  textPrimary: semantic.text,
  textSecondary: semantic.textMuted,
  /** Inactif / placeholder — lisible sans concurrencer le primaire. */
  textMuted: semantic.textSubtle,
  success: st.success.solid,
  warning: st.warning.solid,
  /** Ambre soutenu (prix / CTA secondaires). */
  warningDeep: st.warning.solid,
  danger: st.danger.solid,
  border: semantic.border,
  modalScrim: semantic.overlay,
  /** Créneaux agenda */
  slotAvailable: accent.accentSoft,
  slotOccupied: semantic.textSubtle,
  slotUnavailable: neutral[300],
  /** Pastels KPI accueil */
  kpiBlue: st.info.soft,
  kpiGreen: st.success.soft,
  kpiAmber: st.warning.subtle,
  /** Ambre clair (badges conflit / warning soft). */
  kpiAmberSoft: st.warning.soft,
  kpiRose: st.danger.subtle
} as const;

/** Tokens sémantiques ok / watch / alert — dossier vétérinaire uniquement. */
export const vetStatus = {
  ok: {
    key: "ok" as const,
    fg: vetColors.success,
    bg: vetColors.kpiGreen,
    icon: "checkmark-circle" as const
  },
  watch: {
    key: "watch" as const,
    fg: vetColors.warning,
    bg: vetColors.kpiAmber,
    icon: "alert-circle" as const
  },
  alert: {
    key: "alert" as const,
    fg: vetColors.danger,
    bg: vetColors.kpiRose,
    icon: "warning" as const
  }
} as const;

export type VetStatusKey = keyof typeof vetStatus;

/** @deprecated Rayons partagés : utiliser `shapeRadius` / `radius` (theme/tokens). */
export const vetRadius = {
  card: shapeRadius.card,
  button: shapeRadius.button,
  search: shapeRadius.input,
  pill: radius.pill,
  day: radius.md,
  iconBtn: shapeRadius.iconButton
} as const;

/**
 * @deprecated Typo dossier véto — tailles ramenées sur l'échelle partagée `fontSize`.
 * Chiffres : graisse 800. Libellés : 500.
 */
export const vetType = {
  figure: {
    fontWeight: fontWeight.heavy,
    fontSize: fontSize.xl,
    color: vetColors.textPrimary
  },
  figureSm: {
    fontWeight: fontWeight.heavy,
    fontSize: fontSize.lg,
    color: vetColors.textPrimary
  },
  label: {
    fontWeight: fontWeight.medium,
    fontSize: fontSize.sm,
    color: vetColors.textSecondary
  },
  body: {
    fontWeight: fontWeight.regular,
    fontSize: fontSize.md,
    color: vetColors.textPrimary
  },
  title: {
    fontWeight: fontWeight.bold,
    fontSize: fontSize.md,
    color: vetColors.textPrimary
  }
} as const;

/** @deprecated Élévation partagée : utiliser `elevation` (theme/tokens). */
export const vetShadow = {
  card: elevation.none,
  floating: elevation.lg,
  soft: elevation.none
} as const;

/** En-tête stack + fond des écrans véto (accent bleu). */
export const vetStackScreenOptions: NativeStackNavigationOptions = {
  headerStyle: { backgroundColor: vetColors.cardBg },
  headerTintColor: vetColors.primary,
  headerTitleStyle: {
    fontWeight: "700",
    fontSize: fontSize.lg,
    color: vetColors.textPrimary
  },
  headerShadowVisible: false,
  headerBackTitle: "",
  contentStyle: {
    backgroundColor: vetColors.canvas
  }
};
