/**
 * Libellé de devise affiché dans l'admin.
 * Même règle que `currencyDisplayLabel` de @fermier/types (mobile + API) :
 * franc CFA (XOF/XAF, vide) → « FCFA ». Le code ISO reste la valeur technique en base.
 */
export const FCFA_LABEL = "FCFA";

const CFA_ALIASES = new Set(["XOF", "XAF", "FCFA", "F CFA", "CFA", "F"]);

export function currencyDisplayLabel(code?: string | null): string {
  const raw = (code ?? "").replace(/[\s  ]+/g, " ").trim();
  if (!raw) return FCFA_LABEL;
  if (CFA_ALIASES.has(raw.toUpperCase())) return FCFA_LABEL;
  return raw;
}
