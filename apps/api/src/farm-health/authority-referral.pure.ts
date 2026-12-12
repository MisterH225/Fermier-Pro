import { findDisease } from "./disease-catalogue";

/**
 * Code maladie à signaler aux services vétérinaires, ou null.
 * Seules les maladies marquées « déclaration obligatoire » dans le catalogue
 * déclenchent un signalement. Un cas infirmé n'en déclenche jamais.
 */
export function referralDiseaseCode(detail: {
  suspectedDiseaseCode: string | null;
  confirmationStatus: string;
  confirmedDiseaseCode: string | null;
}): string | null {
  if (detail.confirmationStatus === "ruled_out") return null;
  const code =
    detail.confirmationStatus === "confirmed"
      ? (detail.confirmedDiseaseCode ?? detail.suspectedDiseaseCode)
      : detail.suspectedDiseaseCode;
  if (!code) return null;
  return findDisease(code)?.notifiable === true ? code : null;
}

/**
 * Un compte sans département couvre tout le territoire (niveau national),
 * y compris les fermes non rattachées. Un compte départemental ne voit que
 * ses départements.
 */
export function institutionCoversDepartment(
  departmentCodes: string[],
  departmentCode: string | null
): boolean {
  if (departmentCodes.length === 0) return true;
  return departmentCode != null && departmentCodes.includes(departmentCode);
}
