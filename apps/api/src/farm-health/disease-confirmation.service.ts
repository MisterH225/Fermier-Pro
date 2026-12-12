import {
  ForbiddenException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import type { User } from "@prisma/client";
import {
  DiseaseConfirmationStatus,
  FarmHealthRecordKind,
  MembershipRole,
  VetVerificationStatus
} from "@prisma/client";
import { AUDIT_ACTION } from "../common/audit.constants";
import { AuditService } from "../common/audit.service";
import { PrismaService } from "../prisma/prisma.service";
import { AuthorityReferralTrigger } from "./authority-referral.trigger";
import type { DiseaseConfirmationDecision } from "./dto/confirm-disease-case.dto";

export type DiseaseConfirmationSource = "farm_vet" | "admin" | "authority";

export type DiseaseConfirmationInput = {
  decision: DiseaseConfirmationDecision;
  diseaseCode?: string;
  note?: string;
};

/**
 * Seul un vétérinaire dont le profil a été vérifié par la plateforme, et qui
 * est membre (rôle vétérinaire) de la ferme, peut confirmer ou infirmer.
 */
export function canFarmVetConfirm(input: {
  isVetMember: boolean;
  vetVerified: boolean;
}): boolean {
  return input.isVetMember && input.vetVerified;
}

export function confirmationData(
  input: DiseaseConfirmationInput,
  actorUserId: string,
  source: DiseaseConfirmationSource,
  now = new Date()
) {
  const confirmed = input.decision === "confirmed";
  return {
    confirmationStatus: confirmed
      ? DiseaseConfirmationStatus.confirmed
      : DiseaseConfirmationStatus.ruled_out,
    confirmedDiseaseCode: confirmed ? input.diseaseCode ?? null : null,
    confirmedAt: now,
    confirmedByUserId: actorUserId,
    confirmationSource: source,
    confirmationNote: input.note?.trim() || null
  };
}

@Injectable()
export class DiseaseConfirmationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly referrals: AuthorityReferralTrigger
  ) {}

  async confirmAsFarmVet(
    user: User,
    farmId: string,
    recordId: string,
    input: DiseaseConfirmationInput
  ) {
    const [membership, vetProfile] = await Promise.all([
      this.prisma.farmMembership.findFirst({
        where: {
          farmId,
          userId: user.id,
          role: MembershipRole.veterinarian,
          archived: false
        },
        select: { id: true }
      }),
      this.prisma.vetProfile.findUnique({
        where: { userId: user.id },
        select: { verificationStatus: true }
      })
    ]);
    const allowed = canFarmVetConfirm({
      isVetMember: membership != null,
      vetVerified: vetProfile?.verificationStatus === VetVerificationStatus.verified
    });
    if (!allowed) {
      throw new ForbiddenException(
        "Seul un vétérinaire vérifié, membre de la ferme, peut confirmer ou infirmer un cas."
      );
    }
    return this.apply(recordId, farmId, input, user.id, "farm_vet");
  }

  async confirmAsAdmin(
    adminUserId: string,
    recordId: string,
    input: DiseaseConfirmationInput
  ) {
    return this.apply(recordId, null, input, adminUserId, "admin");
  }

  /** Vétérinaire des services de l'État, après visite (signalement). */
  async confirmAsAuthority(
    userId: string,
    recordId: string,
    input: DiseaseConfirmationInput
  ) {
    return this.apply(recordId, null, input, userId, "authority");
  }

  private async apply(
    recordId: string,
    farmId: string | null,
    input: DiseaseConfirmationInput,
    actorUserId: string,
    source: DiseaseConfirmationSource
  ) {
    const rec = await this.prisma.farmHealthRecord.findFirst({
      where: {
        id: recordId,
        kind: FarmHealthRecordKind.disease,
        ...(farmId ? { farmId } : {})
      },
      select: { id: true, farmId: true, disease: { select: { healthRecordId: true } } }
    });
    if (!rec?.disease) {
      throw new NotFoundException("Cas maladie introuvable");
    }

    const data = confirmationData(input, actorUserId, source);
    const detail = await this.prisma.healthDiseaseDetail.update({
      where: { healthRecordId: recordId },
      data
    });

    await this.audit.record({
      actorUserId,
      farmId: rec.farmId,
      action: AUDIT_ACTION.farmDiseaseCaseConfirmation,
      resourceType: "FarmHealthRecord",
      resourceId: recordId,
      metadata: {
        decision: input.decision,
        diseaseCode: data.confirmedDiseaseCode,
        source
      }
    });

    // Un cas confirmé d'une maladie à déclaration obligatoire non encore signalé l'est maintenant.
    await this.referrals.onCaseChanged(recordId);

    return detail;
  }
}
