/**
 * Catalogue fermé des maladies proposées à l'éleveur (suspicion) et au
 * vétérinaire (confirmation). Remplace le diagnostic en texte libre pour la
 * carte sanitaire : un même code = une même maladie, quelle que soit
 * l'orthographe saisie.
 *
 * `notifiable` : maladie listée par l'OMSA (déclaration obligatoire en règle
 * générale). Liste À VALIDER avec le MIRAH avant tout usage institutionnel.
 */
export type DiseaseCatalogueEntry = {
  code: string;
  labelFr: string;
  labelEn: string;
  species: Array<"pig" | "poultry" | "ruminant" | "all">;
  notifiable: boolean;
};

export const DISEASE_CATALOGUE: readonly DiseaseCatalogueEntry[] = [
  { code: "african_swine_fever", labelFr: "Peste porcine africaine (PPA)", labelEn: "African swine fever", species: ["pig"], notifiable: true },
  { code: "classical_swine_fever", labelFr: "Peste porcine classique", labelEn: "Classical swine fever", species: ["pig"], notifiable: true },
  { code: "foot_and_mouth", labelFr: "Fièvre aphteuse", labelEn: "Foot-and-mouth disease", species: ["pig", "ruminant"], notifiable: true },
  { code: "prrs", labelFr: "SDRP (syndrome dysgénésique et respiratoire porcin)", labelEn: "PRRS", species: ["pig"], notifiable: true },
  { code: "swine_influenza", labelFr: "Grippe porcine", labelEn: "Swine influenza", species: ["pig"], notifiable: false },
  { code: "swine_erysipelas", labelFr: "Rouget du porc", labelEn: "Swine erysipelas", species: ["pig"], notifiable: false },
  { code: "pasteurellosis", labelFr: "Pasteurellose", labelEn: "Pasteurellosis", species: ["all"], notifiable: false },
  { code: "enzootic_pneumonia", labelFr: "Pneumonie enzootique (mycoplasme)", labelEn: "Enzootic pneumonia", species: ["pig"], notifiable: false },
  { code: "streptococcosis", labelFr: "Streptococcose", labelEn: "Streptococcosis", species: ["pig"], notifiable: false },
  { code: "colibacillosis", labelFr: "Colibacillose (diarrhée)", labelEn: "Colibacillosis", species: ["all"], notifiable: false },
  { code: "salmonellosis", labelFr: "Salmonellose", labelEn: "Salmonellosis", species: ["all"], notifiable: false },
  { code: "coccidiosis", labelFr: "Coccidiose", labelEn: "Coccidiosis", species: ["all"], notifiable: false },
  { code: "internal_parasites", labelFr: "Parasitose interne", labelEn: "Internal parasites", species: ["all"], notifiable: false },
  { code: "mange", labelFr: "Gale", labelEn: "Mange", species: ["all"], notifiable: false },
  { code: "newcastle", labelFr: "Maladie de Newcastle", labelEn: "Newcastle disease", species: ["poultry"], notifiable: true },
  { code: "avian_influenza", labelFr: "Influenza aviaire", labelEn: "Avian influenza", species: ["poultry"], notifiable: true },
  { code: "peste_petits_ruminants", labelFr: "Peste des petits ruminants", labelEn: "Peste des petits ruminants", species: ["ruminant"], notifiable: true },
  { code: "anthrax", labelFr: "Charbon bactéridien", labelEn: "Anthrax", species: ["all"], notifiable: true },
  { code: "rabies", labelFr: "Rage", labelEn: "Rabies", species: ["all"], notifiable: true },
  { code: "other", labelFr: "Autre maladie", labelEn: "Other disease", species: ["all"], notifiable: false }
] as const;

export const DISEASE_CODES: readonly string[] = DISEASE_CATALOGUE.map((d) => d.code);

const BY_CODE = new Map(DISEASE_CATALOGUE.map((d) => [d.code, d]));

export function findDisease(code: string | null | undefined): DiseaseCatalogueEntry | null {
  if (!code) {
    return null;
  }
  return BY_CODE.get(code) ?? null;
}

export function isKnownDiseaseCode(code: unknown): code is string {
  return typeof code === "string" && BY_CODE.has(code);
}

export type DiseaseLabelInput = {
  confirmationStatus?: string | null;
  confirmedDiseaseCode?: string | null;
  suspectedDiseaseCode?: string | null;
  diagnosis?: string | null;
};

/**
 * Libellé à afficher sur la carte : maladie confirmée, sinon suspectée (code
 * catalogue), sinon texte libre historique, sinon « Non précisé ».
 */
export function diseaseDisplayLabel(
  input: DiseaseLabelInput,
  locale: "fr" | "en" = "fr"
): string {
  const pick = (code: string | null | undefined) => {
    const entry = findDisease(code);
    return entry ? (locale === "en" ? entry.labelEn : entry.labelFr) : null;
  };
  if (input.confirmationStatus === "confirmed") {
    const confirmed = pick(input.confirmedDiseaseCode);
    if (confirmed) {
      return confirmed;
    }
  }
  const suspected = pick(input.suspectedDiseaseCode);
  if (suspected) {
    return suspected;
  }
  const free = input.diagnosis?.trim();
  if (free) {
    return free;
  }
  return locale === "en" ? "Unspecified" : "Non précisé";
}
