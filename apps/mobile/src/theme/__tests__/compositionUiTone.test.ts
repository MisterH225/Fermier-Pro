import {
  compositionDiscussLabel,
  compositionUiColors
} from "../compositionUiTone";
import { vetColors } from "../vetTheme";
import { mobileColors } from "../mobileTheme";
import { semantic } from "../tokens";

describe("compositionUiTone", () => {
  it("expose le bleu véto (pas le vert producteur)", () => {
    const vet = compositionUiColors("vet");
    expect(vet.accent).toBe(vetColors.primary);
    expect(vet.accent).not.toBe(mobileColors.accent);
    expect(vet.accentSoft).toBe(vetColors.primaryLight);
  });

  it("libellé discussion selon le profil", () => {
    expect(compositionDiscussLabel("vet")).toBe(
      "Continuer la discussion avec le fermier"
    );
    expect(compositionDiscussLabel("producer")).toBe(
      "Continuer la discussion avec mon vétérinaire"
    );
  });
});

describe("vetColors contrast", () => {
  it("textes véto = textes sémantiques partagés (AA vérifié dans tokensContrast)", () => {
    expect(vetColors.textSecondary).toBe(semantic.textMuted);
    expect(vetColors.textMuted).toBe(semantic.textSubtle);
  });
});
