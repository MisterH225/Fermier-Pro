import {
  getInactiveAccentColor,
  getTabLabelColor,
  tabColors
} from "../tabColors";
import { palette, semantic } from "../tokens";

describe("tabColors", () => {
  it("expose la palette unifiée (dérivée des tokens)", () => {
    expect(tabColors.ACTIVE).toBe(palette.terracotta[600]);
    expect(tabColors.INACTIVE_1).toBe(semantic.textDisabled);
    expect(tabColors.INACTIVE_2).toBe(semantic.borderStrong);
    expect(tabColors.INACTIVE_TEXT).toBe(semantic.textSubtle);
    // `TabItem` concatène un suffixe alpha : l'actif doit rester un hex #RRGGBB.
    expect(tabColors.ACTIVE).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("alterne les accents inactifs selon la position", () => {
    expect(getInactiveAccentColor(0)).toBe(tabColors.INACTIVE_1);
    expect(getInactiveAccentColor(1)).toBe(tabColors.INACTIVE_2);
    expect(getInactiveAccentColor(2)).toBe(tabColors.INACTIVE_1);
    expect(getInactiveAccentColor(3)).toBe(tabColors.INACTIVE_2);
  });

  it("retourne terracotta pour l'onglet actif", () => {
    expect(getTabLabelColor(true, 0)).toBe(tabColors.ACTIVE);
    expect(getTabLabelColor(true, 3)).toBe(tabColors.ACTIVE);
  });

  it("retourne gris neutre pour les onglets inactifs", () => {
    expect(getTabLabelColor(false, 0)).toBe(tabColors.INACTIVE_TEXT);
    expect(getTabLabelColor(false, 1)).toBe(tabColors.INACTIVE_TEXT);
  });
});
