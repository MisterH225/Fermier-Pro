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
    expect(w).toEqual({ weightKg: 48, estimated: false, lastWeighedAt: measuredAt });
  });

  it("projette depuis la dernière pesée réelle avec le GMQ du stade", () => {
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
    // 10 jours à 650 g/j depuis 50 kg.
    expect(w.estimated).toBe(true);
    expect(w.lastWeighedAt).toEqual(measuredAt);
    expect(w.weightKg).toBeCloseTo(56.5, 1);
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
    expect(w).toEqual({ weightKg: 42, estimated: true, lastWeighedAt: null });
  });

  it("aucune donnée : poids inconnu", () => {
    const w = resolveDetectedAnimalWeight(
      { productionCategory: "fattening", lastWeight: null },
      now,
      standards
    );
    expect(w).toEqual({ weightKg: null, estimated: false, lastWeighedAt: null });
  });

  it("résumé de bande : moyenne, drapeau estimé, pesée la plus récente", () => {
    const older = new Date("2026-11-01T00:00:00.000Z");
    const newer = new Date("2026-12-01T00:00:00.000Z");
    const summary = summarizeDetectedBatchWeight([
      { weightKg: 40, estimated: true, lastWeighedAt: older },
      { weightKg: 45, estimated: false, lastWeighedAt: newer },
      { weightKg: null, estimated: false, lastWeighedAt: null }
    ]);
    expect(summary).toEqual({
      avgWeightKg: 42.5,
      avgWeightEstimated: true,
      lastWeighedAt: newer
    });
  });

  it("résumé de bande sans poids connu", () => {
    expect(
      summarizeDetectedBatchWeight([
        { weightKg: null, estimated: false, lastWeighedAt: null }
      ])
    ).toEqual({ avgWeightKg: null, avgWeightEstimated: false, lastWeighedAt: null });
  });
});
