/**
 * Seuil minimal de morts dans la semaine courante pour signaler une
 * surmortalité. En dessous, une ou deux morts suffisaient à déclencher
 * l'alerte sur une série historique plate (écart-type nul).
 */
export const MIN_OVERMORTALITY_HEADCOUNT = 10;

/**
 * z-score de la valeur courante vs une série historique (moyenne + écart-type).
 *
 * Les comptages de morts suivent à peu près une loi de Poisson : l'écart-type
 * retenu est au moins √moyenne (et au moins 1), pour qu'une série plate ou
 * très faible ne produise pas un z-score artificiellement énorme.
 */
export function computeZScore(
  current: number,
  historical: number[]
): number | null {
  if (historical.length === 0) {
    return null;
  }
  const mean = historical.reduce((sum, v) => sum + v, 0) / historical.length;
  const variance =
    historical.reduce((sum, v) => sum + (v - mean) ** 2, 0) /
    historical.length;
  const std = Math.max(Math.sqrt(variance), Math.sqrt(Math.max(mean, 1)));
  return (current - mean) / std;
}

/**
 * Surmortalité : z-score > 2 ET volume suffisant dans la semaine courante
 * (quand `currentHeadcount` est fourni).
 */
export function isOvermortality(
  zScore: number | null,
  currentHeadcount?: number
): boolean {
  if (zScore == null || zScore <= 2) {
    return false;
  }
  if (
    currentHeadcount != null &&
    currentHeadcount < MIN_OVERMORTALITY_HEADCOUNT
  ) {
    return false;
  }
  return true;
}
