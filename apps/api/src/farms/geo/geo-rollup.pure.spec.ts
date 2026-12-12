import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point as turfPoint } from "@turf/helpers";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  collectLocalityCandidates,
  levenshtein,
  normalizeLocalityName,
  pickFarmGeoSource,
  decideFarmDepartment,
  farmGeoReviewReasons,
  preferDepartmentForLocality,
  resolveDepartmentFromLocalityMemory,
  rollupChainMemory
} from "./geo-rollup.pure";

function loadGeo() {
  const p = path.join(__dirname, "data", "ci-departments.geo.json");
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")) as {
    features: Array<{
      properties: { departmentCode: string };
      geometry: unknown;
    }>;
  };
}

function departmentAt(lat: number, lng: number): string | null {
  const fc = loadGeo();
  if (!fc) return null;
  const pt = turfPoint([lng, lat]);
  for (const f of fc.features) {
    try {
      if (booleanPointInPolygon(pt, f as never)) {
        return f.properties.departmentCode;
      }
    } catch {
      /* skip */
    }
  }
  return null;
}

describe("normalizeLocalityName", () => {
  it("normalise accents, casse et espaces", () => {
    expect(normalizeLocalityName("Bingerville")).toBe("bingerville");
    expect(normalizeLocalityName("BINGERVILLE")).toBe("bingerville");
    expect(normalizeLocalityName("  Bingerville  ")).toBe("bingerville");
    expect(normalizeLocalityName("Ferkessédougou")).toBe("ferkessedougou");
  });
});

describe("levenshtein / fuzzy locality", () => {
  const localities = [
    { nameNormalized: "bingerville", departmentCode: "CI-BG" },
    { nameNormalized: "bouake", departmentCode: "CI-BK" },
    { nameNormalized: "korhogo", departmentCode: "CI-KO" },
    { nameNormalized: "abidjan", departmentCode: "CI-AB" }
  ];

  it("correspondance exacte", () => {
    expect(resolveDepartmentFromLocalityMemory("Bingerville", localities)).toEqual(
      { departmentCode: "CI-BG", confidence: "exact" }
    );
  });

  it("correspondance floue (typo distance ≤ 2)", () => {
    // bingervile → bingerville (1 insert)
    expect(resolveDepartmentFromLocalityMemory("bingervile", localities)).toEqual(
      { departmentCode: "CI-BG", confidence: "fuzzy" }
    );
  });

  it("ambiguïté fuzzy → null", () => {
    const ambiguous = [
      { nameNormalized: "aboisso", departmentCode: "CI-DEP-A" },
      { nameNormalized: "aboissa", departmentCode: "CI-DEP-B" }
    ];
    // "aboisse" is distance 1 from both? aboisso=1 (o→e), aboissa=1 (a→e)
    expect(resolveDepartmentFromLocalityMemory("aboisse", ambiguous)).toBeNull();
  });
});

describe("pickFarmGeoSource priorité GPS", () => {
  it("préfère GPS quand les deux existent", () => {
    expect(
      pickFarmGeoSource({
        hasCoords: true,
        gpsDepartment: "CI-AB",
        localityDepartment: "CI-BK"
      })
    ).toEqual({ departmentCode: "CI-AB", source: "gps" });
  });

  it("fallback localité sans coords", () => {
    expect(
      pickFarmGeoSource({
        hasCoords: false,
        gpsDepartment: null,
        localityDepartment: "CI-BG"
      })
    ).toEqual({ departmentCode: "CI-BG", source: "locality" });
  });
});

describe("collectLocalityCandidates", () => {
  it("priorise ville puis secteur puis segments d'adresse", () => {
    expect(
      collectLocalityCandidates({
        locationCity: "Abidjan",
        locationSector: "Cocody",
        address: "Rue 12, Bingerville, Côte d'Ivoire"
      })
    ).toEqual(["Abidjan", "Cocody", "Rue 12", "Bingerville"]);
  });

  it("découpe les adresses multi-mots (Bonoua Yaou)", () => {
    expect(
      collectLocalityCandidates({
        address: "Bonoua Yaou"
      })
    ).toEqual(["Bonoua Yaou", "Bonoua", "Yaou"]);
  });

  it("ignore les labels GPS et le pays", () => {
    expect(
      collectLocalityCandidates({
        locationCity: "5.34567, -3.98765",
        address: "Côte d'Ivoire"
      })
    ).toEqual([]);
  });
});

describe("preferDepartmentForLocality", () => {
  it("préfère le département homonyme", () => {
    expect(
      preferDepartmentForLocality(
        "Anyama",
        ["CI-AB", "CI-DEP-ANYAMA"],
        [
          { code: "CI-AB", name: "Abidjan" },
          { code: "CI-DEP-ANYAMA", name: "Anyama" }
        ]
      )
    ).toBe("CI-DEP-ANYAMA");
  });

  it("reste null si aucune homonymie", () => {
    expect(
      preferDepartmentForLocality(
        "Bonoua",
        ["CI-DEP-GRANDLAH", "CI-DEP-GRANDBAS"],
        [
          { code: "CI-DEP-GRANDLAH", name: "Grand-Lahou" },
          { code: "CI-DEP-GRANDBAS", name: "Grand-Bassam" }
        ]
      )
    ).toBeNull();
  });
});

describe("rollup département→région→district", () => {
  const regions = [
    {
      code: "CI-D-VB",
      name: "Vallée du Bandama",
      level: "district" as const,
      parentCode: null
    },
    {
      code: "CI-R-GB",
      name: "Gbêkê",
      level: "region" as const,
      parentCode: "CI-D-VB"
    },
    {
      code: "CI-BK",
      name: "Bouaké",
      level: "department" as const,
      parentCode: "CI-R-GB"
    }
  ];

  it("remonte la chaîne", () => {
    const chain = rollupChainMemory("CI-BK", regions);
    expect(chain.department?.name).toBe("Bouaké");
    expect(chain.region?.name).toBe("Gbêkê");
    expect(chain.district?.name).toBe("Vallée du Bandama");
  });
});

describe("point-dans-polygone (GeoJSON CI)", () => {
  const geo = loadGeo();
  const maybe = geo ? it : it.skip;

  maybe("Abidjan centre → département Abidjan", () => {
    const code = departmentAt(5.36, -4.0083);
    expect(code).toBeTruthy();
    expect(code === "CI-AB" || code?.includes("ABIDJAN") || code === "CI-AB").toBe(
      true
    );
    // code généré CI-AB
    expect(code).toBe("CI-AB");
  });

  maybe("Bouaké → CI-BK", () => {
    expect(departmentAt(7.69, -5.03)).toBe("CI-BK");
  });

  maybe("Korhogo → CI-KO", () => {
    expect(departmentAt(9.46, -5.63)).toBe("CI-KO");
  });
});

describe("levenshtein unit", () => {
  it("distance de base", () => {
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(levenshtein("bingerville", "bingervile")).toBe(1);
  });
});

describe("decideFarmDepartment", () => {
  it("point dans un polygone : le point l'emporte, conflit signalé si la commune diffère", () => {
    const d = decideFarmDepartment({
      gps: { departmentCode: "CI-AB", method: "polygon" },
      stated: { departmentCode: "CI-BG", confidence: "exact" }
    });
    expect(d).toEqual({
      departmentCode: "CI-AB",
      source: "gps",
      method: "polygon",
      statedDepartmentCode: "CI-BG",
      conflict: true
    });
  });

  it("point et commune d'accord : pas de conflit", () => {
    const d = decideFarmDepartment({
      gps: { departmentCode: "CI-BG", method: "polygon" },
      stated: { departmentCode: "CI-BG", confidence: "exact" }
    });
    expect(d.conflict).toBe(false);
    expect(d.departmentCode).toBe("CI-BG");
  });

  it("point hors polygone : la commune saisie l'emporte sur la localité la plus proche", () => {
    const d = decideFarmDepartment({
      gps: { departmentCode: "CI-DEP-ADZOPE", method: "nearest_locality" },
      stated: { departmentCode: "CI-DEP-AKOUPE", confidence: "fuzzy" }
    });
    expect(d.departmentCode).toBe("CI-DEP-AKOUPE");
    expect(d.source).toBe("locality");
    expect(d.method).toBe("locality_fuzzy");
    expect(d.conflict).toBe(true);
  });

  it("point hors polygone sans commune reconnue : localité la plus proche, marquée approximative", () => {
    const d = decideFarmDepartment({
      gps: { departmentCode: "CI-DEP-ADZOPE", method: "nearest_locality" },
      stated: null
    });
    expect(d).toMatchObject({
      departmentCode: "CI-DEP-ADZOPE",
      source: "gps",
      method: "nearest_locality",
      conflict: false
    });
  });

  it("ni point ni commune : non rattachée", () => {
    expect(decideFarmDepartment({ gps: null, stated: null })).toEqual({
      departmentCode: null,
      source: "unresolved",
      method: null,
      statedDepartmentCode: null,
      conflict: false
    });
  });
});

describe("farmGeoReviewReasons", () => {
  it("une ferme corrigée à la main ne revient jamais en vérification", () => {
    expect(
      farmGeoReviewReasons({
        geoResolutionSource: "manual",
        geoMatchMethod: "manual",
        geoConflict: true
      })
    ).toEqual([]);
  });

  it("liste conflit et rattachement approximatif", () => {
    expect(
      farmGeoReviewReasons({
        geoResolutionSource: "gps",
        geoMatchMethod: "nearest_locality",
        geoConflict: true
      })
    ).toEqual(["conflict", "approximate_point"]);
    expect(
      farmGeoReviewReasons({
        geoResolutionSource: "unresolved",
        geoMatchMethod: null,
        geoConflict: false
      })
    ).toEqual(["unresolved"]);
  });
});
