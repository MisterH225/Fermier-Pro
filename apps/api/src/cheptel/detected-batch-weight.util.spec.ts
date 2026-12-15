import {
  resolveDetectedAnimalWeight,
  summarizeDetectedBatchWeight
} from "./detected-batch-weight.util";
import { buildGrowthStandardsFromFarm } from "./growth-estimation.util";

describe("detected-batch-weight.util", () => {
  const standards = buildGrowthStandardsFromFarm({
    gmqRefStarter: 300,
    gmqRefGrowth: 450,
    gmqRefFattening: 650,
    starterMaxAvgWeightKg: 30,
    starterMaxAvgAgeWeeks: 10
  });
  const now = new Date("2026-12-15T10:00:00.000Z");

  it("pesée du jour : poids mesuré, non estimé", () => {
    const measuredAt = new Date("2026-12-15T07:00:00.000Z");
    const w = resolveDetectedAnimalWeight(
      {
        productionCategory: "fattening",
        entryWeightKg: 5.2,
        entryDate: new Date("2026-07-01T00:00:00.000Z"),
        lastWeight: { weightKg: 48, measuredAt }
      },
      now,
      standards
    );
    expect(w).toEqual({
      weightKg: 48,
      estimated: false,
      lastWeighedAt: measuredAt,
      lastWeighingSampleSize: null
    });
  });

  it("projette depuis la dernière pesée réelle avec le GMQ du poids", () => {
    const measuredAt = new Date("2026-12-05T00:00:00.000Z");
    const w = resolveDetectedAnimalWeight(
      {
        productionCategory: "fattening",
        entryWeightKg: 5.2,
        entryDate: new Date("2026-07-01T00:00:00.000Z"),
        lastWeight: { weightKg: 50, measuredAt }
      },
      now,
      standards
    );
    // 50 kg = croissance (< 60 kg) : 10 jours à 450 g/j, même si bande « engraissement ».
    expect(w.estimated).toBe(true);
    expect(w.lastWeighedAt).toEqual(measuredAt);
    expect(w.weightKg).toBeCloseTo(54.5, 1);
  });

  it("bande « Eng » à 5,2 kg : GMQ des porcelets, pas 650 g/j", () => {
    const w = resolveDetectedAnimalWeight(
      {
        productionCategory: "fattening",
        entryWeightKg: 5.2,
        entryDate: new Date("2026-12-05T00:00:00.000Z"),
        lastWeight: null
      },
      now,
      standards
    );
    // 10 jours : < 7 kg → sous-mère (255 g/j) puis transition, très loin de 650 g/j.
    expect(w.weightKg!).toBeLessThan(5.2 + 6.5);
    expect(w.weightKg!).toBeGreaterThan(5.2);
  });

  it("moyenne d'échantillon : point de départ, taille d'échantillon gardée", () => {
    const measuredAt = new Date("2026-12-08T00:00:00.000Z");
    const w = resolveDetectedAnimalWeight(
      {
        productionCategory: "fattening",
        lastWeight: { weightKg: 70, measuredAt, sampleSize: 4 }
      },
      now,
      standards
    );
    // 70 kg = engraissement : 7 jours à 650 g/j.
    expect(w.weightKg!).toBeGreaterThanOrEqual(74.5);
    expect(w.weightKg!).toBeLessThanOrEqual(74.6);
    expect(w.estimated).toBe(true);
    expect(w.lastWeighedAt).toEqual(measuredAt);
    expect(w.lastWeighingSampleSize).toBe(4);
  });

  it("sans pesée : projette depuis le poids d'entrée au lieu de le figer", () => {
    const w = resolveDetectedAnimalWeight(
      {
        productionCategory: "starter",
        ageWeeksAtEntry: 4,
        entryWeightKg: 5.2,
        entryDate: new Date("2026-11-15T00:00:00.000Z"),
        lastWeight: null
      },
      now,
      standards
    );
    expect(w.estimated).toBe(true);
    expect(w.lastWeighedAt).toBeNull();
    expect(w.weightKg).not.toBeNull();
    expect(w.weightKg!).toBeGreaterThan(5.2);
  });

  it("dernier recours : poids moyen de la loge, marqué estimé", () => {
    const w = resolveDetectedAnimalWeight(
      { productionCategory: "fattening", lastWeight: null, penAverageWeightKg: 42 },
      now,
      standards
    );
    expect(w).toEqual({
      weightKg: 42,
      estimated: true,
      lastWeighedAt: null,
      lastWeighingSampleSize: null
    });
  });

  it("aucune donnée : poids inconnu", () => {
    const w = resolveDetectedAnimalWeight(
      { productionCategory: "fattening", lastWeight: null },
      now,
      standards
    );
    expect(w).toEqual({
      weightKg: null,
      estimated: false,
      lastWeighedAt: null,
      lastWeighingSampleSize: null
    });
  });

  it("résumé de bande : moyenne, drapeau estimé, pesée la plus récente", () => {
    const older = new Date("2026-11-01T00:00:00.000Z");
    const newer = new Date("2026-12-01T00:00:00.000Z");
    const summary = summarizeDetectedBatchWeight([
      { weightKg: 40, estimated: true, lastWeighedAt: older, lastWeighingSampleSize: null },
      { weightKg: 45, estimated: false, lastWeighedAt: newer, lastWeighingSampleSize: 3 },
      { weightKg: null, estimated: false, lastWeighedAt: null, lastWeighingSampleSize: null }
    ]);
    expect(summary).toEqual({
      avgWeightKg: 42.5,
      avgWeightEstimated: true,
      lastWeighedAt: newer,
      lastWeighingSampleSize: 3
    });
  });

  it("résumé de bande sans poids connu", () => {
    expect(
      summarizeDetectedBatchWeight([
        {
          weightKg: null,
          estimated: false,
          lastWeighedAt: null,
          lastWeighingSampleSize: null
        }
      ])
    ).toEqual({
      avgWeightKg: null,
      avgWeightEstimated: false,
      lastWeighedAt: null,
      lastWeighingSampleSize: null
    });
  });
});
