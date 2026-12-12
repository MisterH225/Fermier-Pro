import {
  DISEASE_CATALOGUE,
  diseaseDisplayLabel,
  isKnownDiseaseCode
} from "./disease-catalogue";

describe("disease-catalogue", () => {
  it("a des codes uniques", () => {
    const codes = DISEASE_CATALOGUE.map((d) => d.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("reconnaît un code du catalogue et rejette le reste", () => {
    expect(isKnownDiseaseCode("african_swine_fever")).toBe(true);
    expect(isKnownDiseaseCode("PPA")).toBe(false);
    expect(isKnownDiseaseCode(undefined)).toBe(false);
  });

  it("préfère la maladie confirmée à la suspicion", () => {
    expect(
      diseaseDisplayLabel({
        confirmationStatus: "confirmed",
        confirmedDiseaseCode: "swine_erysipelas",
        suspectedDiseaseCode: "african_swine_fever"
      })
    ).toBe("Rouget du porc");
  });

  it("ignore un code confirmé tant que le cas n'est pas confirmé", () => {
    expect(
      diseaseDisplayLabel({
        confirmationStatus: "suspected",
        confirmedDiseaseCode: "swine_erysipelas",
        suspectedDiseaseCode: "african_swine_fever"
      })
    ).toBe("Peste porcine africaine (PPA)");
  });

  it("retombe sur le texte libre puis sur « Non précisé »", () => {
    expect(diseaseDisplayLabel({ diagnosis: " toux " })).toBe("toux");
    expect(diseaseDisplayLabel({})).toBe("Non précisé");
    expect(diseaseDisplayLabel({}, "en")).toBe("Unspecified");
  });
});
