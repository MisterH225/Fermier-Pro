import {
  buildSampleWeighingAlert,
  findSampleWeighingDueGroups,
  SAMPLE_WEIGHING_RULE_KEY,
  type SampleWeighingAnimal
} from "./sample-weighing.rules";

const now = new Date("2026-12-16T08:00:00.000Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

function pig(p: Partial<SampleWeighingAnimal> & { id: string }): SampleWeighingAnimal {
  return {
    productionCategory: "fattening",
    birthDate: new Date("2026-04-10T00:00:00.000Z"),
    entryDate: null,
    createdAt: daysAgo(120),
    lastWeighedAt: null,
    batch: null,
    ...p
  };
}

describe("sample-weighing.rules", () => {
  it("bande détectée jamais pesée et arrivée il y a longtemps : due", () => {
    const due = findSampleWeighingDueGroups(
      [pig({ id: "a" }), pig({ id: "b" })],
      now,
      30
    );
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ name: "Bande Eng-Avr/2026", headcount: 2 });
  });

  it("une pesée de moins de 30 jours sur un sujet suffit pour la bande", () => {
    const due = findSampleWeighingDueGroups(
      [pig({ id: "a", lastWeighedAt: daysAgo(10) }), pig({ id: "b" })],
      now,
      30
    );
    expect(due).toHaveLength(0);
  });

  it("arrivée récente sans pesée : pas encore de rappel", () => {
    const due = findSampleWeighingDueGroups(
      [
        pig({ id: "a", entryDate: daysAgo(5) }),
        pig({ id: "b", entryDate: daysAgo(5) })
      ],
      now,
      30
    );
    expect(due).toHaveLength(0);
  });

  it("bande confirmée : la pesée de bande compte", () => {
    const batch = { id: "B1", name: "Lot A", lastWeighedAt: daysAgo(40) };
    expect(findSampleWeighingDueGroups([pig({ id: "a", batch })], now, 30)).toHaveLength(1);
    expect(
      findSampleWeighingDueGroups(
        [pig({ id: "a", batch: { ...batch, lastWeighedAt: daysAgo(3) } })],
        now,
        30
      )
    ).toHaveLength(0);
  });

  it("bande détectée d'un seul sujet ignorée ; rappel désactivé à 0", () => {
    expect(findSampleWeighingDueGroups([pig({ id: "a" })], now, 30)).toHaveLength(0);
    expect(
      findSampleWeighingDueGroups([pig({ id: "a" }), pig({ id: "b" })], now, 0)
    ).toHaveLength(0);
  });

  it("une seule alerte pour toute la ferme", () => {
    const alert = buildSampleWeighingAlert(
      "farm1",
      [1, 2, 3, 4].map((i) => ({
        key: `k${i}`,
        name: `Bande ${i}`,
        headcount: 5,
        lastWeighedAt: null
      })),
      30
    );
    expect(alert?.ruleKey).toBe(SAMPLE_WEIGHING_RULE_KEY);
    expect(alert?.message).toContain("4 bandes");
    expect(alert?.message).toContain("et 1 autre(s)");
    expect(alert?.action?.params).toMatchObject({ farmId: "farm1", initialTab: "weight" });
    expect(buildSampleWeighingAlert("farm1", [], 30)).toBeNull();
  });
});
