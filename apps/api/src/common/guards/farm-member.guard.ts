import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable
} from "@nestjs/common";
import type { User } from "@prisma/client";
import { FarmAccessService } from "../farm-access.service";

/**
 * Exige que l'utilisateur soit propriétaire ou membre (non archivé) de la
 * ferme `farmId` de l'URL, sans scope métier particulier.
 * 404 « Ferme introuvable » sinon (même réponse que `FarmAccessService`).
 */
@Injectable()
export class FarmMemberGuard implements CanActivate {
  constructor(private readonly farmAccess: FarmAccessService) {}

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
    await this.farmAccess.requireFarmAccess(user.id, farmId);
    return true;
  }
}
