/**
 * Couche 2 — tokens sémantiques : ce que les écrans et composants consomment.
 * Règle : un écran utilise `semantic.*` (ou la palette de rôle), jamais un hex.
 *
 * Les paires texte/fond déclarées ici sont vérifiées WCAG AA (4,5:1) par
 * `theme/__tests__/tokensContrast.test.ts`.
 */
import {
  amber,
  blue,
  brand as brandPalette,
  categorical,
  categoricalSeries,
  green,
  illustration as illustrationPalette,
  neutral,
  red
} from "./palette";

export type StatusTone = {
  /** Fond plein (bouton, pastille, icône) ; texte `onSolid` dessus. */
  readonly solid: string;
  /** Fond pastel (badge, bannière) ; texte `onSoft` dessus. */
  readonly soft: string;
  /** Fond très léger (carte, surbrillance). */
  readonly subtle: string;
  /** Bordure d'un bloc `soft` / `subtle`. */
  readonly border: string;
  readonly onSolid: string;
  readonly onSoft: string;
  /** Texte du statut posé sur `surface` / `subtle` (message d'erreur, montant négatif…) — AA. */
  readonly text: string;
  /** Teinte vive (icône, pastille, jauge, trait de graphique) — non destinée au texte. */
  readonly vivid: string;
};

const status = {
  success: {
    solid: green[600],
    soft: green[100],
    subtle: green[50],
    border: green[300],
    onSolid: neutral[0],
    onSoft: green[800],
    text: green[700],
    vivid: green[500]
  },
  warning: {
    solid: amber[700],
    soft: amber[100],
    subtle: amber[50],
    border: amber[300],
    onSolid: neutral[0],
    onSoft: amber[800],
    text: amber[700],
    vivid: amber[500]
  },
  danger: {
    solid: red[600],
    soft: red[100],
    subtle: red[50],
    border: red[300],
    onSolid: neutral[0],
    onSoft: red[800],
    text: red[700],
    vivid: red[500]
  },
  info: {
    solid: blue[600],
    soft: blue[100],
    subtle: blue[50],
    border: blue[300],
    onSolid: neutral[0],
    onSoft: blue[800],
    text: blue[700],
    vivid: blue[500]
  }
} as const satisfies Record<string, StatusTone>;

export const semantic = {
  /** Fond d'écran (sous les cartes). */
  background: neutral[100],
  /** Cartes, feuilles, en-têtes. */
  surface: neutral[0],
  /** Zones légèrement en retrait dans une carte (champs, lignes). */
  surfaceMuted: neutral[50],
  border: neutral[200],
  borderStrong: neutral[300],

  text: neutral[900],
  /** Texte secondaire appuyé (libellés denses, valeurs dans un tableau). */
  textStrong: neutral[700],
  textMuted: neutral[600],
  textSubtle: neutral[500],
  /** Placeholder / désactivé (non soumis à AA). */
  textDisabled: neutral[400],
  textInverse: neutral[0],

  overlay: "rgba(24, 24, 27, 0.4)",
  focus: blue[500],

  /** Accent par défaut (producteur) — surchargé par rôle via `roleAccents`. */
  accent: green[600],
  accentSoft: green[50],
  onAccent: neutral[0],
  /** Variante pressée / foncée de l'accent. */
  accentStrong: green[700],
  /** Teinte d'accent pour pistes de switch, bordures accent. */
  accentMuted: green[100],

  status,

  /** Bandeaux / docks sombres. */
  inverse: {
    surface: neutral[900],
    surfaceRaised: neutral[800],
    text: neutral[0],
    textMuted: neutral[200],
    warning: amber[300],
    danger: red[300]
  },

  /** Séries de graphiques et catégories (non sémantiques par nature). */
  dataviz: {
    ...categorical,
    series: categoricalSeries
  },

  /** Exceptions de marque (écran connexion, marques tierces). */
  brand: {
    forest: green[900],
    forestMuted: green[800],
    lime: brandPalette.lime,
    limePressed: brandPalette.limePressed,
    telegram: brandPalette.telegram
  },

  illustration: {
    pig: {
      body: illustrationPalette.pigBody,
      light: illustrationPalette.pigLight,
      snout: illustrationPalette.pigSnout,
      stroke: illustrationPalette.pigStroke,
      strokeLight: illustrationPalette.pigStrokeLight,
      eye: neutral[800],
      background: neutral[100]
    }
  }
} as const;

export type SemanticColors = typeof semantic;
