/**
 * Garde-fou cohérence visuelle — échoue si screens/ ou components/
 * réintroduisent des hex en dur ou des borderRadius/fontSize hors échelle,
 * ou ajoutent des espacements (padding/margin/gap) numériques hors échelle.
 *
 * Exceptions : liste courte et commentée ci-dessous (dégradés, marques,
 * fichiers thème eux-mêmes).
 *
 * Espacements : la dette existante est figée dans `spacingBaseline.json`
 * (nombre d'occurrences hors échelle par fichier). Un fichier ne peut pas
 * dépasser son compte ; quand on en corrige, on régénère le fichier :
 *   UPDATE_SPACING_BASELINE=1 npx jest src/theme/__tests__/designTokensGuard.test.ts
 */
import fs from "node:fs";
import path from "node:path";
import {
  allowedFontSizeValues,
  allowedRadiusValues,
  allowedSpacingValues
} from "../tokens";

const MOBILE_SRC = path.resolve(__dirname, "../..");
const ALLOWED_RADIUS = new Set(allowedRadiusValues);
const ALLOWED_FONT = new Set(allowedFontSizeValues);
const ALLOWED_SPACING = new Set(allowedSpacingValues);
const SPACING_BASELINE_FILE = path.join(__dirname, "spacingBaseline.json");

/** Fichiers exclus (thèmes = source de vérité ; scripts ; tests). */
const FILE_ALLOWLIST = [
  /\/theme\//,
  /\/scripts\//,
  /__tests__/,
  /\.test\.(ts|tsx)$/,
  /\.spec\.(ts|tsx)$/,
  // Dégradés / illustrations SVG inline (pas de StyleSheet UI)
  /\/assets\//
];

/**
 * Occurrences hex explicitement tolérées (marque / alpha 8 digits / shadow).
 * Format: "relative/path.tsx:hex"
 */
const HEX_ALLOWLIST = new Set<string>([
  // aucune pour l’instant — préférer un token nommé dans le thème du rôle
]);

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === "dist") continue;
      walk(full, out);
    } else if (/\.(tsx|ts)$/.test(name) && !name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

/** Compte des espacements numériques hors échelle, par fichier (chemin relatif à src/). */
function countOffScaleSpacing(files: string[]): Record<string, number> {
  const re =
    /\b(?:(?:padding|margin)(?:Horizontal|Vertical|Top|Bottom|Left|Right|Start|End)?|gap|rowGap|columnGap):\s*(-?\d+(?:\.\d+)?)\b/g;
  const counts: Record<string, number> = {};
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    let n = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      if (!ALLOWED_SPACING.has(Math.abs(Number(m[1])))) n += 1;
    }
    if (n > 0) counts[path.relative(MOBILE_SRC, file).replace(/\\/g, "/")] = n;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

function isFileAllowed(file: string): boolean {
  const rel = file.replace(/\\/g, "/");
  return FILE_ALLOWLIST.some((re) => re.test(rel));
}

describe("design tokens guard", () => {
  const roots = [
    path.join(MOBILE_SRC, "screens"),
    path.join(MOBILE_SRC, "components")
  ];
  const files = roots.flatMap((r) => walk(r)).filter((f) => !isFileAllowed(f));

  it("has files to scan", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("forbids hardcoded hex colors in screens/ and components/", () => {
    const offenders: string[] = [];
    const hexRe = /['"](#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8}))['"]/g;
    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      let m: RegExpExecArray | null;
      while ((m = hexRe.exec(src))) {
        const hex = m[1].toUpperCase();
        const rel = path.relative(MOBILE_SRC, file).replace(/\\/g, "/");
        const key = `${rel}:${hex}`;
        if (HEX_ALLOWLIST.has(key)) continue;
        offenders.push(`${rel} → ${hex}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("forbids borderRadius outside the frozen scale", () => {
    const offenders: string[] = [];
    const re = /borderRadius:\s*(\d+(?:\.\d+)?)/g;
    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const n = Number(m[1]);
        if (ALLOWED_RADIUS.has(n)) continue;
        // tokens like mobileRadius.sm are fine — only numeric literals
        const rel = path.relative(MOBILE_SRC, file).replace(/\\/g, "/");
        offenders.push(`${rel} → borderRadius: ${n}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("forbids fontSize outside the frozen scale", () => {
    const offenders: string[] = [];
    const re = /fontSize:\s*(\d+(?:\.\d+)?)/g;
    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const n = Number(m[1]);
        if (ALLOWED_FONT.has(n)) continue;
        const rel = path.relative(MOBILE_SRC, file).replace(/\\/g, "/");
        offenders.push(`${rel} → fontSize: ${n}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("forbids new off-scale spacing (padding/margin/gap) beyond the baseline", () => {
    const current = countOffScaleSpacing(files);
    if (process.env.UPDATE_SPACING_BASELINE === "1") {
      fs.writeFileSync(SPACING_BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    }
    const baseline = JSON.parse(fs.readFileSync(SPACING_BASELINE_FILE, "utf8")) as Record<
      string,
      number
    >;
    const regressions: string[] = [];
    const stale: string[] = [];
    for (const [rel, n] of Object.entries(current)) {
      const allowed = baseline[rel] ?? 0;
      if (n > allowed) regressions.push(`${rel} → ${n} espacements hors échelle (baseline ${allowed})`);
    }
    for (const [rel, allowed] of Object.entries(baseline)) {
      const n = current[rel] ?? 0;
      if (n < allowed) stale.push(`${rel} → ${n} < baseline ${allowed} (régénérer la baseline)`);
    }
    expect(regressions).toEqual([]);
    // Cliquet : une dette corrigée doit sortir de la baseline.
    expect(stale).toEqual([]);
  });
});
