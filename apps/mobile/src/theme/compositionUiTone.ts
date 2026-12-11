/**
 * @deprecated Adaptateur — utiliser `semanticForRole(role)` (theme/tokens).
 */
import { roleAccents, semantic } from "./tokens";

export type CompositionUiTone = "producer" | "vet";

/** Palette partagée écrans / cartes composition (producteur vert vs véto bleu). */
export function compositionUiColors(tone: CompositionUiTone) {
  const accent = roleAccents[tone === "vet" ? "veterinarian" : "producer"];
  return {
    accent: accent.accent,
    accentSoft: accent.accentSoft,
    onAccent: accent.onAccent,
    canvas: semantic.background,
    background: semantic.surface,
    textPrimary: semantic.text,
    textSecondary: semantic.textMuted,
    border: semantic.border,
    surfaceMuted: semantic.surfaceMuted
  } as const;
}

export function compositionDiscussLabel(tone: CompositionUiTone): string {
  return tone === "vet"
    ? "Continuer la discussion avec le fermier"
    : "Continuer la discussion avec mon vétérinaire";
}
