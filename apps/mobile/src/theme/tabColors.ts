/**
 * Palette unifiée des sous-onglets (SubMenuTabs / TabSelector).
 * Identique sur toute l'app, tous modules, tous profils.
 *
 * @deprecated Adaptateur — dérivé de `theme/tokens`. Voir `theme/SCALE.md`.
 */
import { palette, semantic } from "./tokens";

export const tabColors = {
  /** Onglet actif : terracotta (rampe partagée, AA sur blanc). */
  ACTIVE: palette.terracotta[600],
  /** Onglet inactif — position paire */
  INACTIVE_1: semantic.textDisabled,
  /** Onglet inactif — position impaire */
  INACTIVE_2: semantic.borderStrong,
  /** Texte inactif neutre */
  INACTIVE_TEXT: semantic.textSubtle
} as const;

/** Couleur d'accent inactif selon la position (alternance). */
export function getInactiveAccentColor(index: number): string {
  return index % 2 === 0 ? tabColors.INACTIVE_1 : tabColors.INACTIVE_2;
}

/** Couleur du libellé selon l'état actif et la position. */
export function getTabLabelColor(active: boolean, index: number): string {
  if (active) {
    return tabColors.ACTIVE;
  }
  return tabColors.INACTIVE_TEXT;
}
