import {
  currencyDisplayLabel,
  formatAmountWithCurrency,
  isCfaCurrency,
  normalizeFcfaText
} from "@fermier/types";
import { formatReceiptMoney } from "../../marketplace/receipts/receipt.format";

describe("libellé devise affiché (FCFA)", () => {
  it.each(["XOF", "xof", "XAF", "FCFA", "F CFA", "F CFA", "", null, undefined])(
    "%p → FCFA",
    (code) => {
      expect(currencyDisplayLabel(code)).toBe("FCFA");
      expect(isCfaCurrency(code)).toBe(true);
    }
  );

  it("garde les autres devises telles quelles", () => {
    expect(currencyDisplayLabel("EUR")).toBe("EUR");
    expect(currencyDisplayLabel("€")).toBe("€");
    expect(isCfaCurrency("GHS")).toBe(false);
  });

  it("formate montant + FCFA", () => {
    expect(formatAmountWithCurrency(28000, "XOF")).toMatch(/^28\s000 FCFA$/u);
    expect(formatAmountWithCurrency("1500.6", "XOF")).toMatch(/^1\s501 FCFA$/u);
    expect(formatAmountWithCurrency(Number.NaN, "XOF")).toBe("0 FCFA");
  });

  it("normalise « F CFA » produit par Intl", () => {
    expect(normalizeFcfaText("28 000 F CFA")).toBe("28 000 FCFA");
    expect(normalizeFcfaText("10 F CFA/kg")).toBe("10 FCFA/kg");
  });

  it("reçu marketplace : jamais XOF", () => {
    expect(formatReceiptMoney(125000, "XOF")).toMatch(/FCFA$/);
    expect(formatReceiptMoney(125000, "XOF")).not.toContain("XOF");
  });
});
