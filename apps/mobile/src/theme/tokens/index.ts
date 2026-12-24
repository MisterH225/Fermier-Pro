/**
 * Source unique des design tokens mobile.
 *
 *   palette  → primitives (seuls hex de l'app)
 *   semantic → couleurs par rôle d'usage (background, text, status…)
 *   roles    → surcharge d'accent par profil
 *   scale    → espacements, rayons, typo, élévation (partagés)
 *
 * Voir `theme/SCALE.md`.
 */
export { palette } from "./palette";
export type { Ramp } from "./palette";
export { semantic } from "./semantic";
export type { SemanticColors, StatusTone } from "./semantic";
export { roleAccents, roleKeyForProfileType, semanticForRole } from "./roles";
export type { RoleAccent, RoleKey } from "./roles";
export { kpiTones } from "./kpiTones";
export type { KpiTone, KpiToneColors } from "./kpiTones";
export {
  allowedFontSizeValues,
  allowedFontWeights,
  allowedRadiusValues,
  allowedSpacingValues,
  controlHeight,
  elevation,
  fontSize,
  fontWeight,
  iconSize,
  radius,
  shapeRadius,
  spacing,
  typography
} from "./scale";
