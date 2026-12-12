import { AccountStatus } from "@prisma/client";

export type AccountBlockReason = "banned" | "suspended";

/**
 * Raison pour laquelle le compte ne peut pas utiliser l'API (HTTP ou WebSocket),
 * ou `null` s'il est actif. Une suspension expirée n'est plus bloquante.
 */
export function accountBlockReason(
  user: { accountStatus: AccountStatus; suspendedUntil: Date | null },
  now: Date = new Date()
): AccountBlockReason | null {
  if (user.accountStatus === AccountStatus.banned) {
    return "banned";
  }
  if (
    user.accountStatus === AccountStatus.suspended &&
    user.suspendedUntil != null &&
    user.suspendedUntil > now
  ) {
    return "suspended";
  }
  return null;
}
