import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { AuthorityReferralStatus, Prisma } from "@prisma/client";
import { AUDIT_ACTION } from "../common/audit.constants";
import { AuditService } from "../common/audit.service";
import { PrismaService } from "../prisma/prisma.service";
import { institutionCoversDepartment } from "../farm-health/authority-referral.pure";
import { findDisease } from "../farm-health/disease-catalogue";
import {
  DiseaseConfirmationService,
  type DiseaseConfirmationInput
} from "../farm-health/disease-confirmation.service";

type Viewer =
  | { kind: "superadmin" }
  | { kind: "institution"; departmentCodes: string[] };

/**
 * Console des signalements : une direction départementale voit les cas de ses
 * départements, les prend en charge et enregistre le résultat de la visite.
 */
@Injectable()
export class AuthorityReferralService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly confirmation: DiseaseConfirmationService,
    private readonly audit: AuditService
  ) {}

  private async viewer(userId: string): Promise<Viewer> {
    const superAdmin = await this.prisma.superAdmin.findUnique({
      where: { userId },
      select: { id: true }
    });
    if (superAdmin) return { kind: "superadmin" };
    const inst = await this.prisma.institutionConsoleUser.findUnique({
      where: { userId },
      select: { isActive: true, receivesCaseReferrals: true, departmentCodes: true }
    });
    if (!inst?.isActive || !inst.receivesCaseReferrals) {
      throw new ForbiddenException(
        "Ce compte ne reçoit pas les signalements de cas."
      );
    }
    return { kind: "institution", departmentCodes: inst.departmentCodes };
  }

  private scopeWhere(viewer: Viewer): Prisma.AuthorityCaseReferralWhereInput {
    if (viewer.kind === "superadmin" || viewer.departmentCodes.length === 0) {
      return {};
    }
    return { departmentCode: { in: viewer.departmentCodes } };
  }

  async list(userId: string, status?: string) {
    const viewer = await this.viewer(userId);
    const statusFilter =
      status && (Object.values(AuthorityReferralStatus) as string[]).includes(status)
        ? { status: status as AuthorityReferralStatus }
        : {};
    const rows = await this.prisma.authorityCaseReferral.findMany({
      where: { ...this.scopeWhere(viewer), ...statusFilter },
      orderBy: { createdAt: "desc" },
      take: 200
    });
    if (rows.length === 0) return { items: [] };

    const [records, farms, departments] = await Promise.all([
      this.prisma.farmHealthRecord.findMany({
        where: { id: { in: rows.map((r) => r.healthRecordId) } },
        select: {
          id: true,
          occurredAt: true,
          disease: {
            select: {
              confirmationStatus: true,
              confirmedDiseaseCode: true,
              severity: true,
              caseStatus: true
            }
          }
        }
      }),
      this.prisma.farm.findMany({
        where: { id: { in: rows.map((r) => r.farmId) } },
        select: {
          id: true,
          name: true,
          locationCity: true,
          locationSector: true,
          address: true,
          latitude: true,
          longitude: true,
          owner: { select: { fullName: true, phone: true } }
        }
      }),
      this.prisma.adminRegionRef.findMany({
        where: {
          code: {
            in: rows
              .map((r) => r.departmentCode)
              .filter((c): c is string => !!c)
          }
        },
        select: { code: true, name: true }
      })
    ]);
    const recordById = new Map(records.map((r) => [r.id, r]));
    const farmById = new Map(farms.map((f) => [f.id, f]));
    const deptName = new Map(departments.map((d) => [d.code, d.name]));

    return {
      items: rows.map((r) => {
        const rec = recordById.get(r.healthRecordId);
        const farm = r.nominative ? farmById.get(r.farmId) : undefined;
        return {
          id: r.id,
          status: r.status,
          createdAt: r.createdAt,
          acknowledgedAt: r.acknowledgedAt,
          closedAt: r.closedAt,
          diseaseCode: r.diseaseCode,
          diseaseLabel: findDisease(r.diseaseCode)?.labelFr ?? r.diseaseCode,
          departmentCode: r.departmentCode,
          departmentName: r.departmentCode
            ? (deptName.get(r.departmentCode) ?? r.departmentCode)
            : null,
          occurredAt: rec?.occurredAt ?? null,
          severity: rec?.disease?.severity ?? null,
          confirmationStatus: rec?.disease?.confirmationStatus ?? null,
          nominative: r.nominative,
          farm: farm
            ? {
                name: farm.name,
                locationCity: farm.locationCity,
                locationSector: farm.locationSector,
                address: farm.address,
                latitude: farm.latitude != null ? Number(farm.latitude) : null,
                longitude: farm.longitude != null ? Number(farm.longitude) : null,
                ownerName: farm.owner?.fullName ?? null,
                ownerPhone: farm.owner?.phone ?? null
              }
            : null
        };
      })
    };
  }

  private async loadInScope(userId: string, referralId: string) {
    const viewer = await this.viewer(userId);
    const row = await this.prisma.authorityCaseReferral.findUnique({
      where: { id: referralId }
    });
    if (!row) throw new NotFoundException("Signalement introuvable");
    if (
      viewer.kind === "institution" &&
      !institutionCoversDepartment(viewer.departmentCodes, row.departmentCode)
    ) {
      // Même réponse qu'un signalement inexistant : ne pas révéler les autres départements.
      throw new NotFoundException("Signalement introuvable");
    }
    return row;
  }

  async acknowledge(userId: string, referralId: string) {
    const row = await this.loadInScope(userId, referralId);
    if (row.status !== AuthorityReferralStatus.open) {
      throw new BadRequestException("Ce signalement est déjà pris en charge.");
    }
    const updated = await this.prisma.authorityCaseReferral.update({
      where: { id: referralId },
      data: {
        status: AuthorityReferralStatus.acknowledged,
        acknowledgedAt: new Date(),
        acknowledgedByUserId: userId
      }
    });
    await this.audit.record({
      actorUserId: userId,
      farmId: row.farmId,
      action: AUDIT_ACTION.authorityCaseReferralUpdated,
      resourceType: "AuthorityCaseReferral",
      resourceId: referralId,
      metadata: { status: "acknowledged" }
    });
    return { id: updated.id, status: updated.status };
  }

  /** Résultat de la visite : confirme ou infirme le cas, puis clôt le signalement. */
  async close(userId: string, referralId: string, input: DiseaseConfirmationInput) {
    const row = await this.loadInScope(userId, referralId);
    if (row.status === AuthorityReferralStatus.closed) {
      throw new BadRequestException("Ce signalement est déjà clos.");
    }
    await this.confirmation.confirmAsAuthority(userId, row.healthRecordId, input);
    const updated = await this.prisma.authorityCaseReferral.update({
      where: { id: referralId },
      data: {
        status: AuthorityReferralStatus.closed,
        closedAt: new Date(),
        closedByUserId: userId,
        ...(row.acknowledgedAt
          ? {}
          : { acknowledgedAt: new Date(), acknowledgedByUserId: userId })
      }
    });
    await this.audit.record({
      actorUserId: userId,
      farmId: row.farmId,
      action: AUDIT_ACTION.authorityCaseReferralUpdated,
      resourceType: "AuthorityCaseReferral",
      resourceId: referralId,
      metadata: { status: "closed", decision: input.decision }
    });
    return { id: updated.id, status: updated.status };
  }
}
