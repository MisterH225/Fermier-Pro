/** Ferme visée par une notification (`data.farmId` ou `data.params` JSON). */
export function notificationFarmId(
  notification: { data?: Record<string, unknown> | null }
): string | undefined {
  const direct = notification.data?.farmId;
  if (typeof direct === "string" && direct.trim()) {
    return direct.trim();
  }
  const raw = notification.data?.params;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as { farmId?: unknown } | null;
      if (parsed && typeof parsed.farmId === "string" && parsed.farmId.trim()) {
        return parsed.farmId.trim();
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}
