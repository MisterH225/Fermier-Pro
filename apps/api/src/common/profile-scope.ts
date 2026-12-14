import { MembershipRole, Prisma, ProfileType } from "@prisma/client";

/**
 * Cloisonnement de la cloche par profil.
 *
 * Les nouvelles notifications portent `profileType` (profil destinataire).
 * Les lignes antérieures (`profileType` null) sont classées par leur `type`
 * grâce à cette table. Un type absent de la table est une notification de
 * niveau compte (sanction communauté, rapport institution…) : visible partout.
 */
const P = ProfileType;

export const LEGACY_NOTIFICATION_TYPE_PROFILES: Readonly<
  Record<string, readonly ProfileType[]>
> = {
  // Boutique commerçant : acheteur ↔ commerçant
  merchant_order_confirmed: [P.buyer],
  merchant_order_rejected: [P.buyer],
  merchant_order_shipping: [P.buyer],
  merchant_order_delivered: [P.buyer],
  merchant_order_dispute: [P.buyer, P.merchant],
  merchant_order_dispute_resolved: [P.buyer, P.merchant],
  merchant_order_auto_rejected: [P.buyer, P.merchant],
  merchant_order_auto_completed: [P.buyer, P.merchant],
  merchant_order_paid: [P.buyer, P.merchant],

  // Commandes d'aliment au moulin : producteur ↔ moulin (commerçant)
  composition_order_sent: [P.merchant],
  composition_order_accepted: [P.merchant],
  composition_order_paid_mill: [P.merchant],
  composition_order_dispute: [P.merchant],
  composition_order_completed_mill: [P.merchant],
  composition_order_revised: [P.producer],
  composition_order_ready_estimate_updated: [P.producer],
  composition_order_paid: [P.producer],
  composition_order_in_production: [P.producer],
  composition_order_ready: [P.producer],
  composition_order_out_for_delivery: [P.producer],
  composition_order_delivered: [P.producer],
  composition_order_completed: [P.producer],
  composition_order_dispute_resolved: [P.producer, P.merchant],

  // Rations revues par le véto
  feed_composition_vet_review: [P.veterinarian],
  feed_composition_adjustment_rejected: [P.veterinarian],
  feed_composition_validated: [P.producer],
  feed_composition_vet_reviewed: [P.producer],
  feed_composition_adjustment: [P.producer],
  feed_composition_review_cancelled: [P.producer],

  // Rendez-vous vétérinaires
  vet_appointment_proposed: [P.producer],
  vet_appointment_report_submitted: [P.producer],
  vet_appointment_cancelled_vet: [P.producer],
  vet_appointment_refused_by_producer: [P.veterinarian],
  vet_appointment_cancelled_producer: [P.veterinarian],
  vet_appointment_completed: [P.producer, P.veterinarian],

  // Badge sanitaire
  health_badge_expiry_producer: [P.producer],
  health_badge_expiry_vet: [P.veterinarian],

  // Alertes de ferme (gestion d'élevage)
  smart_alert: [P.producer, P.technician]
};

const LEGACY_MAPPED_TYPES = Object.keys(LEGACY_NOTIFICATION_TYPE_PROFILES);

export function legacyTypesForProfile(profileType: ProfileType): string[] {
  return LEGACY_MAPPED_TYPES.filter((t) =>
    LEGACY_NOTIFICATION_TYPE_PROFILES[t].includes(profileType)
  );
}

/**
 * Filtre Prisma des notifications visibles pour le profil actif.
 * Sans profil actif (anciens clients sans `X-Profile-Id`) : comportement
 * inchangé, toutes les notifications du compte.
 */
export function userNotificationWhereForProfile(
  userId: string,
  profileType: ProfileType | null | undefined
): Prisma.UserNotificationWhereInput {
  if (!profileType) {
    return { userId };
  }
  return {
    userId,
    OR: [
      { profileType },
      {
        profileType: null,
        type: { in: legacyTypesForProfile(profileType) }
      },
      { profileType: null, type: { notIn: LEGACY_MAPPED_TYPES } }
    ]
  };
}

/**
 * Profil par lequel un utilisateur voit une ferme : propriétaire → producteur,
 * sinon selon son rôle de membre (véto, technicien, collaborateur).
 */
export function profileTypeForFarmRelation(
  isOwner: boolean,
  roles: readonly MembershipRole[]
): ProfileType {
  if (isOwner) {
    return ProfileType.producer;
  }
  if (roles.includes(MembershipRole.owner) || roles.includes(MembershipRole.manager)) {
    return ProfileType.producer;
  }
  if (roles.includes(MembershipRole.worker)) {
    return ProfileType.technician;
  }
  if (roles.includes(MembershipRole.veterinarian)) {
    return ProfileType.veterinarian;
  }
  return ProfileType.producer;
}

/** Rôles de membre qui rendent une ferme visible depuis un profil donné. */
export function membershipRolesForProfile(
  profileType: ProfileType
): MembershipRole[] {
  switch (profileType) {
    case ProfileType.veterinarian:
      return [MembershipRole.veterinarian];
    case ProfileType.technician:
      return [MembershipRole.worker];
    default:
      return [MembershipRole.owner, MembershipRole.manager, MembershipRole.viewer];
  }
}

/** Données minimales d'un salon pour savoir de quel profil il relève. */
export type ChatRoomScopeInput = {
  kind: "farm" | "direct" | "feed_composition";
  /** Relation de l'utilisateur à la ferme du salon (salon d'équipe). */
  farm?: { isOwner: boolean; roles: MembershipRole[] } | null;
  marketplaceListing?: { sellerUserId: string; farmId: string | null } | null;
  merchantProductOwnerUserId?: string | null;
  savedCompositionCreatorUserId?: string | null;
  vetConsultationOpenedByUserId?: string | null;
};

/**
 * Profils sous lesquels un salon s'affiche pour `userId`.
 * `null` = discussion directe sans contexte : visible sur tous les profils.
 */
export function chatRoomProfileTypes(
  room: ChatRoomScopeInput,
  userId: string
): ProfileType[] | null {
  if (room.kind === "farm") {
    if (!room.farm) {
      return null;
    }
    return [profileTypeForFarmRelation(room.farm.isOwner, room.farm.roles)];
  }
  if (room.kind === "feed_composition") {
    const isProducerSide =
      room.savedCompositionCreatorUserId === userId ||
      room.vetConsultationOpenedByUserId === userId;
    return [isProducerSide ? ProfileType.producer : ProfileType.veterinarian];
  }
  if (room.marketplaceListing) {
    if (room.marketplaceListing.sellerUserId !== userId) {
      return [ProfileType.buyer];
    }
    return room.marketplaceListing.farmId
      ? [ProfileType.producer]
      : [ProfileType.producer, ProfileType.merchant];
  }
  if (room.merchantProductOwnerUserId) {
    return [
      room.merchantProductOwnerUserId === userId
        ? ProfileType.merchant
        : ProfileType.buyer
    ];
  }
  return null;
}
