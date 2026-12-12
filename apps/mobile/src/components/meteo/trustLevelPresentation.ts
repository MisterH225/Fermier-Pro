import type { TrustScoreLevel } from "../../lib/api/trustScore";
import { semantic } from "../../theme/tokens";

export type TrustLevelPresentation = {
  id: TrustScoreLevel;
  icon: string;
  tint: string;
};

/** Présentation visuelle des 5 niveaux trust-score v2 (faits météo, sans jugement). */
export const TRUST_LEVEL_PRESENTATION: Record<
  TrustScoreLevel,
  TrustLevelPresentation
> = {
  ensoleille: { id: "ensoleille", icon: "☀️", tint: semantic.status.warning.vivid },
  eclaircies: { id: "eclaircies", icon: "🌤️", tint: semantic.dataviz.green.solid },
  nuageux: { id: "nuageux", icon: "☁️", tint: semantic.textDisabled },
  orageux: { id: "orageux", icon: "⛈️", tint: semantic.dataviz.slate.solid },
  nouvelle: { id: "nouvelle", icon: "🌤️", tint: semantic.textDisabled }
};

export const TRUST_LEVEL_ORDER: TrustScoreLevel[] = [
  "ensoleille",
  "eclaircies",
  "nuageux",
  "orageux",
  "nouvelle"
];

export function getTrustLevelPresentation(
  level: TrustScoreLevel | string | null | undefined
): TrustLevelPresentation {
  if (level && level in TRUST_LEVEL_PRESENTATION) {
    return TRUST_LEVEL_PRESENTATION[level as TrustScoreLevel];
  }
  return TRUST_LEVEL_PRESENTATION.nouvelle;
}
