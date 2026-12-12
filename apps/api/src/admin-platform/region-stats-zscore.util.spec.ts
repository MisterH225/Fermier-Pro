import {
  computeZScore,
  isOvermortality
} from "./region-stats-zscore.util";

describe("region-stats-zscore.util", () => {
  it("calcule un z-score positif sur série synthétique", () => {
    const historical = [10, 10, 12, 11, 10, 9, 10, 11];
    const z = computeZScore(25, historical);
    expect(z).not.toBeNull();
    expect(z!).toBeGreaterThan(2);
    expect(isOvermortality(z)).toBe(true);
  });

  it("retourne un z-score proche de zéro si la valeur est dans la norme", () => {
    const historical = [10, 10, 12, 11, 10, 9, 10, 11];
    const z = computeZScore(10, historical);
    expect(z).not.toBeNull();
    expect(Math.abs(z!)).toBeLessThan(1);
    expect(isOvermortality(z)).toBe(false);
  });

  it("gère une série historique vide", () => {
    expect(computeZScore(5, [])).toBeNull();
    expect(isOvermortality(null)).toBe(false);
  });
});

describe("region-stats-zscore.util — petits volumes", () => {
  it("ne signale pas 1 mort après une série à zéro", () => {
    const z = computeZScore(1, [0, 0, 0, 0, 0, 0, 0, 0]);
    expect(z).toBe(1);
    expect(isOvermortality(z, 1)).toBe(false);
  });

  it("ne signale pas un z-score élevé sous le volume minimal", () => {
    const z = computeZScore(8, [1, 1, 1, 1, 1, 1, 1, 1]);
    expect(z!).toBeGreaterThan(2);
    expect(isOvermortality(z, 8)).toBe(false);
  });

  it("signale un pic réel au-dessus du volume minimal", () => {
    const z = computeZScore(30, [5, 6, 4, 5, 6, 5, 4, 5]);
    expect(isOvermortality(z, 30)).toBe(true);
  });
});
