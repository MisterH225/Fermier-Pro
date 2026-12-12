import type { ProfileType } from "@fermier/types";
import { semantic } from "../../theme/tokens";

const PROFILE_AVATAR_COLORS: Record<ProfileType, string> = {
  producer: semantic.dataviz.green.solid,
  veterinarian: semantic.status.info.vivid,
  technician: semantic.dataviz.violet.solid,
  buyer: semantic.status.warning.vivid,
  merchant: semantic.status.warning.text
};

const LIKER_PLACEHOLDER_COLORS = [
  semantic.dataviz.green.solid,
  semantic.status.info.vivid,
  semantic.dataviz.violet.solid,
  semantic.status.warning.vivid,
  semantic.dataviz.green.solid
];

export function displayInitials(name: string | null | undefined): string {
  const trimmed = name?.trim();
  if (!trimmed) {
    return "?";
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export function formatFeedTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "";
  }
}

export function avatarColorForProfileType(profileType: ProfileType): string {
  return PROFILE_AVATAR_COLORS[profileType] ?? semantic.textSubtle;
}

export function likerPlaceholderColor(index: number): string {
  return LIKER_PLACEHOLDER_COLORS[index % LIKER_PLACEHOLDER_COLORS.length]!;
}

export function resolveAuthorDisplayName(input: {
  isAnonymous: boolean;
  authorDisplayName: string | null;
  authorRegion: string | null;
  fallback?: string;
}): string {
  if (input.isAnonymous) {
    return input.authorRegion ?? input.fallback ?? "Région";
  }
  return input.authorDisplayName ?? input.fallback ?? "Membre";
}
