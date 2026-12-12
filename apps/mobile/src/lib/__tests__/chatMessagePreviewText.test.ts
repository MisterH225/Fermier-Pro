import { chatMessagePreviewText } from "../messaging/chatRoomDisplay";

describe("chatMessagePreviewText (aperçu fil composition)", () => {
  it("renvoie null pour un corps vide", () => {
    expect(chatMessagePreviewText("")).toBeNull();
    expect(chatMessagePreviewText("   ")).toBeNull();
    expect(chatMessagePreviewText(undefined)).toBeNull();
  });

  it("résume une carte d’ajustement composition", () => {
    const body = JSON.stringify({
      _type: "feed_composition_card",
      variant: "adjustment",
      compositionId: "comp-1",
      versionId: "v-1",
      totalCostXof: 24000
    });
    expect(chatMessagePreviewText(body)).toMatch(/^Ajustement · /);
  });

  it("tronque un texte long à 80 caractères", () => {
    const out = chatMessagePreviewText("x".repeat(200));
    expect(out).toHaveLength(79);
    expect(out?.endsWith("…")).toBe(true);
  });

  it("garde un texte court tel quel", () => {
    expect(chatMessagePreviewText("  Bonjour docteur ")).toBe("Bonjour docteur");
  });
});
