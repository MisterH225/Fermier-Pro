/**
 * Libellé de devise affiché à l'utilisateur.
 *
 * Règle produit : les francs CFA (codes ISO XOF et XAF) s'affichent toujours « FCFA ».
 * Le code ISO (XOF) reste la valeur technique en base et vers GeniusPay — ce module
 * ne sert qu'à l'affichage (écrans, notifications, SMS, e-mails, PDF).
 */

export const FCFA_LABEL = "FCFA";

const CFA_ALIASES = new Set(["XOF", "XAF", "FCFA", "F CFA", "CFA", "F"]);

/** Code ISO ou symbole → libellé affiché (« FCFA » pour XOF/XAF/vide). */
export function currencyDisplayLabel(code?: string | null): string {
  const raw = (code ?? "").replace(/[\s  ]+/g, " ").trim();
  if (!raw) return FCFA_LABEL;
  if (CFA_ALIASES.has(raw.toUpperCase())) return FCFA_LABEL;
  return raw;
}

/** Vrai si le code correspond au franc CFA (XOF/XAF) ou est absent. */
export function isCfaCurrency(code?: string | null): boolean {
  return currencyDisplayLabel(code) === FCFA_LABEL;
}

/**
 * Montant entier + libellé, ex. « 28 000 FCFA ».
 * Séparateur de milliers : espace insécable fine (fr-FR), comme `toLocaleString("fr-FR")`.
 */
export function formatAmountWithCurrency(
  amount: number | string | null | undefined,
  code?: string | null
): string {
  const n = typeof amount === "string" ? Number.parseFloat(amount) : Number(amount ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  return `${Math.round(safe).toLocaleString("fr-FR")} ${currencyDisplayLabel(code)}`;
}

/** Remplace « F CFA » (quel que soit l'espace) par « FCFA » dans un texte déjà formaté. */
export function normalizeFcfaText(text: string): string {
  return text.replace(/F[\s  ]?CFA/g, FCFA_LABEL);
}
