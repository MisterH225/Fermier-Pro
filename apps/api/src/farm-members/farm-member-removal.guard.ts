import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable
} from "@nestjs/common";
import type { User } from "@prisma/client";
import { FarmAccessService } from "../common/farm-access.service";
import { FARM_SCOPE } from "../common/farm-scopes.constants";
import { PrismaService } from "../prisma/prisma.service";

/**
 * Garde de `DELETE /farms/:farmId/members/:membershipId`.
 *
 * Reprend exactement les règles de `FarmMembersService.remove()` au niveau garde :
 * - l'acteur doit avoir accès à la ferme ;
 * - retirer un autre membre exige le scope `invitations.manage`
 *   (même règle que `FarmScopesGuard` + `@RequireFarmScopes(invitationsManage)`) ;
 * - quitter la ferme soi-même reste permis sans ce scope (bouton
 *   « Quitter la ferme » de l'app mobile).
 */
@Injectable()
export class FarmMemberRemovalGuard implements CanActivate {
  constructor(
    private readonly farmAccess: FarmAccessService,
    private readonly prisma: PrismaService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      user?: User;
      params?: { farmId?: string; membershipId?: string };
    }>();
    const user = req.user;
    if (!user) {
      throw new ForbiddenException("Session requise");
    }
    const farmId = req.params?.farmId;
    const membershipId = req.params?.membershipId;
    if (!farmId || !membershipId) {
      throw new BadRequestException(
        "farmId / membershipId manquants pour verifier les permissions"
      );
    }

    await this.farmAccess.requireFarmAccess(user.id, farmId);

    const row = await this.prisma.farmMembership.findFirst({
      where: { id: membershipId, farmId },
      select: { userId: true }
    });
    if (row && row.userId === user.id) {
      // Départ volontaire : règles propriétaire vérifiées par le service.
      return true;
    }

    await this.farmAccess.requireFarmScopes(user.id, farmId, [
      FARM_SCOPE.invitationsManage
    ]);
    return true;
  }
}
