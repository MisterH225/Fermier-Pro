import { GUARDS_METADATA } from "@nestjs/common/constants";
import { THROTTLER_LIMIT, THROTTLER_TTL } from "@nestjs/throttler/dist/throttler.constants";
import { OPS_SECRET_KEY, OpsSecretGuard } from "../common/ops-secret/ops-secret.guard";
import {
  AdminVetsController,
  VET_VERIFICATION_SECRET_ENV
} from "./admin-vets.controller";

describe("AdminVetsController", () => {
  const vets = { verifyProfile: jest.fn(), rejectProfile: jest.fn() };
  const controller = new AdminVetsController(vets as never);

  beforeEach(() => jest.clearAllMocks());

  it("toute la classe est protégée par OpsSecretGuard (pas de flag d'activation)", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminVetsController)).toContain(
      OpsSecretGuard
    );
    expect(Reflect.getMetadata(OPS_SECRET_KEY, AdminVetsController)).toEqual({
      secretEnv: VET_VERIFICATION_SECRET_ENV,
      header: "x-vet-verification-secret"
    });
  });

  it.each(["verify", "reject"] as const)(
    "%s : throttle strict (10 / minute)",
    (name) => {
      const handler = AdminVetsController.prototype[name];
      expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, handler)).toBe(10);
      expect(Reflect.getMetadata(`${THROTTLER_TTL}default`, handler)).toBe(60_000);
    }
  );

  it("verify délègue au service", async () => {
    vets.verifyProfile.mockResolvedValue({ id: "v1" });
    await expect(controller.verify("v1")).resolves.toEqual({ id: "v1" });
    expect(vets.verifyProfile).toHaveBeenCalledWith("v1");
  });

  it("reject délègue au service avec le motif", async () => {
    vets.rejectProfile.mockResolvedValue({ id: "v1" });
    await controller.reject("v1", { reason: "Documents illisibles" } as never);
    expect(vets.rejectProfile).toHaveBeenCalledWith("v1", "Documents illisibles");
  });
});
