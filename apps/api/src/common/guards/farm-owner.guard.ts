import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import type { User } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

/**
 * Réserve la route au propriétaire de la ferme (`Farm.ownerId`), `farmId` dans l'URL.
 *
 * Même règle que la couche service (transfert, archivage, restauration,
 * suppression) : on n'utilise volontairement pas `FarmScopesGuard` avec `*`,
 * qui laisserait passer les managers et bloquerait les fermes verrouillées
 * en écriture (limite d'abonnement) alors que le propriétaire doit pouvoir
 * archiver / supprimer pour revenir sous la limite.
 */
@Injectable()
export class FarmOwnerGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      user?: User;
      params?: { farmId?: string };
    }>();
    const user = req.user;
    if (!user) {
      throw new ForbiddenException("Session requise");
    }
    const farmId = req.params?.farmId;
    if (!farmId) {
      throw new BadRequestException(
        "farmId manquant pour verifier les permissions"
      );
    }
    const farm = await this.prisma.farm.findFirst({
      where: { id: farmId },
      select: { id: true, ownerId: true }
    });
    if (!farm) {
      throw new NotFoundException("Projet introuvable");
    }
    if (farm.ownerId !== user.id) {
      throw new ForbiddenException("Action réservée au propriétaire du projet");
    }
    return true;
  }
}
