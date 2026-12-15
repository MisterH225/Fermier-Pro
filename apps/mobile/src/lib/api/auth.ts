/**
 * Auth, profils et CGU — extrait de `api.ts` (découpage P3).
 */
import {
  apiDeleteJson,
  apiGetJson,
  apiPatchJson,
  apiPostJson
} from "./http";

export type AuthMePrimaryFarm = {
  id: string;
  name: string;
};

export type FarmStatus = "active" | "archived";

export type CguStatusDto = {
  currentVersion: string;
  acceptedAt: string | null;
  versionAccepted: string | null;
  needsAcceptance: boolean;
  isUpdate: boolean;
};

export type CguCurrentDto = {
  version: string;
  content: string;
  contentUrl: string | null;
  updatedAt: string;
  privacyPolicyContent: string;
};

export type AuthMeUser = {
  id: string;
  supabaseUserId: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  producerHomeFarmName: string | null;
  homeLatitude: number | null;
  homeLongitude: number | null;
  homeLocationLabel: string | null;
  homeLocationSource: "gps" | "manual" | null;
  isActive: boolean;
  accountStatus?: "active" | "suspended" | "banned";
  suspendedReason?: string | null;
  suspendedUntil?: string | null;
  bannedReason?: string | null;
  notificationsEnabled: boolean;
  pushNotificationsRegistered: boolean;
  isOnboarded: boolean;
  onboardingSkipped: boolean;
  cguAcceptedAt: string | null;
  cguVersionAccepted: string | null;
};

export type VetVerificationStatus = "pending" | "verified" | "rejected";

export type VetProfessionalMeDto = {
  profileId: string | null;
  verificationStatus: VetVerificationStatus | null;
  rejectionReason: string | null;
  onboardingComplete: boolean;
};

export type AuthMeResponse = {
  cgu?: CguStatusDto;
  user: AuthMeUser;
  /** Première ferme propriétaire (ordre de création), pour libellé accueil producteur. @deprecated Use activeFarm instead. */
  primaryFarm: AuthMePrimaryFarm | null;
  /** Projet actif sélectionné par l'utilisateur. */
  activeFarm: AuthMePrimaryFarm | null;
  profiles: Array<{
    id: string;
    type: string;
    displayName: string | null;
    isDefault: boolean;
    avatarUrl: string | null;
    profileStatus?: "active" | "suspended" | "banned" | "deactivated";
    profileSuspendedReason?: string | null;
    deactivatedAt?: string | null;
  }>;
  activeProfile: {
    id: string;
    type: string;
    displayName: string | null;
    isDefault: boolean;
    avatarUrl: string | null;
    profileStatus?: "active" | "suspended" | "banned" | "deactivated";
    profileSuspendedReason?: string | null;
    deactivatedAt?: string | null;
  } | null;
  technicianProfile?: {
    profileId: string;
    onboardingComplete: boolean;
    experienceYears: string | null;
  } | null;
  buyerProfile?: {
    profileId: string;
    onboardingComplete: boolean;
    buyerType: string;
    preferredCategories: string[];
  } | null;
  vetProfessional?: VetProfessionalMeDto;
  merchantProfile?: {
    profileId: string;
    subscriptionTier: "free" | "premium" | null;
    merchantKind?: "standard" | "mill";
    shopSkipped: boolean;
    productSkipped: boolean;
    onboardingComplete: boolean;
  } | null;
  producerProfile?: {
    profileId: string;
    subscriptionTier: "free" | "premium" | null;
    subscriptionStatus?:
      | "active"
      | "past_due"
      | "suspended"
      | "cancelled"
      | "trialing"
      | null;
    teamPremiumActive: boolean;
  } | null;
};

export type PatchMeProfilePayload = {
  firstName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
  producerHomeFarmName?: string | null;
  homeLatitude?: number | null;
  homeLongitude?: number | null;
  homeLocationLabel?: string | null;
  homeLocationSource?: "gps" | "manual" | null;
  notificationsEnabled?: boolean;
  expoPushToken?: string | null;
  pushPlatform?: "ios" | "android" | "web" | "unknown" | null;
};

/** GET /api/v1/auth/me (Bearer = access_token Supabase). */
export function fetchCguCurrent(accessToken: string): Promise<CguCurrentDto> {
  return apiGetJson<CguCurrentDto>("/cgu/current", accessToken, null);
}

export function acceptCgu(
  accessToken: string,
  version: string
): Promise<AuthMeResponse> {
  return apiPostJson<AuthMeResponse>(
    "/auth/me/accept-cgu",
    { version },
    accessToken,
    null
  );
}

export function fetchAuthMe(
  accessToken: string,
  activeProfileId?: string
): Promise<AuthMeResponse> {
  return apiGetJson<AuthMeResponse>(
    "/auth/me",
    accessToken,
    activeProfileId ?? null
  );
}

/** DELETE /api/v1/auth/me/account — suppression définitive du compte et des données. */
export function deleteMyAccount(
  accessToken: string
): Promise<{ ok: boolean }> {
  return apiDeleteJson<{ ok: boolean }>("/auth/me/account", accessToken);
}

/** PATCH /api/v1/auth/me/profile — met à jour l’utilisateur courant (sans changer de profil métier). */
export function patchAuthProfile(
  accessToken: string,
  body: PatchMeProfilePayload,
  activeProfileId?: string | null
): Promise<AuthMeResponse> {
  return apiPatchJson<AuthMeResponse>(
    "/auth/me/profile",
    body,
    accessToken,
    activeProfileId ?? undefined
  );
}

/** POST /api/v1/auth/me/phone/check — pré-contrôle avant ajout/changement OTP. */
export function checkPhoneAvailability(
  accessToken: string,
  phone: string
): Promise<{ ok: true; phone: string; mode: "add" | "change" }> {
  return apiPostJson<{ ok: true; phone: string; mode: "add" | "change" }>(
    "/auth/me/phone/check",
    { phone },
    accessToken,
    null
  );
}

/** Type d'un message admin (modération, info, avertissement). */
export type AdminMessageTypeDto = "notification" | "warning" | "info";

export type AdminMessageDto = {
  id: string;
  subject: string;
  message: string;
  type: AdminMessageTypeDto;
  isRead: boolean;
  sentAt: string;
  readAt: string | null;
  admin: { id: string; fullName: string | null; email: string | null };
};

export type AdminMessagesListDto = {
  total: number;
  items: AdminMessageDto[];
};

/** GET /api/v1/auth/me/admin-messages — historique messages admin → utilisateur. */
export function fetchMyAdminMessages(
  accessToken: string
): Promise<AdminMessagesListDto> {
  return apiGetJson<AdminMessagesListDto>("/auth/me/admin-messages", accessToken);
}

/** GET /api/v1/auth/me/admin-messages/unread-count — badge cloche. */
export function fetchMyAdminMessagesUnreadCount(
  accessToken: string
): Promise<{ count: number }> {
  return apiGetJson<{ count: number }>(
    "/auth/me/admin-messages/unread-count",
    accessToken
  );
}

/** PATCH /api/v1/auth/me/admin-messages/:id/read — marque le message comme lu. */
export function markMyAdminMessageRead(
  accessToken: string,
  messageId: string
): Promise<{ ok: boolean }> {
  return apiPatchJson<{ ok: boolean }>(
    `/auth/me/admin-messages/${messageId}/read`,
    {},
    accessToken
  );
}

/** PATCH /api/v1/auth/me/admin-messages/read-all */
export function markAllMyAdminMessagesRead(
  accessToken: string
): Promise<{ updated: number }> {
  return apiPatchJson<{ updated: number }>(
    "/auth/me/admin-messages/read-all",
    {},
    accessToken
  );
}

/** DELETE /api/v1/auth/me/admin-messages/:id — supprime un message admin reçu. */
export function deleteMyAdminMessage(
  accessToken: string,
  messageId: string
): Promise<{ ok: boolean }> {
  return apiDeleteJson<{ ok: boolean }>(
    `/auth/me/admin-messages/${messageId}`,
    accessToken
  );
}

export type UserNotificationDto = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
  readAt: string | null;
};

export type UserNotificationsListDto = {
  total: number;
  items: UserNotificationDto[];
};

/** GET /api/v1/auth/me/notifications — inbox in-app du profil actif. */
export function fetchMyUserNotifications(
  accessToken: string,
  activeProfileId?: string | null
): Promise<UserNotificationsListDto> {
  return apiGetJson<UserNotificationsListDto>(
    "/auth/me/notifications",
    accessToken,
    activeProfileId
  );
}

/** GET /api/v1/auth/me/notifications/unread-count — badge cloche du profil actif. */
export function fetchMyUserNotificationsUnreadCount(
  accessToken: string,
  activeProfileId?: string | null
): Promise<{ count: number }> {
  return apiGetJson<{ count: number }>(
    "/auth/me/notifications/unread-count",
    accessToken,
    activeProfileId
  );
}

/** PATCH /api/v1/auth/me/notifications/:id/read */
export function markMyUserNotificationRead(
  accessToken: string,
  notificationId: string
): Promise<UserNotificationDto> {
  return apiPatchJson<UserNotificationDto>(
    `/auth/me/notifications/${notificationId}/read`,
    {},
    accessToken
  );
}

/** PATCH /api/v1/auth/me/notifications/read-all — profil actif uniquement. */
export function markAllMyUserNotificationsRead(
  accessToken: string,
  activeProfileId?: string | null
): Promise<{ updated: number }> {
  return apiPatchJson<{ updated: number }>(
    "/auth/me/notifications/read-all",
    {},
    accessToken,
    activeProfileId
  );
}

/** DELETE /api/v1/auth/me/notifications/:id */
export function deleteMyUserNotification(
  accessToken: string,
  notificationId: string
): Promise<{ ok: boolean }> {
  return apiDeleteJson<{ ok: boolean }>(
    `/auth/me/notifications/${notificationId}`,
    accessToken
  );
}

/** Types alignés sur Prisma `ProfileType` (premiere connexion mobile). */
export type ProfileTypeChoice =
  | "producer"
  | "technician"
  | "veterinarian"
  | "buyer"
  | "merchant";

export type CreatedProfileDto = {
  id: string;
  type: string;
  displayName: string | null;
  isDefault: boolean;
};

/** POST /api/v1/profiles — sans `X-Profile-Id` (creation du premier profil). */
export function createProfile(
  accessToken: string,
  body: { type: ProfileTypeChoice; displayName?: string }
): Promise<CreatedProfileDto> {
  return apiPostJson<CreatedProfileDto>(
    "/profiles",
    body,
    accessToken,
    null
  );
}

/** Codes machine des blocages de désactivation de profil. */
export type ProfileDeactivationBlockCode =
  | "LAST_ACTIVE_PROFILE"
  | "PRODUCER_FARM_ACTIVE"
  | "BUYER_OPEN_TRANSACTION"
  | "VET_OPEN_APPOINTMENT"
  | "VET_PENDING_WITHDRAWAL"
  | "MERCHANT_ACTIVE_SUBSCRIPTION"
  | "MERCHANT_OPEN_ORDER"
  | "TECHNICIAN_OPEN_TASK"
  | "MODERATION_SANCTION"
  | "ALREADY_DEACTIVATED"
  | "NOT_DEACTIVATED";

export type ProfileDeactivationBlockDto = {
  code: ProfileDeactivationBlockCode;
  message: string;
  count?: number;
  resolveHint?: string | null;
};

export type ProfileDeactivationPreviewDto = {
  profileId: string;
  profileType: ProfileTypeChoice;
  canDeactivate: boolean;
  blocks: ProfileDeactivationBlockDto[];
  effects: {
    willHide: string[];
    willKeep: string[];
  };
};

export type ProfileDeactivateResultDto = {
  profileId: string;
  profileStatus: "deactivated";
  deactivatedAt: string;
  suggestedActiveProfileId: string | null;
};

/** GET /api/v1/profiles/:id/deactivation-preview */
export function fetchDeactivationPreview(
  accessToken: string,
  profileId: string,
  activeProfileId?: string | null
): Promise<ProfileDeactivationPreviewDto> {
  return apiGetJson<ProfileDeactivationPreviewDto>(
    `/profiles/${profileId}/deactivation-preview`,
    accessToken,
    activeProfileId ?? null
  );
}

/** POST /api/v1/profiles/:id/deactivate */
export function deactivateProfile(
  accessToken: string,
  profileId: string,
  body?: { reason?: string },
  activeProfileId?: string | null
): Promise<ProfileDeactivateResultDto> {
  return apiPostJson<ProfileDeactivateResultDto>(
    `/profiles/${profileId}/deactivate`,
    body ?? {},
    accessToken,
    activeProfileId ?? null
  );
}

/** POST /api/v1/profiles/:id/reactivate */
export function reactivateProfile(
  accessToken: string,
  profileId: string,
  activeProfileId?: string | null
): Promise<CreatedProfileDto> {
  return apiPostJson<CreatedProfileDto>(
    `/profiles/${profileId}/reactivate`,
    {},
    accessToken,
    activeProfileId ?? null
  );
}

