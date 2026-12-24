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

/**
 * Styles de texte nommés. Nouveau code : uniquement les 7 rôles ci-dessous
 * (`amount` … `caption`), qui n'utilisent que 3 graisses : regular, semibold, bold.
 * `title`, `cardTitle`, `sectionTitle` et `meta` restent pour les écrans existants.
 * Voir `theme/SCALE.md`, section « Styles de texte ».
 */
export const typography = {
  /** Montant mis en avant (solde, total, chiffre clé principal). */
  amount: { fontSize: fontSize.xxl, lineHeight: 34, fontWeight: fontWeight.bold },
  /** Titre d'écran racine (onglet). */
  screenTitle: { fontSize: fontSize.xl, lineHeight: 28, fontWeight: fontWeight.bold },
  /** Titre de section, titre d'en-tête d'écran de détail. */
  section: { fontSize: fontSize.lg, lineHeight: 22, fontWeight: fontWeight.bold },
  /** Titre de ligne de liste, titre de carte. */
  rowTitle: { fontSize: fontSize.md, lineHeight: 20, fontWeight: fontWeight.semibold },
  /** Texte courant. */
  body: { fontSize: fontSize.md, lineHeight: 21, fontWeight: fontWeight.regular },
  /** Libellé de champ, sous-titre de ligne, lien secondaire. */
  label: { fontSize: fontSize.sm, lineHeight: 18, fontWeight: fontWeight.semibold },
  /** Badge, onglet, mention très courte. */
  caption: { fontSize: fontSize.xs, lineHeight: 14, fontWeight: fontWeight.semibold },

  /** @deprecated Utiliser `screenTitle`. */
  title: { fontSize: fontSize.xl, lineHeight: 28, fontWeight: fontWeight.bold },
  /** @deprecated Utiliser `rowTitle` ou `section`. */
  cardTitle: { fontSize: fontSize.lg, lineHeight: 22, fontWeight: fontWeight.semibold },
  /** @deprecated Utiliser `section`. */
  sectionTitle: { fontSize: fontSize.lg, lineHeight: 22, fontWeight: fontWeight.bold },
  /** @deprecated Utiliser `label` (graisse 600 au lieu de 500). */
  meta: { fontSize: fontSize.sm, lineHeight: 16, fontWeight: fontWeight.medium }
} as const;

/** Graisses autorisées pour le nouveau code (les 3 des rôles de `typography`). */
export const allowedFontWeights: readonly string[] = [
  fontWeight.regular,
  fontWeight.semibold,
  fontWeight.bold
];

/**
 * Tailles d'icône (Ionicons, variante « -outline » uniquement).
 * `sm` dans une ligne de texte, `md` dans les boutons et listes,
 * `lg` en-têtes et barre d'onglets, `xl` états vides.
 */
export const iconSize = {
  sm: 16,
  md: 20,
  lg: 24,
  xl: 28
} as const;

/** Hauteurs de contrôle partagées (zone tactile ≥ 44). */
export const controlHeight = {
  /** Bouton texte, bouton icône, puce de filtre haute. */
  sm: 44,
  /** Bouton principal / secondaire, champ, liste déroulante. */
  md: 52,
  /** Ligne de liste (hauteur minimale). */
  row: 64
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
