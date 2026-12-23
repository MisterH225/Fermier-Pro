/** Formatage monétaire partagé (finance ferme + marketplace). */

import { currencyDisplayLabel, formatAmountWithCurrency, isCfaCurrency } from "@fermier/types";

export { currencyDisplayLabel };

/**
 * Montant formaté pour l'affichage.
 * Franc CFA (XOF/XAF) ou code absent/invalide → toujours « 28 000 FCFA »,
 * quel que soit le symbole saisi dans les réglages. Autres devises → format Intl fr-FR.
 */
export function formatFarmMoney(
  amount: string | number,
  currencyCode: string,
  currencySymbol?: string
): string {
  const n = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (!Number.isFinite(n)) {
    return String(amount);
  }
  const code = currencyCode?.trim();
  if (!code || code.length !== 3 || isCfaCurrency(code)) {
    return formatAmountWithCurrency(n, "XOF");
  }
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0
    }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString("fr-FR")} ${currencySymbol ?? code}`;
  }
}

export function formatMarketMoney(n: number, currency: string): string {
  return formatFarmMoney(n, currency);
}

export function formatPricePerKg(
  amount: number,
  currencyCode: string,
  currencySymbol?: string
): string {
  return `${formatFarmMoney(amount, currencyCode, currencySymbol)}/kg`;
}

/**
 * Montant court pour les chiffres clés (tuiles, graphiques) :
 * à partir d'un million, « 1,25 M FCFA » ; à partir d'un milliard, « 2,4 Md FCFA ».
 * En dessous, montant complet (« 850 000 FCFA »), comme `formatFarmMoney`.
 * Autres devises que le franc CFA : montant complet, sans abréviation.
 */
export function formatMoneyCompact(
  amount: string | number,
  currencyCode = "XOF",
  currencySymbol?: string
): string {
  const n = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (!Number.isFinite(n)) {
    return String(amount);
  }
  const code = currencyCode?.trim();
  const cfa = !code || code.length !== 3 || isCfaCurrency(code);
  const abs = Math.abs(n);
  if (!cfa || abs < 1_000_000) {
    return formatFarmMoney(n, currencyCode, currencySymbol);
  }
  const [divisor, unit] = abs >= 1_000_000_000 ? [1_000_000_000, "Md"] : [1_000_000, "M"];
  const short = (n / divisor).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  return `${short} ${unit} ${currencyDisplayLabel("XOF")}`;
}
