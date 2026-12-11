/**
 * @deprecated Adaptateur de compatibilité — dérivé de `theme/tokens`.
 * Le vert « forêt » devient `semantic.brand.forest` (rampe verte de marque) ;
 * le lime du logo reste une exception de marque. Voir `theme/SCALE.md`.
 */
import { palette, radius, semantic, shapeRadius } from "./tokens";

const { green } = palette;

/** @deprecated Utiliser `semantic` / `semantic.brand` (theme/tokens). */
export const authColors = {
  background: semantic.surface,
  forest: semantic.brand.forest,
  forestMuted: semantic.brand.forestMuted,
  lime: semantic.brand.lime,
  limePressed: semantic.brand.limePressed,
  border: semantic.border,
  placeholder: semantic.textDisabled,
  body: semantic.textMuted,
  error: semantic.status.danger.solid,
  success: semantic.status.success.onSoft,
  white: semantic.textInverse,
  brandGreen: semantic.accent,
  warnSurface: semantic.status.danger.subtle,
  warnBorder: semantic.status.danger.border,
  surfaceSubtle: semantic.surfaceMuted,
  cardActiveBg: green[50],
  iconWrapBg: semantic.background,
  iconWrapActiveBg: green[100]
} as const;

/** @deprecated Rayons partagés : utiliser `radius` / `shapeRadius` (theme/tokens). */
export const authRadii = {
  pill: radius.pill,
  input: shapeRadius.input
} as const;
