import { BadRequestException } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { THROTTLER_LIMIT, THROTTLER_TTL } from "@nestjs/throttler/dist/throttler.constants";
import { OPS_SECRET_KEY, OpsSecretGuard } from "../common/ops-secret/ops-secret.guard";
import {
  AdminPenAllocationController,
  PEN_ALLOCATION_FIX_ENABLED_ENV,
  PEN_ALLOCATION_FIX_SECRET_ENV
} from "./admin-pen-allocation.controller";

describe("AdminPenAllocationController", () => {
  const penAllocation = { fixFarmPenAllocation: jest.fn() };
  const controller = new AdminPenAllocationController(penAllocation as never);
  const handler = AdminPenAllocationController.prototype.fixPenAllocation;

  beforeEach(() => jest.clearAllMocks());

  it("est protégé par OpsSecretGuard, désactivé par défaut via flag", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(OpsSecretGuard);
    expect(Reflect.getMetadata(OPS_SECRET_KEY, handler)).toEqual({
      secretEnv: PEN_ALLOCATION_FIX_SECRET_ENV,
      header: "x-pen-allocation-fix-secret",
      enabledFlagEnv: PEN_ALLOCATION_FIX_ENABLED_ENV
    });
  });

  it("applique un throttle strict (5 / minute)", () => {
    expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, handler)).toBe(5);
    expect(Reflect.getMetadata(`${THROTTLER_TTL}default`, handler)).toBe(60_000);
  });

  it("exige farmId", async () => {
    await expect(controller.fixPenAllocation({})).rejects.toBeInstanceOf(
      BadRequestException
    );
    expect(penAllocation.fixFarmPenAllocation).not.toHaveBeenCalled();
  });

  it("délègue au service avec l'acteur système", async () => {
    penAllocation.fixFarmPenAllocation.mockResolvedValue({ fixed: 1 });
    await expect(
      controller.fixPenAllocation({ farmId: " farm-1 " })
    ).resolves.toEqual({ fixed: 1 });
    expect(penAllocation.fixFarmPenAllocation).toHaveBeenCalledWith(
      "farm-1",
      "system-pen-fix"
    );
  });
});
