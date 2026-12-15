/**
 * Deux bandes détectées peuvent tomber sur le même nom (même catégorie et même
 * mois de génération, mais scindées par l'écart de poids). On numérote les
 * suivantes pour que l'éleveur les distingue : « Bande Eng-Jun/2026 (2) ».
 */
export function dedupeDetectedBatchNames<T extends { name: string }>(
  batches: T[]
): T[] {
  const seen = new Map<string, number>();
  return batches.map((b) => {
    const count = (seen.get(b.name) ?? 0) + 1;
    seen.set(b.name, count);
    return count === 1 ? b : { ...b, name: `${b.name} (${count})` };
  });
}
