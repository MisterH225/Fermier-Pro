import {
  HEALTH_MAP_STALE_ACTIVE_DAYS,
  affectedFarmsPer100,
  matchesDiseaseFilter,
  granularityForAggregatedView,
  isCountedAsActive,
  isStaleActive,
  selectAlertCandidates,
  staleActiveCutoff
} from "./health-map-rules";

describe("health-map-rules", () => {
  describe("granularityForAggregatedView", () => {
    it("garde département et pays", () => {
      expect(granularityForAggregatedView("department")).toBe("department");
      expect(granularityForAggregatedView("country")).toBe("country");
    });

    it("remonte secteur et ville au département", () => {
      expect(granularityForAggregatedView("sector")).toBe("department");
      expect(granularityForAggregatedView("city")).toBe("department");
    });
  });

  describe("suspicions actives périmées", () => {
    const now = new Date("2026-12-12T12:00:00.000Z");
    const cutoff = staleActiveCutoff(now);

    it("place la coupure à 60 jours", () => {
      expect(HEALTH_MAP_STALE_ACTIVE_DAYS).toBe(60);
      expect(cutoff.toISOString()).toBe("2026-10-13T12:00:00.000Z");
    });

    it("compte une suspicion active récente", () => {
      const recent = new Date("2026-12-01T00:00:00.000Z");
      expect(isCountedAsActive(true, recent, cutoff)).toBe(true);
      expect(isStaleActive(true, recent, cutoff)).toBe(false);
    });

    it("ne compte plus une suspicion jamais close depuis septembre", () => {
      const old = new Date("2026-09-10T21:51:57.000Z");
      expect(isCountedAsActive(true, old, cutoff)).toBe(false);
      expect(isStaleActive(true, old, cutoff)).toBe(true);
    });

    it("ignore les cas clos", () => {
      const old = new Date("2026-09-10T00:00:00.000Z");
      expect(isCountedAsActive(false, old, cutoff)).toBe(false);
      expect(isStaleActive(false, old, cutoff)).toBe(false);
    });
  });

  describe("selectAlertCandidates", () => {
    const settings = { alertCaseThreshold: 5, alertPeriodDays: 30 };
    const base = {
      label: "Anyama",
      level: "department" as const,
      topDiseases: [{ name: "PPA", count: 6 }]
    };

    it("une seule ferme avec 6 animaux malades ne déclenche rien", () => {
      const out = selectAlertCandidates(
        [{ ...base, id: "department:A", farmsInAlertWindow: 1, casesInAlertWindow: 6 }],
        settings
      );
      expect(out).toEqual([]);
    });

    it("5 fermes distinctes donnent un candidat à examiner", () => {
      const out = selectAlertCandidates(
        [{ ...base, id: "department:A", farmsInAlertWindow: 5, casesInAlertWindow: 7 }],
        settings
      );
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({
        id: "department:A",
        threshold: 5,
        alertPeriodDays: 30
      });
    });

    it("seuil désactivé : aucun candidat", () => {
      const out = selectAlertCandidates(
        [{ ...base, id: "department:A", farmsInAlertWindow: 50, casesInAlertWindow: 50 }],
        { alertCaseThreshold: 0, alertPeriodDays: 30 }
      );
      expect(out).toEqual([]);
    });

    it("ignore l'échelle pays", () => {
      const out = selectAlertCandidates(
        [
          {
            ...base,
            id: "country:ci",
            level: "country",
            farmsInAlertWindow: 9,
            casesInAlertWindow: 9
          }
        ],
        settings
      );
      expect(out).toEqual([]);
    });
  });
});

describe("health-map-rules — taux et filtre maladie", () => {
  it("calcule les fermes touchées pour 100 fermes suivies", () => {
    expect(affectedFarmsPer100(3, 40)).toBe(7.5);
    expect(affectedFarmsPer100(1, 3)).toBe(33.3);
  });

  it("renvoie null sans ferme suivie", () => {
    expect(affectedFarmsPer100(2, 0)).toBeNull();
  });

  it("filtre par code catalogue, suspecté ou confirmé", () => {
    expect(
      matchesDiseaseFilter(
        { suspectedDiseaseCode: "african_swine_fever" },
        "african_swine_fever",
        null
      )
    ).toBe(true);
    expect(
      matchesDiseaseFilter(
        { suspectedDiseaseCode: "coccidiosis", confirmedDiseaseCode: "african_swine_fever" },
        "african_swine_fever",
        null
      )
    ).toBe(true);
    expect(
      matchesDiseaseFilter({ diagnosis: "PPA" }, "african_swine_fever", null)
    ).toBe(false);
  });

  it("filtre par libellé libre normalisé", () => {
    expect(matchesDiseaseFilter({ diagnosis: "Pésté " }, "peste", "peste")).toBe(true);
    expect(matchesDiseaseFilter({ diagnosis: "Rouget" }, "peste", "peste")).toBe(false);
  });
});
