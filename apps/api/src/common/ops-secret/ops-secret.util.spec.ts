import {
  isEnvFlagEnabled,
  MIN_OPS_SECRET_LENGTH,
  opsSecretMatches,
  resolveOpsSecret
} from "./ops-secret.util";

const STRONG = "a".repeat(MIN_OPS_SECRET_LENGTH);

describe("ops-secret.util", () => {
  describe("resolveOpsSecret", () => {
    it("désactive si absent", () => {
      expect(resolveOpsSecret(undefined)).toBeNull();
      expect(resolveOpsSecret(null)).toBeNull();
      expect(resolveOpsSecret("   ")).toBeNull();
    });

    it("désactive si trop court", () => {
      expect(resolveOpsSecret("x".repeat(MIN_OPS_SECRET_LENGTH - 1))).toBeNull();
      expect(resolveOpsSecret("short-secret")).toBeNull();
    });

    it("retourne le secret trimé si assez long", () => {
      expect(resolveOpsSecret(`  ${STRONG}  `)).toBe(STRONG);
    });
  });

  describe("opsSecretMatches", () => {
    it("accepte le bon secret (espaces ignorés)", () => {
      expect(opsSecretMatches(` ${STRONG} `, STRONG)).toBe(true);
    });

    it("refuse un secret faux, vide ou de longueur différente", () => {
      expect(opsSecretMatches("b".repeat(MIN_OPS_SECRET_LENGTH), STRONG)).toBe(false);
      expect(opsSecretMatches(`${STRONG}x`, STRONG)).toBe(false);
      expect(opsSecretMatches("a", STRONG)).toBe(false);
      expect(opsSecretMatches("", STRONG)).toBe(false);
      expect(opsSecretMatches(undefined, STRONG)).toBe(false);
      expect(opsSecretMatches(STRONG, "")).toBe(false);
    });
  });

  describe("isEnvFlagEnabled", () => {
    it("désactivé par défaut", () => {
      expect(isEnvFlagEnabled(undefined)).toBe(false);
      expect(isEnvFlagEnabled("")).toBe(false);
      expect(isEnvFlagEnabled("false")).toBe(false);
      expect(isEnvFlagEnabled("0")).toBe(false);
    });

    it("activé pour true / 1 / yes / on", () => {
      for (const v of ["true", "TRUE", " 1 ", "yes", "on"]) {
        expect(isEnvFlagEnabled(v)).toBe(true);
      }
    });
  });
});
