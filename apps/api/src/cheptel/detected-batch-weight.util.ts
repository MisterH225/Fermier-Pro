import type { AnimalGrowthInput, GrowthStandards } from "./growth-estimation.types";
import { DEFAULT_GROWTH_STANDARDS } from "./growth-estimation.types";
import { estimateAnimalWeightKg } from "./growth-estimation.util";

/**
 * Poids affiché pour un sujet d'une bande détectée.
 *
 * `estimated` vaut true dès que le chiffre n'est pas une pesée réelle du jour :
 * l'éleveur ne doit jamais prendre une projection pour une mesure.
 */
export type DetectedAnimalWeight = {
  weightKg: number | null;
  estimated: boolean;
  /** Date de la dernière pesée réelle du sujet, s'il y en a une. */
  lastWeighedAt: Date | null;
  /**
   * Taille de l'échantillon si la dernière pesée est une moyenne
   * d'échantillon appliquée au sujet (null : pesée individuelle ou aucune).
   */
  lastWeighingSampleSize: number | null;
};

export type DetectedAnimalWeightInput = AnimalGrowthInput & {
  /** Dernière pesée réelle enregistrée (null si jamais pesé). */
  lastWeight: {
    weightKg: number;
    measuredAt: Date;
    /** Renseigné quand la pesée est une moyenne d'échantillon. */
    sampleSize?: number | null;
  } | null;
  /** Poids moyen de la loge (lui-même simulé chaque semaine), dernier recours. */
  penAverageWeightKg?: number | null;
};

function sameUtcDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

/**
 * Poids actuel estimé : dernière pesée réelle (sinon poids d'entrée, sinon âge)
 * + GMQ de la ferme selon le poids du moment × jours écoulés (voir estimateAnimalWeightKg).
 * Une moyenne d'échantillon compte comme une pesée réelle.
 */
export function resolveDetectedAnimalWeight(
  input: DetectedAnimalWeightInput,
  now: Date = new Date(),
  standards: GrowthStandards = DEFAULT_GROWTH_STANDARDS
): DetectedAnimalWeight {
  const lastWeight =
    input.lastWeight && input.lastWeight.weightKg > 0 ? input.lastWeight : null;
  const lastWeighedAt = lastWeight?.measuredAt ?? null;
  const lastWeighingSampleSize =
    lastWeight?.sampleSize != null && lastWeight.sampleSize > 0
      ? lastWeight.sampleSize
      : null;
  const none: DetectedAnimalWeight = {
    weightKg: null,
    estimated: false,
    lastWeighedAt: null,
    lastWeighingSampleSize: null
  };

  if (lastWeight && sameUtcDay(lastWeight.measuredAt, now)) {
    return {
      weightKg: lastWeight.weightKg,
      estimated: false,
      lastWeighedAt,
      lastWeighingSampleSize
    };
  }

  const estimate = estimateAnimalWeightKg(
    {
      birthDate: input.birthDate ?? null,
      ageWeeksAtEntry: input.ageWeeksAtEntry ?? null,
      entryDate: input.entryDate ?? null,
      entryWeightKg: input.entryWeightKg ?? null,
      lastWeightKg: lastWeight?.weightKg ?? null,
      lastWeightAt: lastWeight?.measuredAt ?? null,
      productionCategory: input.productionCategory ?? null
    },
    now,
    standards
  );
  if (estimate != null) {
    return {
      weightKg: estimate,
      estimated: true,
      lastWeighedAt,
      lastWeighingSampleSize
    };
  }

  // Pesée datée dans le futur : on garde la mesure telle quelle.
  if (lastWeight) {
    return {
      weightKg: lastWeight.weightKg,
      estimated: false,
      lastWeighedAt,
      lastWeighingSampleSize
    };
  }

  if (input.penAverageWeightKg != null && input.penAverageWeightKg > 0) {
    return { ...none, weightKg: input.penAverageWeightKg, estimated: true };
  }

  if (input.entryWeightKg != null && input.entryWeightKg > 0) {
    return { ...none, weightKg: input.entryWeightKg, estimated: true };
  }

  return none;
}

export type DetectedBatchWeightSummary = {
  avgWeightKg: number | null;
  /** true si au moins un sujet a un poids estimé. */
  avgWeightEstimated: boolean;
  /** Pesée réelle la plus récente parmi les sujets de la bande. */
  lastWeighedAt: Date | null;
  /** Taille d'échantillon de cette pesée la plus récente (null : individuelle). */
  lastWeighingSampleSize: number | null;
};

export function summarizeDetectedBatchWeight(
  members: DetectedAnimalWeight[]
): DetectedBatchWeightSummary {
  const known = members.filter(
    (m): m is DetectedAnimalWeight & { weightKg: number } => m.weightKg != null
  );
  const avgWeightKg = known.length
    ? Math.round(
        (known.reduce((sum, m) => sum + m.weightKg, 0) / known.length) * 10
      ) / 10
    : null;
  const latest = members.reduce<DetectedAnimalWeight | null>((best, m) => {
    if (!m.lastWeighedAt) {
      return best;
    }
    return !best?.lastWeighedAt || m.lastWeighedAt > best.lastWeighedAt ? m : best;
  }, null);
  return {
    avgWeightKg,
    avgWeightEstimated: known.some((m) => m.estimated),
    lastWeighedAt: latest?.lastWeighedAt ?? null,
    lastWeighingSampleSize: latest?.lastWeighingSampleSize ?? null
  };
}
