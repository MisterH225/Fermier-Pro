import {
  allowedFontSizeValues,
  allowedFontWeights,
  controlHeight,
  iconSize,
  typography
} from "../tokens";

const ROLES = ["amount", "screenTitle", "section", "rowTitle", "body", "label", "caption"] as const;

describe("typography — 7 rôles, 3 graisses", () => {
  it.each(ROLES)("%s utilise une taille de l'échelle et une graisse autorisée", (role) => {
    const style = typography[role];
    expect(allowedFontSizeValues).toContain(style.fontSize);
    expect(allowedFontWeights).toContain(style.fontWeight);
    expect(style.lineHeight).toBeGreaterThanOrEqual(style.fontSize);
  });

  it("n'autorise que regular, semibold et bold", () => {
    expect([...allowedFontWeights].sort()).toEqual(["400", "600", "700"]);
  });

  it("garde des zones tactiles d'au moins 44", () => {
    expect(controlHeight.sm).toBeGreaterThanOrEqual(44);
    expect(controlHeight.md).toBeGreaterThanOrEqual(44);
  });

  it("propose 4 tailles d'icône croissantes", () => {
    expect([iconSize.sm, iconSize.md, iconSize.lg, iconSize.xl]).toEqual([16, 20, 24, 28]);
  });
});
