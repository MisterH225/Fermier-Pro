import { ageWeeksFromBirthIso, formatBirthIsoFr } from "../animalAge";

describe("ageWeeksFromBirthIso", () => {
  const ref = new Date("2026-12-14T23:31:00.000Z");

  it("computes completed weeks from the birth date shown on screen", () => {
    // ENG-015 : naissance 14/09/2025 → 456 jours → 65 semaines (pas 34).
    expect(ageWeeksFromBirthIso("2025-09-14", ref)).toBe(65);
  });

  it("returns null for empty, invalid or future dates", () => {
    expect(ageWeeksFromBirthIso("", ref)).toBeNull();
    expect(ageWeeksFromBirthIso(null, ref)).toBeNull();
    expect(ageWeeksFromBirthIso("14/09/2025", ref)).toBeNull();
    expect(ageWeeksFromBirthIso("2027-01-01", ref)).toBeNull();
  });
});

describe("formatBirthIsoFr", () => {
  it("formats ISO dates as dd/mm/yyyy", () => {
    expect(formatBirthIsoFr("2025-09-14")).toBe("14/09/2025");
  });
});
