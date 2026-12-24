import { amber, blue, green, rose, teal, violet, type Ramp } from "./palette";

/**
 * Tons des tuiles « chiffre clé » (cheptel, gestation, santé, finance, rentabilité).
 * Six tons harmonisés, même saturation : fond très clair, valeur foncée du même ton,
 * repère et mini-graphe en ton moyen. Pas de bleu sombre ni d'orange clair.
 */
export type KpiTone = "green" | "teal" | "sky" | "violet" | "rose" | "gold";

export type KpiToneColors = {
  /** Fond de la tuile. */
  surface: string;
  /** Bordure fine de la tuile. */
  border: string;
  /** Valeur (chiffre). */
  value: string;
  /** Point à côté du libellé, trait principal du mini-graphe. */
  mark: string;
  /** Part secondaire du mini-graphe (anneau, barres de fond). */
  markSoft: string;
};

function fromRamp(r: Ramp, value: keyof Ramp = 700): KpiToneColors {
  return { surface: r[50], border: r[100], value: r[value], mark: r[500], markSoft: r[200] };
}

export const kpiTones: Record<KpiTone, KpiToneColors> = {
  green: fromRamp(green),
  teal: fromRamp(teal),
  sky: fromRamp(blue, 600),
  violet: fromRamp(violet),
  rose: fromRamp(rose),
  gold: { ...fromRamp(amber, 800), mark: amber[500] }
};
