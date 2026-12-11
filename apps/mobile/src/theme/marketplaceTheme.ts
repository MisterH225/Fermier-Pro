/**
 * @deprecated Adaptateur de compatibilité — dérivé de `theme/tokens`.
 * L'ancienne charte « olive » est ramenée sur la rampe verte de marque et les
 * statuts partagés. Nouveau code : `semantic` (theme/tokens). Voir `theme/THEME.md`.
 */
import { palette, semantic } from "./tokens";

const { green, amber } = palette;
const st = semantic.status;

/** @deprecated Utiliser `semantic` (theme/tokens). */
export const marketplaceColors = {
  primary: green[700],
  primaryDark: green[900],
  muted: semantic.textMuted,
  border: semantic.border,
  handover: amber[400],
  closedText: st.warning.onSoft,
  closedBg: st.warning.subtle,
  offers: st.warning.solid,
  pending: amber[600],
  reservedText: st.info.onSoft,
  reservedBg: st.info.subtle,
  note: st.warning.onSoft,
  placeholder: semantic.textDisabled,
  textMuted: semantic.textMuted,
  onPrimary: semantic.onAccent,
  warnAmber: st.warning.solid,
  warnAmberBg: st.warning.subtle,
  warnAmberBorder: st.warning.border,
  successTeal: st.success.solid,
  successSoftBg: st.success.soft,
  surfaceGray: semantic.background,
  meteoGrayBg: semantic.background,
  meteoGrayBorder: semantic.borderStrong,
  meteoGrayText: semantic.textSubtle
} as const;
