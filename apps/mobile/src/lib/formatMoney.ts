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
