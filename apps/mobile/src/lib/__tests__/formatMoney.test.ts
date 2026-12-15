import { formatFarmMoney, formatMarketMoney, formatPricePerKg } from "../formatMoney";

describe("formatFarmMoney — libellé FCFA unique", () => {
  it("XOF → FCFA (jamais XOF ni F CFA)", () => {
    const s = formatMarketMoney(28000, "XOF");
    expect(s).toMatch(/^28\s000 FCFA$/u);
    expect(s).not.toContain("XOF");
    expect(s).not.toMatch(/F\s+CFA/u);
  });

  it("XAF, code vide ou invalide → FCFA", () => {
    expect(formatMarketMoney(1000, "XAF")).toMatch(/FCFA$/);
    expect(formatMarketMoney(1000, "")).toMatch(/FCFA$/);
    expect(formatFarmMoney(1000, "FCFA")).toMatch(/FCFA$/);
  });

  it("ignore un symbole réglé à XOF ou F CFA", () => {
    expect(formatFarmMoney(500, "XOF", "XOF")).toMatch(/^500 FCFA$/);
    expect(formatFarmMoney(500, "XOF", "F CFA")).toMatch(/^500 FCFA$/);
  });

  it("prix au kg", () => {
    expect(formatPricePerKg(1450, "XOF")).toMatch(/^1\s450 FCFA\/kg$/u);
  });

  it("autres devises inchangées", () => {
    expect(formatMarketMoney(10, "EUR")).toContain("€");
  });
});
