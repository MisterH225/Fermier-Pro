const MS_DAY = 24 * 60 * 60 * 1000;

function startOfUtcDay(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Âge en semaines révolues à partir d'une date de naissance « AAAA-MM-JJ ».
 * Même règle que l'API (age-calculation.util.ts) : la fiche affiche ainsi
 * l'âge de la date visible à l'écran, même avant enregistrement.
 */
export function ageWeeksFromBirthIso(
  birthIso: string | null | undefined,
  referenceDate: Date = new Date()
): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((birthIso ?? "").trim());
  if (!m) {
    return null;
  }
  const birth = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (!Number.isFinite(birth)) {
    return null;
  }
  const days = Math.floor((startOfUtcDay(referenceDate) - birth) / MS_DAY);
  if (days < 0) {
    return null;
  }
  return Math.floor(days / 7);
}

/** « 2025-09-14 » → « 14/09/2025 » (laisse la valeur telle quelle sinon). */
export function formatBirthIsoFr(birthIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthIso.trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : birthIso;
}
