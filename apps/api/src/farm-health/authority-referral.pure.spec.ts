import {
  institutionCoversDepartment,
  referralDiseaseCode
} from "./authority-referral.pure";

describe("referralDiseaseCode", () => {
  it("signale une suspicion de maladie à déclaration obligatoire", () => {
    expect(
      referralDiseaseCode({
        suspectedDiseaseCode: "african_swine_fever",
        confirmationStatus: "suspected",
        confirmedDiseaseCode: null
      })
    ).toBe("african_swine_fever");
  });

  it("ignore une maladie non réglementée", () => {
    expect(
      referralDiseaseCode({
        suspectedDiseaseCode: "swine_erysipelas",
        confirmationStatus: "suspected",
        confirmedDiseaseCode: null
      })
    ).toBeNull();
  });

  it("ne signale jamais un cas infirmé", () => {
    expect(
      referralDiseaseCode({
        suspectedDiseaseCode: "african_swine_fever",
        confirmationStatus: "ruled_out",
        confirmedDiseaseCode: null
      })
    ).toBeNull();
  });

  it("retient le diagnostic confirmé plutôt que la suspicion", () => {
    expect(
      referralDiseaseCode({
        suspectedDiseaseCode: "swine_erysipelas",
        confirmationStatus: "confirmed",
        confirmedDiseaseCode: "african_swine_fever"
      })
    ).toBe("african_swine_fever");
    expect(
      referralDiseaseCode({
        suspectedDiseaseCode: "african_swine_fever",
        confirmationStatus: "confirmed",
        confirmedDiseaseCode: "swine_erysipelas"
      })
    ).toBeNull();
  });

  it("renvoie null sans code ou avec un code inconnu", () => {
    expect(
      referralDiseaseCode({
        suspectedDiseaseCode: null,
        confirmationStatus: "suspected",
        confirmedDiseaseCode: null
      })
    ).toBeNull();
    expect(
      referralDiseaseCode({
        suspectedDiseaseCode: "inconnue",
        confirmationStatus: "suspected",
        confirmedDiseaseCode: null
      })
    ).toBeNull();
  });
});

describe("institutionCoversDepartment", () => {
  it("un compte national couvre tout, fermes non rattachées comprises", () => {
    expect(institutionCoversDepartment([], "CI-AB")).toBe(true);
    expect(institutionCoversDepartment([], null)).toBe(true);
  });

  it("un compte départemental ne couvre que ses départements", () => {
    expect(institutionCoversDepartment(["CI-AB"], "CI-AB")).toBe(true);
    expect(institutionCoversDepartment(["CI-AB"], "CI-BK")).toBe(false);
    expect(institutionCoversDepartment(["CI-AB"], null)).toBe(false);
  });
});
