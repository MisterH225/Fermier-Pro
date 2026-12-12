import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { User } from "@prisma/client";
import { AUDIT_ACTION } from "../common/audit.constants";
import { AuditService } from "../common/audit.service";
import { PrismaService } from "../prisma/prisma.service";

/**
 * Accord de l'éleveur (propriétaire de la ferme) pour transmettre nominativement
 * ses suspicions de maladies à déclaration obligatoire aux services vétérinaires.
 * Sans accord, le signalement part quand même, mais sans identité ni localisation précise.
 */
@Injectable()
export class AuthorityConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async get(farmId: string) {
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      select: { authorityShareConsentAt: true }
    });
    if (!farm) throw new NotFoundException("Ferme introuvable");
    return {
      consent: farm.authorityShareConsentAt != null,
      consentAt: farm.authorityShareConsentAt
    };
  }

  async set(user: User, farmId: string, consent: boolean) {
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      select: { ownerId: true }
    });
    if (!farm) throw new NotFoundException("Ferme introuvable");
    if (farm.ownerId !== user.id) {
      throw new ForbiddenException(
        "Seul le propriétaire de la ferme peut donner ou retirer cet accord."
      );
    }
    const updated = await this.prisma.farm.update({
      where: { id: farmId },
      data: consent
        ? { authorityShareConsentAt: new Date(), authorityShareConsentByUserId: user.id }
        : { authorityShareConsentAt: null, authorityShareConsentByUserId: null },
      select: { authorityShareConsentAt: true }
    });
    await this.audit.record({
      actorUserId: user.id,
      farmId,
      action: AUDIT_ACTION.farmAuthorityShareConsent,
      resourceType: "Farm",
      resourceId: farmId,
      metadata: { consent }
    });
    return {
      consent: updated.authorityShareConsentAt != null,
      consentAt: updated.authorityShareConsentAt
    };
  }
}
