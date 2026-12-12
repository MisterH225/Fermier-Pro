import { semantic } from "../../../theme/tokens";
/** Couleurs fixes pour le pie chart répartition cheptel (Build 7). */
export const CHEPTEL_CATEGORY_COLORS: Record<string, string> = {
  reproducteur_femelle: semantic.dataviz.red.muted,
  reproducteur_male: semantic.status.info.vivid,
  sous_mere: semantic.dataviz.pink.muted,
  fattening: semantic.dataviz.violet.solid,
  starter: semantic.status.warning.vivid,
  growth: semantic.dataviz.green.solid,
  other: semantic.textDisabled,
  // Legacy keys (compatibilité)
  piglets: semantic.status.warning.vivid,
  finishing: semantic.dataviz.violet.solid,
  breeders: semantic.dataviz.red.muted
};

export function cheptelCategoryColor(key: string, fallbackIndex = 0): string {
  return (
    CHEPTEL_CATEGORY_COLORS[key] ??
    [semantic.status.warning.vivid, semantic.dataviz.green.solid, semantic.dataviz.violet.solid, semantic.status.info.vivid, semantic.dataviz.red.muted][fallbackIndex % 5]!
  );
}
