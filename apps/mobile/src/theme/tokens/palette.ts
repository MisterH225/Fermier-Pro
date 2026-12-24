/**
 * Couche 1 — palette primitive (seul fichier de l'app autorisé à contenir des hex).
 *
 * - Une rampe neutre (gris type « zinc »).
 * - Une rampe verte de marque (ancre 500 = #2F9E44, l'ancien `mobileColors.accent`,
 *   le vert le plus utilisé de l'app ; 600 = teinte d'accent AA).
 * - Une rampe par accent de rôle (véto bleu, acheteur violet, commerçant terracotta,
 *   technicien orange) — teintes d'origine, normalisées en rampes 50→900.
 * - Rampes rouge / ambre pour les statuts danger / avertissement
 *   (succès = rampe verte, info = rampe bleue).
 * - Teintes catégorielles pour graphiques (identiques à
 *   `apps/api/src/feed-stock/feed-type-colors.ts`) et quelques exceptions de marque
 *   ou d'illustration documentées.
 *
 * Les écrans ne lisent JAMAIS ce fichier directement : ils passent par
 * `semantic` / `roleAccents` (voir `theme/SCALE.md`).
 */

export type Ramp = {
  readonly 50: string;
  readonly 100: string;
  readonly 200: string;
  readonly 300: string;
  readonly 400: string;
  readonly 500: string;
  readonly 600: string;
  readonly 700: string;
  readonly 800: string;
  readonly 900: string;
};

export const white = "#FFFFFF";
export const black = "#000000";

/** Gris neutres (zinc). `0` = blanc, `950` = quasi-noir. */
export const neutral = {
  0: white,
  50: "#FAFAFA",
  100: "#F4F4F5",
  200: "#E4E4E7",
  300: "#D4D4D8",
  400: "#A1A1AA",
  500: "#6B6B74",
  600: "#52525B",
  700: "#3F3F46",
  800: "#27272A",
  900: "#18181B",
  950: "#09090B"
} as const;

/** Vert de marque / producteur — ancre 500 = #2F9E44. */
export const green = {
  50: "#F0F9F2",
  100: "#DFF2E4",
  200: "#BFE5C8",
  300: "#93D3A2",
  400: "#5DBA70",
  500: "#2F9E44",
  600: "#237D36",
  700: "#1E652E",
  800: "#1A5026",
  900: "#143A1D"
} as const satisfies Ramp;

/** Bleu médical — vétérinaire (ancre 500 = #2B7FFF) ; sert aussi au statut info. */
export const blue = {
  50: "#EFF5FF",
  100: "#E0ECFF",
  200: "#C2D9FF",
  300: "#94BCFF",
  400: "#5B9DFF",
  500: "#2B7FFF",
  600: "#1A5FCC",
  700: "#164EA6",
  800: "#123E82",
  900: "#0E2E60"
} as const satisfies Ramp;

/** Violet — acheteur (ancre 600 = #7C3AED). */
export const violet = {
  50: "#F5F3FF",
  100: "#EDE9FE",
  200: "#DDD6FE",
  300: "#C4B5FD",
  400: "#A78BFA",
  500: "#8B5CF6",
  600: "#7C3AED",
  700: "#6D28D9",
  800: "#5B21B6",
  900: "#4C1D95"
} as const satisfies Ramp;

/** Terracotta — commerçant (ancre 500 = #C45C26). */
export const terracotta = {
  50: "#FFF5EF",
  100: "#FDE8DC",
  200: "#F8CFB8",
  300: "#EFAA84",
  400: "#E07A3D",
  500: "#C45C26",
  600: "#A84C1E",
  700: "#8A3E19",
  800: "#6C3216",
  900: "#522613"
} as const satisfies Ramp;

/** Orange — technicien (ancre 500 = #FF6B35). */
export const orange = {
  50: "#FFF5F0",
  100: "#FFE8DD",
  200: "#FFCFB9",
  300: "#FFAD8A",
  400: "#FF8F66",
  500: "#FF6B35",
  600: "#E8551F",
  700: "#C2410C",
  800: "#983512",
  900: "#742B12"
} as const satisfies Ramp;

/** Sarcelle — tuiles chiffre clé et graphiques (ton frais à côté du vert de marque). */
export const teal = {
  50: "#F0FDFA",
  100: "#CCFBF1",
  200: "#99F6E4",
  300: "#5EEAD4",
  400: "#2DD4BF",
  500: "#14B8A6",
  600: "#0D9488",
  700: "#0F766E",
  800: "#115E59",
  900: "#134E4A"
} as const satisfies Ramp;

/** Rose — tuiles chiffre clé (truies, maternité, maladies). */
export const rose = {
  50: "#FFF1F2",
  100: "#FFE4E6",
  200: "#FECDD3",
  300: "#FDA4AF",
  400: "#FB7185",
  500: "#F43F5E",
  600: "#E11D48",
  700: "#BE123C",
  800: "#9F1239",
  900: "#881337"
} as const satisfies Ramp;

/** Rouge — statut danger. */
export const red = {
  50: "#FEF2F2",
  100: "#FEE2E2",
  200: "#FECACA",
  300: "#FCA5A5",
  400: "#F87171",
  500: "#EF4444",
  600: "#DC2626",
  700: "#B91C1C",
  800: "#991B1B",
  900: "#7F1D1D"
} as const satisfies Ramp;

/** Ambre — statut avertissement. */
export const amber = {
  50: "#FFFBEB",
  100: "#FEF3C7",
  200: "#FDE68A",
  300: "#FCD34D",
  400: "#FBBF24",
  500: "#F59E0B",
  600: "#D97706",
  700: "#B45309",
  800: "#92400E",
  900: "#78350F"
} as const satisfies Ramp;

/**
 * Teintes catégorielles (séries de graphiques, catégories d'animaux / finances…).
 * `solid` = valeurs de `apps/api/src/feed-stock/feed-type-colors.ts` (ne pas modifier
 * sans l'API) ; `soft` = fond pastel ; `muted` = bordure / trait secondaire.
 */
export const categorical = {
  blue: { solid: "#2563EB", soft: "#DBEAFE", muted: "#93C5FD" },
  orange: { solid: "#EA580C", soft: "#FFEDD5", muted: "#FDBA74" },
  violet: { solid: violet[600], soft: violet[100], muted: violet[300] },
  red: { solid: red[600], soft: red[100], muted: red[300] },
  cyan: { solid: "#0891B2", soft: "#CFFAFE", muted: "#67E8F9" },
  pink: { solid: "#DB2777", soft: "#FCE7F3", muted: "#F9A8D4" },
  yellow: { solid: "#CA8A04", soft: amber[100], muted: amber[300] },
  indigo: { solid: "#4F46E5", soft: "#E0E7FF", muted: "#A5B4FC" },
  teal: { solid: "#0D9488", soft: "#CCFBF1", muted: "#5EEAD4" },
  slate: { solid: "#64748B", soft: neutral[100], muted: neutral[300] },
  green: { solid: green[500], soft: green[100], muted: green[300] }
} as const;

/** Ordre des séries (= `feedSeriesPalette` historique, aligné API). */
export const categoricalSeries = [
  categorical.blue.solid,
  categorical.orange.solid,
  categorical.violet.solid,
  categorical.red.solid,
  categorical.cyan.solid,
  categorical.pink.solid,
  categorical.yellow.solid,
  categorical.indigo.solid,
  categorical.teal.solid,
  categorical.slate.solid
] as const;

/** Exceptions de marque (logo connexion, marques tierces). */
export const brand = {
  /** Vert lime du logo Fermier Pro (CTA écran connexion). */
  lime: "#C8F53D",
  limePressed: "#B5E836",
  /** Marque Telegram (écran Support). */
  telegram: "#229ED9"
} as const;

/** Illustration vectorielle du cochon par défaut (`DefaultPigImage`). */
export const illustration = {
  pigBody: "#F9C9B8",
  pigLight: "#FBD4C6",
  pigSnout: "#F5A89A",
  pigStroke: "#E07A6A",
  pigStrokeLight: "#F0B5A5"
} as const;

export const palette = {
  white,
  black,
  neutral,
  green,
  blue,
  violet,
  terracotta,
  orange,
  red,
  amber,
  teal,
  rose,
  categorical,
  categoricalSeries,
  brand,
  illustration
} as const;
