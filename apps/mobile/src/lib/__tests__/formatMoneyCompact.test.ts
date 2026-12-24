import { formatMoneyCompact } from "../formatMoney";

describe("formatMoneyCompact — chiffres clés", () => {
  it("garde le montant complet sous le million", () => {
    expect(formatMoneyCompact(850000)).toMatch(/^850\s000 FCFA$/u);
    expect(formatMoneyCompact(0)).toBe("0 FCFA");
  });

  it("abrège les millions avec deux décimales au plus", () => {
    expect(formatMoneyCompact(1250000)).toBe("1,25 M FCFA");
    expect(formatMoneyCompact(3000000)).toBe("3 M FCFA");
    expect(formatMoneyCompact(1234567)).toBe("1,23 M FCFA");
  });

  it("abrège les milliards et garde le signe", () => {
    expect(formatMoneyCompact(2400000000)).toBe("2,4 Md FCFA");
    expect(formatMoneyCompact(-1500000)).toBe("-1,5 M FCFA");
  });

  it("accepte une chaîne et XAF", () => {
    expect(formatMoneyCompact("1250000", "XAF")).toBe("1,25 M FCFA");
  });

  it("ne touche pas aux autres devises", () => {
    expect(formatMoneyCompact(2000000, "EUR")).toContain("€");
    expect(formatMoneyCompact(2000000, "EUR")).not.toContain(" M ");
  });
});
