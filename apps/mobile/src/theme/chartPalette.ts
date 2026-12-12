/**
 * @deprecated Adaptateur — utiliser `semantic.dataviz` (theme/tokens).
 */
import { palette, semantic } from "./tokens";

/** Couleur « en attente » (marketplace finance, badges). */
export const chartPendingColor = palette.amber[600];

/**
 * Teintes volontairement éloignées pour séries multi-lignes (alimentation, etc.).
 * Alignée sur `apps/api/src/feed-stock/feed-type-colors.ts`.
 */
export const feedSeriesPalette = semantic.dataviz.series;

export function feedSeriesColor(seriesIndex: number): string {
  return feedSeriesPalette[seriesIndex % feedSeriesPalette.length]!;
}

export const chartSemanticColors = {
  revenue: semantic.status.success.solid,
  expense: semantic.status.danger.solid,
  budget: semantic.accent,
  pending: chartPendingColor
} as const;
