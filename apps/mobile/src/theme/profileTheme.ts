/**
 * @deprecated Utiliser `roleAccents[roleKeyForProfileType(type)].accent` (theme/tokens).
 */
import { roleAccents, roleKeyForProfileType } from "./tokens";

export type ProfileThemeKind = "producer" | "veterinarian" | "technician" | "buyer" | "merchant";

export function profileAccentColor(type: string | undefined): string {
  return roleAccents[roleKeyForProfileType(type)].accent;
}
