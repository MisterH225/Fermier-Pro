// Le contrôleur importe SupabaseJwtGuard → jose (ESM) : on isole le vérificateur.
jest.mock("../auth/supabase-jwt.verifier", () => ({
  verifySupabaseAccessToken: jest.fn()
}));

import { GUARDS_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { FarmMemberGuard } from "../common/guards/farm-member.guard";
import { FarmOwnerGuard } from "../common/guards/farm-owner.guard";
import { FarmsController } from "./farms.controller";

/** Finding 4 (audit 2026-07-20) : garde au niveau route sur les endpoints ferme. */
describe("FarmsController — gardes par route", () => {
  const proto = FarmsController.prototype;

  it.each([
    ["transferOwnership", ":farmId/transfer-ownership"],
    ["archive", ":farmId/archive"],
    ["restore", ":farmId/restore"],
    ["delete", ":farmId"]
  ] as const)("%s est réservé au propriétaire", (method, path) => {
    const handler = proto[method];
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(FarmOwnerGuard);
  });

  it("GET :farmId exige l'accès à la ferme", () => {
    expect(Reflect.getMetadata(PATH_METADATA, proto.one)).toBe(":farmId");
    expect(Reflect.getMetadata(GUARDS_METADATA, proto.one)).toContain(FarmMemberGuard);
  });
});
