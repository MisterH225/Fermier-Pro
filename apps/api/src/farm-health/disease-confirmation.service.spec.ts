import { DiseaseConfirmationStatus } from "@prisma/client";
import {
  canFarmVetConfirm,
  confirmationData
} from "./disease-confirmation.service";

describe("disease-confirmation", () => {
  it("n'autorise qu'un vétérinaire vérifié membre de la ferme", () => {
    expect(canFarmVetConfirm({ isVetMember: true, vetVerified: true })).toBe(true);
    expect(canFarmVetConfirm({ isVetMember: true, vetVerified: false })).toBe(false);
    expect(canFarmVetConfirm({ isVetMember: false, vetVerified: true })).toBe(false);
  });

  it("enregistre la maladie retenue quand le cas est confirmé", () => {
    const now = new Date("2026-12-12T10:00:00Z");
    expect(
      confirmationData(
        { decision: "confirmed", diseaseCode: "african_swine_fever", note: " PCR positive " },
        "vet-1",
        "farm_vet",
        now
      )
    ).toEqual({
      confirmationStatus: DiseaseConfirmationStatus.confirmed,
      confirmedDiseaseCode: "african_swine_fever",
      confirmedAt: now,
      confirmedByUserId: "vet-1",
      confirmationSource: "farm_vet",
      confirmationNote: "PCR positive"
    });
  });

  it("efface la maladie retenue quand le cas est infirmé", () => {
    const data = confirmationData(
      { decision: "ruled_out", diseaseCode: "african_swine_fever" },
      "admin-1",
      "admin"
    );
    expect(data.confirmationStatus).toBe(DiseaseConfirmationStatus.ruled_out);
    expect(data.confirmedDiseaseCode).toBeNull();
    expect(data.confirmationNote).toBeNull();
  });
});
