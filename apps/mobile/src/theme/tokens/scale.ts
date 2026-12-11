/**
 * Couche 4 — échelles partagées par TOUS les rôles (aucune surcharge par rôle).
 * Valeurs reprises des échelles figées historiques (`mobileTheme`, voir SCALE.md).
 */
import { neutral } from "./palette";

/** Espacements (padding / margin / gap). 0 est toujours autorisé. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24
} as const;

/** Rayons (5 valeurs). */
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999
} as const;

/** Rayons par usage de composant — identiques pour tous les rôles. */
export const shapeRadius = {
  card: radius.lg,
  button: radius.lg,
  input: radius.lg,
  chip: radius.pill,
  iconButton: radius.lg,
  tile: radius.md,
  sheet: radius.xl
} as const;

/** Tailles de police (6 valeurs). */
export const fontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 17,
  xl: 22,
  xxl: 28
} as const;

export const fontWeight = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
  heavy: "800"
} as const;

export const typography = {
  title: { fontSize: fontSize.xl, lineHeight: 28, fontWeight: fontWeight.bold },
  cardTitle: { fontSize: fontSize.lg, lineHeight: 22, fontWeight: fontWeight.semibold },
  sectionTitle: { fontSize: fontSize.lg, lineHeight: 22, fontWeight: fontWeight.bold },
  body: { fontSize: fontSize.md, lineHeight: 21, fontWeight: fontWeight.regular },
  meta: { fontSize: fontSize.sm, lineHeight: 16, fontWeight: fontWeight.medium }
} as const;

/** Élévation unique (ombre iOS + elevation Android), couleur d'ombre neutre. */
export const elevation = {
  none: {
    shadowColor: neutral[900],
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0
  },
  sm: {
    shadowColor: neutral[900],
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 1
  },
  md: {
    shadowColor: neutral[900],
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3
  },
  lg: {
    shadowColor: neutral[900],
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 8
  }
} as const;

/** Valeurs numériques autorisées par le garde-fou (`designTokensGuard`). */
export const allowedSpacingValues: readonly number[] = [0, ...Object.values(spacing)];
export const allowedRadiusValues: readonly number[] = Object.values(radius);
export const allowedFontSizeValues: readonly number[] = Object.values(fontSize);
