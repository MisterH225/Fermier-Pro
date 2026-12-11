/**
 * WCAG AA (4,5:1) des paires texte/fond déclarées par les tokens sémantiques.
 */
import { roleAccents, semantic, type RoleKey } from "../tokens";

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  expect(h).toMatch(/^[0-9A-Fa-f]{6}$/);
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const AA = 4.5;

describe("tokens — contraste WCAG AA", () => {
  const surfaces = {
    background: semantic.background,
    surface: semantic.surface,
    surfaceMuted: semantic.surfaceMuted
  };

  it.each(["text", "textStrong", "textMuted", "textSubtle"] as const)(
    "%s lisible sur background / surface / surfaceMuted",
    (key) => {
      for (const [name, bg] of Object.entries(surfaces)) {
        expect({ pair: `${key} / ${name}`, ratio: contrast(semantic[key], bg) >= AA }).toEqual({
          pair: `${key} / ${name}`,
          ratio: true
        });
      }
    }
  );

  it("textInverse lisible sur inverse.surface (+ variantes)", () => {
    for (const fg of [
      semantic.textInverse,
      semantic.inverse.textMuted,
      semantic.inverse.warning,
      semantic.inverse.danger
    ]) {
      expect(contrast(fg, semantic.inverse.surface)).toBeGreaterThanOrEqual(AA);
    }
  });

  it.each(["success", "warning", "danger", "info"] as const)(
    "statut %s : onSolid/solid, onSoft/soft, solid et text sur surface",
    (tone) => {
      const s = semantic.status[tone];
      expect(contrast(s.onSolid, s.solid)).toBeGreaterThanOrEqual(AA);
      expect(contrast(s.onSoft, s.soft)).toBeGreaterThanOrEqual(AA);
      expect(contrast(s.onSoft, s.subtle)).toBeGreaterThanOrEqual(AA);
      expect(contrast(s.solid, semantic.surface)).toBeGreaterThanOrEqual(AA);
      for (const bg of [semantic.surface, semantic.background, s.subtle]) {
        expect(contrast(s.text, bg)).toBeGreaterThanOrEqual(AA);
      }
    }
  );

  const roles = Object.keys(roleAccents) as RoleKey[];

  it.each(roles)("accent %s : onAccent/accent, accent sur surface, background et accentSoft", (role) => {
    const r = roleAccents[role];
    expect(contrast(r.onAccent, r.accent)).toBeGreaterThanOrEqual(AA);
    expect(contrast(r.onAccent, r.accentStrong)).toBeGreaterThanOrEqual(AA);
    expect(contrast(r.accent, semantic.surface)).toBeGreaterThanOrEqual(AA);
    expect(contrast(r.accent, semantic.background)).toBeGreaterThanOrEqual(AA);
    expect(contrast(r.accent, r.accentSoft)).toBeGreaterThanOrEqual(AA);
  });

  it("accent par défaut = accent producteur", () => {
    expect(semantic.accent).toBe(roleAccents.producer.accent);
    expect(semantic.accentSoft).toBe(roleAccents.producer.accentSoft);
  });
});
