import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { SupabaseAdminService } from "../auth/supabase-admin.service";
import { PushNotificationsService } from "../push-notifications/push-notifications.service";
import { FarmMarketplaceLifecycleService } from "../marketplace/farm-marketplace-lifecycle.service";
import { REPORTS_STORAGE_BUCKET } from "../reports/reports.constants";
import {
  reportPdfStoragePath,
  storagePathFromPublicUrl
} from "../common/storage.util";
import { ACTIVE_ESCROW_STATUSES } from "../marketplace/escrow/transaction.utils";
import { FarmDataPurgeService } from "./farm-data-purge.service";
import { userNotificationsForFarmWhere } from "../user-notifications/user-notifications.service";

@Injectable()
export class FarmDeletionService {
  private readonly logger = new Logger(FarmDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly supabaseAdmin: SupabaseAdminService,
    private readonly push: PushNotificationsService,
    private readonly marketplaceLifecycle: FarmMarketplaceLifecycleService,
    private readonly farmDataPurge: FarmDataPurgeService
  ) {}

  async deleteFarm(farmId: string, actorUserId: string): Promise<void> {
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      select: { id: true, name: true, ownerId: true }
    });
    if (!farm) {
      throw new BadRequestException("Projet introuvable");
    }

    const activeEscrow = await this.prisma.marketplaceTransaction.count({
      where: {
        listing: { farmId },
        status: { in: ACTIVE_ESCROW_STATUSES }
      }
    });
    if (activeEscrow > 0) {
      throw new BadRequestException(
        "Projet non supprimable : transaction escrow active sur ce projet. Attendez sa clôture."
      );
    }

    const collaborators = await this.prisma.farmMembership.findMany({
      where: {
        farmId,
        userId: { not: actorUserId }
      },
      select: { userId: true }
    });

    const storagePaths: string[] = [];
    const reportPdfPaths: string[] = [];

    const [expenses, revenues, reports, listings, animals, healthRecords, vetProfiles] =
      await Promise.all([
        this.prisma.farmExpense.findMany({
          where: { farmId },
          select: { attachmentUrl: true }
        }),
        this.prisma.farmRevenue.findMany({
          where: { farmId },
          select: { attachmentUrl: true }
        }),
        this.prisma.farmReport.findMany({
          where: { farmId },
          select: { pdfUrl: true }
        }),
        this.prisma.marketplaceListing.findMany({
          where: { farmId },
          select: { photoUrls: true }
        }),
        this.prisma.animal.findMany({
          where: { farmId },
          select: { photoUrl: true }
        }),
        this.prisma.farmHealthRecord.findMany({
          where: { farmId },
          select: { attachmentUrl: true }
        }),
        this.prisma.vetConsultationAttachment.findMany({
          where: { consultation: { farmId } },
          select: { url: true }
        })
      ]);

    for (const row of expenses) {
      const p = storagePathFromPublicUrl(row.attachmentUrl, "finance-proofs");
      if (p) storagePaths.push(p);
    }
    for (const row of revenues) {
      const p = storagePathFromPublicUrl(row.attachmentUrl, "finance-proofs");
      if (p) storagePaths.push(p);
    }
    for (const row of reports) {
      const p = reportPdfStoragePath(row.pdfUrl);
      if (p) {
        reportPdfPaths.push(p);
      }
    }
    for (const listing of listings) {
      const urls = Array.isArray(listing.photoUrls)
        ? (listing.photoUrls as string[])
        : [];
      for (const url of urls) {
        const p =
          storagePathFromPublicUrl(url, "finance-proofs") ??
          storagePathFromPublicUrl(url, "avatars");
        if (p) storagePaths.push(p);
      }
    }
    for (const animal of animals) {
      const p = storagePathFromPublicUrl(animal.photoUrl, "avatars");
      if (p) storagePaths.push(p);
    }
    for (const record of healthRecords) {
      const p = storagePathFromPublicUrl(record.attachmentUrl, "finance-proofs");
      if (p) storagePaths.push(p);
    }
    for (const att of vetProfiles) {
      const p = storagePathFromPublicUrl(att.url, "finance-proofs");
      if (p) storagePaths.push(p);
    }

    for (const collab of collaborators) {
      void this.push.sendToUser(
        collab.userId,
        "Projet supprimé",
        `Le projet « ${farm.name} » a été supprimé par son propriétaire.`
      );
    }

    try {
      let deleteNotices: Awaited<
        ReturnType<FarmMarketplaceLifecycleService["applyFarmDeleted"]>
      >["notices"] = [];
      await this.prisma.$transaction(
        async (tx) => {
          deleteNotices = await this.farmDataPurge.purgeFarmWithinTransaction(
            tx,
            farmId
          );
          // Cloche : une notification vers une ferme supprimée ouvrirait
          // « Élément introuvable ».
          await tx.userNotification.deleteMany({
            where: userNotificationsForFarmWhere(farmId)
          });
          await tx.farm.delete({ where: { id: farmId } });
        },
        { maxWait: 15_000, timeout: 120_000 }
      );
      this.marketplaceLifecycle.dispatchBuyerNotices(deleteNotices);
    } catch (err) {
      this.logger.error(
        `Farm deletion rollback for farm ${farmId}`,
        err instanceof Error ? err.stack : String(err)
      );
      throw new InternalServerErrorException(
        "La suppression du projet a échoué. Aucune donnée n'a été modifiée."
      );
    }

    try {
      await this.supabaseAdmin.removeStorageObjects("finance-proofs", storagePaths);
      await this.supabaseAdmin.removeStorageObjects("avatars", storagePaths);
      if (reportPdfPaths.length > 0) {
        await this.supabaseAdmin.removeStorageObjects(
          REPORTS_STORAGE_BUCKET,
          reportPdfPaths
        );
      }
    } catch (err) {
      this.logger.warn(
        `Storage cleanup partiel post-suppression ferme ${farmId}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }
}
