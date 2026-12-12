import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { UserNotificationsService } from "../user-notifications/user-notifications.service";
import {
  institutionCoversDepartment,
  referralDiseaseCode
} from "./authority-referral.pure";
import { findDisease } from "./disease-catalogue";

/**
 * Crée le signalement d'un cas de maladie à déclaration obligatoire et prévient
 * les directions départementales qui couvrent la ferme. Un seul signalement par cas.
 * Le message poussé ne contient jamais le nom de la ferme : le détail est dans la console.
 */
@Injectable()
export class AuthorityReferralTrigger {
  private readonly logger = new Logger(AuthorityReferralTrigger.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: UserNotificationsService
  ) {}

  /** Ne lève jamais : un échec de signalement ne doit pas bloquer la saisie du cas. */
  async onCaseChanged(recordId: string): Promise<void> {
    try {
      await this.process(recordId);
    } catch (err) {
      this.logger.warn(
        `Signalement non créé pour ${recordId} : ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  private async process(recordId: string) {
    const existing = await this.prisma.authorityCaseReferral.findUnique({
      where: { healthRecordId: recordId },
      select: { id: true }
    });
    if (existing) return;

    const rec = await this.prisma.farmHealthRecord.findUnique({
      where: { id: recordId },
      select: {
        id: true,
        farmId: true,
        disease: {
          select: {
            suspectedDiseaseCode: true,
            confirmationStatus: true,
            confirmedDiseaseCode: true
          }
        },
        farm: {
          select: {
            departmentCode: true,
            authorityShareConsentAt: true,
            department: { select: { name: true } }
          }
        }
      }
    });
    if (!rec?.disease || !rec.farm) return;
    const diseaseCode = referralDiseaseCode(rec.disease);
    if (!diseaseCode) return;

    const departmentCode = rec.farm.departmentCode ?? null;
    const recipients = (
      await this.prisma.institutionConsoleUser.findMany({
        where: { isActive: true, receivesCaseReferrals: true },
        select: { userId: true, departmentCodes: true }
      })
    ).filter((r) =>
      institutionCoversDepartment(r.departmentCodes, departmentCode)
    );

    let referralId: string;
    try {
      const created = await this.prisma.authorityCaseReferral.create({
        data: {
          healthRecordId: recordId,
          farmId: rec.farmId,
          departmentCode,
          diseaseCode,
          nominative: rec.farm.authorityShareConsentAt != null,
          recipientsCount: recipients.length
        },
        select: { id: true }
      });
      referralId = created.id;
    } catch {
      // Course entre deux mises à jour du même cas : l'autre a créé le signalement.
      return;
    }

    const disease = findDisease(diseaseCode)?.labelFr ?? diseaseCode;
    const place = rec.farm.department?.name ?? "département non renseigné";
    const confirmed = rec.disease.confirmationStatus === "confirmed";
    const title = confirmed
      ? `Cas confirmé : ${disease}`
      : `Suspicion : ${disease}`;
    const body = `${place}. Détails et suite à donner dans la console FermierPro.`;
    await Promise.all(
      recipients.map((r) =>
        this.notifications.notify(r.userId, title, body, {
          type: "authority_case_referral",
          referralId
        })
      )
    );
  }
}
