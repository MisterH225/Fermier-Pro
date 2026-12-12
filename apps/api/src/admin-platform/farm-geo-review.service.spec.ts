import { BadRequestException } from "@nestjs/common";
import { FarmGeoReviewService } from "./farm-geo-review.service";

function build(overrides: {
  farms?: Array<Record<string, unknown>>;
  resolve?: (farm: Record<string, unknown>) => unknown;
  dept?: { code: string; name: string; level: string } | null;
}) {
  const update = jest.fn().mockResolvedValue({
    id: "f1",
    name: "Ferme",
    departmentCode: "CI-BG",
    geoResolutionSource: "manual",
    locationCity: null,
    latitude: null,
    longitude: null
  });
  const prisma = {
    adminRegionRef: {
      findUnique: jest.fn().mockResolvedValue(
        overrides.dept === undefined
          ? { code: "CI-BG", name: "Bingerville", level: "department" }
          : overrides.dept
      )
    },
    farm: {
      findUnique: jest.fn().mockResolvedValue({
        id: "f1",
        departmentCode: "CI-AB",
        geoResolutionSource: "gps"
      }),
      findMany: jest.fn().mockResolvedValue(overrides.farms ?? []),
      update
    }
  };
  const geo = {
    resolveFarmDepartment: jest.fn(
      async (farm: Record<string, unknown>) => overrides.resolve?.(farm)
    )
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const svc = new FarmGeoReviewService(
    prisma as never,
    geo as never,
    audit as never
  );
  return { svc, prisma, audit, update };
}

describe("FarmGeoReviewService", () => {
  it("correction manuelle : source manual, conflit levé, audit avec avant / après et note", async () => {
    const { svc, update, audit } = build({});
    await svc.setDepartment("admin1", "f1", "CI-BG", "Appel à l'éleveur");
    expect(update.mock.calls[0][0].data).toEqual({
      departmentCode: "CI-BG",
      geoResolutionSource: "manual",
      geoMatchMethod: "manual",
      geoConflict: false
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "admin1",
        resourceId: "f1",
        metadata: expect.objectContaining({
          before: "CI-AB",
          after: "CI-BG",
          note: "Appel à l'éleveur"
        })
      })
    );
  });

  it("refuse un code qui n'est pas un département", async () => {
    const { svc } = build({
      dept: { code: "CI-R-AB", name: "Abidjan", level: "region" }
    });
    await expect(svc.setDepartment("a", "f1", "CI-R-AB")).rejects.toThrow(
      BadRequestException
    );
  });

  it("recalcul à blanc : liste les changements sans rien écrire", async () => {
    const { svc, update, audit } = build({
      farms: [
        {
          id: "f1",
          name: "Ferme A",
          departmentCode: "CI-DEP-ADZOPE",
          geoConflict: false,
          geoMatchMethod: null,
          statedDepartmentCode: null
        }
      ],
      resolve: () => ({
        departmentCode: "CI-DEP-AKOUPE",
        source: "locality",
        method: "locality_exact",
        statedDepartmentCode: "CI-DEP-AKOUPE",
        conflict: true
      })
    });
    const res = await svc.recompute("admin1", false);
    expect(res.applied).toBe(false);
    expect(res.changes).toEqual([
      {
        farmId: "f1",
        farmName: "Ferme A",
        before: "CI-DEP-ADZOPE",
        after: "CI-DEP-AKOUPE",
        conflict: true
      }
    ]);
    expect(update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("recalcul appliqué : écrit aussi la méthode quand le département ne bouge pas", async () => {
    const { svc, update } = build({
      farms: [
        {
          id: "f1",
          name: "Ferme A",
          departmentCode: "CI-AB",
          geoConflict: false,
          geoMatchMethod: null,
          statedDepartmentCode: null
        }
      ],
      resolve: () => ({
        departmentCode: "CI-AB",
        source: "gps",
        method: "polygon",
        statedDepartmentCode: "CI-BG",
        conflict: true
      })
    });
    const res = await svc.recompute("admin1", true);
    expect(res.changes).toEqual([]);
    expect(res.conflicts).toBe(1);
    expect(update).toHaveBeenCalledWith({
      where: { id: "f1" },
      data: {
        departmentCode: "CI-AB",
        geoResolutionSource: "gps",
        geoMatchMethod: "polygon",
        statedDepartmentCode: "CI-BG",
        geoConflict: true
      }
    });
  });
});
