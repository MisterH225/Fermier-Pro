import {
  BadRequestException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../common/audit.service";
import { AUDIT_ACTION } from "../common/audit.constants";
import { PrismaService } from "../prisma/prisma.service";
import {
  farmGeoReviewReasons,
  type FarmGeoReviewReason
} from "../farms/geo/geo-rollup.pure";
import {
  farmGeoColumns,
  GeoRollupService
} from "../farms/geo/geo-rollup.service";

const REVIEW_WHERE: Prisma.FarmWhereInput = {
  status: "active",
  archivedAt: null,
  geoResolutionSource: { not: "manual" },
  OR: [
    { geoResolutionSource: "unresolved" },
    { geoConflict: true },
    { geoMatchMethod: { in: ["nearest_locality", "locality_fuzzy"] } }
  ]
};

export type FarmGeoRecomputeChange = {
  farmId: string;
  farmName: string;
  before: string | null;
  after: string | null;
  conflict: boolean;
};

function toNum(v: Prisma.Decimal | null): number | null {
  return v != null ? Number(v) : null;
}

/**
 * Rattachement des fermes au département : file de vérification, correction
 * manuelle tracée, recalcul (à blanc par défaut).
 */
@Injectable()
export class FarmGeoReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: GeoRollupService,
    private readonly audit: AuditService
  ) {}

  async listForReview(limit = 100) {
    const take = Math.min(Math.max(limit, 1), 500);
    const [farms, total] = await Promise.all([
      this.prisma.farm.findMany({
        where: REVIEW_WHERE,
        orderBy: { updatedAt: "desc" },
        take,
        select: {
          id: true,
          name: true,
          locationCity: true,
          locationSector: true,
          address: true,
          latitude: true,
          longitude: true,
          departmentCode: true,
          statedDepartmentCode: true,
          geoResolutionSource: true,
          geoMatchMethod: true,
          geoConflict: true,
          updatedAt: true
        }
      }),
      this.prisma.farm.count({ where: REVIEW_WHERE })
    ]);
    const codes = [
      ...new Set(
        farms.flatMap((f) =>
          [f.departmentCode, f.statedDepartmentCode].filter(
            (c): c is string => !!c
          )
        )
      )
    ];
    const names = new Map(
      (
        await this.prisma.adminRegionRef.findMany({
          where: { code: { in: codes } },
          select: { code: true, name: true }
        })
      ).map((r) => [r.code, r.name])
    );
    return {
      count: total,
      farms: farms.map((f) => ({
        id: f.id,
        name: f.name,
        locationCity: f.locationCity,
        locationSector: f.locationSector,
        address: f.address,
        latitude: toNum(f.latitude),
        longitude: toNum(f.longitude),
        departmentCode: f.departmentCode,
        departmentName: f.departmentCode
          ? (names.get(f.departmentCode) ?? null)
          : null,
        statedDepartmentCode: f.statedDepartmentCode,
        statedDepartmentName: f.statedDepartmentCode
          ? (names.get(f.statedDepartmentCode) ?? null)
          : null,
        geoResolutionSource: f.geoResolutionSource,
        geoMatchMethod: f.geoMatchMethod,
        reasons: farmGeoReviewReasons(f) as FarmGeoReviewReason[],
        updatedAt: f.updatedAt
      }))
    };
  }

  async listDepartments() {
    const rows = await this.prisma.adminRegionRef.findMany({
      where: { level: "department" },
      orderBy: { name: "asc" },
      select: { code: true, name: true }
    });
    return { items: rows };
  }

  async setDepartment(
    adminUserId: string,
    farmId: string,
    departmentCode: string,
    note?: string
  ) {
    const dept = await this.prisma.adminRegionRef.findUnique({
      where: { code: departmentCode }
    });
    if (!dept || dept.level !== "department") {
      throw new BadRequestException(
        "departmentCode invalide : département introuvable dans AdminRegionRef."
      );
    }
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      select: { id: true, departmentCode: true, geoResolutionSource: true }
    });
    if (!farm) {
      throw new NotFoundException("Ferme introuvable");
    }
    const updated = await this.prisma.farm.update({
      where: { id: farmId },
      data: {
        departmentCode,
        geoResolutionSource: "manual",
        geoMatchMethod: "manual",
        geoConflict: false
      },
      select: {
        id: true,
        name: true,
        departmentCode: true,
        geoResolutionSource: true,
        locationCity: true,
        latitude: true,
        longitude: true
      }
    });
    await this.audit.record({
      actorUserId: adminUserId,
      farmId,
      action: AUDIT_ACTION.farmDepartmentSetManually,
      resourceType: "Farm",
      resourceId: farmId,
      metadata: {
        before: farm.departmentCode,
        beforeSource: farm.geoResolutionSource,
        after: departmentCode,
        note: note?.trim() || null
      }
    });
    return {
      ...updated,
      latitude: toNum(updated.latitude),
      longitude: toNum(updated.longitude),
      departmentName: dept.name
    };
  }

  /**
   * Recalcule le rattachement des fermes non corrigées à la main.
   * `apply=false` (défaut) : n'écrit rien, renvoie ce qui changerait.
   */
  async recompute(adminUserId: string, apply: boolean) {
    const farms = await this.prisma.farm.findMany({
      where: { archivedAt: null, geoResolutionSource: { not: "manual" } },
      select: {
        id: true,
        name: true,
        latitude: true,
        longitude: true,
        locationCity: true,
        locationSector: true,
        address: true,
        departmentCode: true,
        geoConflict: true,
        geoMatchMethod: true,
        statedDepartmentCode: true
      },
      take: 50000
    });
    const changes: FarmGeoRecomputeChange[] = [];
    let conflicts = 0;
    for (const farm of farms) {
      const geo = await this.geo.resolveFarmDepartment(farm);
      if (geo.conflict) conflicts += 1;
      const moved = geo.departmentCode !== farm.departmentCode;
      const metaChanged =
        geo.conflict !== farm.geoConflict ||
        geo.method !== farm.geoMatchMethod ||
        geo.statedDepartmentCode !== farm.statedDepartmentCode;
      if (moved) {
        changes.push({
          farmId: farm.id,
          farmName: farm.name,
          before: farm.departmentCode,
          after: geo.departmentCode,
          conflict: geo.conflict
        });
      }
      if (apply && (moved || metaChanged)) {
        await this.prisma.farm.update({
          where: { id: farm.id },
          data: farmGeoColumns(geo)
        });
      }
    }
    if (apply) {
      await this.audit.record({
        actorUserId: adminUserId,
        action: AUDIT_ACTION.farmDepartmentRecomputed,
        resourceType: "FarmGeoRecompute",
        metadata: {
          scanned: farms.length,
          moved: changes.length,
          conflicts
        }
      });
    }
    return {
      applied: apply,
      scanned: farms.length,
      conflicts,
      changes
    };
  }
}
