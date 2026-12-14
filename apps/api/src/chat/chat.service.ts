import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import type { MembershipRole, Prisma, ProfileType, User } from "@prisma/client";
import { ChatRoomKind } from "@prisma/client";
import { FarmAccessService } from "../common/farm-access.service";
import { chatRoomProfileTypes } from "../common/profile-scope";
import { PrismaService } from "../prisma/prisma.service";
import { PushNotificationsService } from "../push-notifications/push-notifications.service";
import {
  buildFarmInvitationMessageBody,
  parseFarmInvitationMessageBody,
  type FarmInvitationChatPayload
} from "./chat-invitation-message";
import {
  buildMarketplaceOfferMessageBody,
  marketplaceOfferMessagePreview,
  parseMarketplaceOfferMessageBody,
  type MarketplaceOfferChatPayload
} from "./chat-offer-message";
import {
  buildFeedCompositionCardBody,
  feedCompositionCardPreview,
  parseFeedCompositionCardBody,
  type FeedCompositionCardPayload
} from "./chat-composition-message";
import { ChatPhoneSecurityService } from "./chat-phone-security.service";

function directKeyForPair(userIdA: string, userIdB: string): string {
  return [userIdA, userIdB].sort().join("_");
}

/**
 * Clé unique pour un canal dédié à une annonce marketplace.
 * Format : "listing:{listingId}:{sortedUserId1}_{sortedUserId2}"
 *
 * Garantit qu'une paire acheteur↔vendeur a un canal distinct pour
 * chaque annonce, évitant le mélange des discussions multi-offres.
 */
function directKeyForListing(
  userIdA: string,
  userIdB: string,
  listingId: string
): string {
  const pair = [userIdA, userIdB].sort().join("_");
  return `listing:${listingId}:${pair}`;
}

function directKeyForMerchantProduct(
  userIdA: string,
  userIdB: string,
  productId: string
): string {
  const pair = [userIdA, userIdB].sort().join("_");
  return `merchant-product:${productId}:${pair}`;
}

/** Clé unique producteur↔véto pour une composition. */
function directKeyForComposition(
  userIdA: string,
  userIdB: string,
  compositionId: string
): string {
  const pair = [userIdA, userIdB].sort().join("_");
  return `composition:${compositionId}:${pair}`;
}

const ROOM_LIST_INCLUDE = {
  farm: { select: { id: true, name: true } },
  marketplaceListing: {
    select: {
      id: true,
      title: true,
      category: true,
      currency: true,
      pricePerKg: true,
      photoUrls: true,
      totalWeightKg: true
    }
  },
  merchantProduct: {
    select: {
      id: true,
      name: true,
      price: true,
      currency: true,
      photoUrls: true
    }
  },
  savedComposition: {
    select: {
      id: true,
      stage: true,
      status: true,
      farmId: true,
      totalCostXof: true
    }
  },
  vetConsultation: {
    select: {
      id: true,
      subject: true,
      status: true,
      farmId: true
    }
  },
  members: {
    include: {
      user: { select: { id: true, fullName: true } }
    }
  },
  messages: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    include: {
      sender: { select: { id: true, fullName: true } }
    }
  }
} satisfies Prisma.ChatRoomInclude;

type RoomWithListInclude = Prisma.ChatRoomGetPayload<{
  include: typeof ROOM_LIST_INCLUDE;
}>;

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly farmAccess: FarmAccessService,
    private readonly phoneSecurity: ChatPhoneSecurityService,
    private readonly push: PushNotificationsService
  ) {}

  async assertRoomMember(userId: string, roomId: string) {
    const m = await this.prisma.chatRoomMember.findFirst({
      where: { roomId, userId }
    });
    if (!m) {
      throw new ForbiddenException("Acces au salon refuse");
    }
  }

  private parsePhotoUrls(raw: unknown): string[] {
    if (Array.isArray(raw)) {
      return raw.filter((u): u is string => typeof u === "string");
    }
    return [];
  }

  private mapListingSummary(
    listing: RoomWithListInclude["marketplaceListing"]
  ) {
    if (!listing) {
      return null;
    }
    return {
      id: listing.id,
      title: listing.title,
      category: listing.category,
      currency: listing.currency,
      pricePerKg: listing.pricePerKg?.toNumber() ?? null,
      totalWeightKg: listing.totalWeightKg?.toNumber() ?? null,
      photoUrls: this.parsePhotoUrls(listing.photoUrls)
    };
  }

  private mapMessagePreview(
    msg: RoomWithListInclude["messages"][number] | null | undefined
  ) {
    if (!msg) {
      return null;
    }
    const offer = parseMarketplaceOfferMessageBody(msg.body);
    const composition = parseFeedCompositionCardBody(msg.body);
    const previewBody = offer
      ? marketplaceOfferMessagePreview(offer)
      : composition
        ? feedCompositionCardPreview(composition)
        : msg.body;
    return {
      id: msg.id,
      body: previewBody,
      createdAt: msg.createdAt,
      sender: {
        id: msg.sender.id,
        fullName: msg.sender.fullName
      }
    };
  }

  private async countUnreadMessages(
    roomId: string,
    userId: string,
    lastReadAt: Date | null | undefined
  ): Promise<number> {
    return this.prisma.chatMessage.count({
      where: {
        roomId,
        senderUserId: { not: userId },
        ...(lastReadAt ? { createdAt: { gt: lastReadAt } } : {})
      }
    });
  }

  private mapRoomForClient(
    room: RoomWithListInclude,
    forUserId: string,
    unreadCount: number
  ) {
    const isMember = room.members.some((m) => m.userId === forUserId);
    if (!isMember) {
      throw new ForbiddenException("Acces au salon refuse");
    }
    const lastMsg = room.messages[0];
    return {
      id: room.id,
      kind: room.kind,
      farmId: room.farmId,
      directKey: room.directKey,
      title: room.title,
      marketplaceListingId: room.marketplaceListingId,
      savedCompositionId: room.savedCompositionId,
      vetConsultationId: room.vetConsultationId,
      farm: room.farm,
      marketplaceListing: this.mapListingSummary(room.marketplaceListing),
      savedComposition: room.savedComposition
        ? {
            id: room.savedComposition.id,
            stage: room.savedComposition.stage,
            status: room.savedComposition.status,
            farmId: room.savedComposition.farmId,
            totalCostXof: Number(room.savedComposition.totalCostXof)
          }
        : null,
      vetConsultation: room.vetConsultation
        ? {
            id: room.vetConsultation.id,
            subject: room.vetConsultation.subject,
            status: room.vetConsultation.status,
            farmId: room.vetConsultation.farmId
          }
        : null,
      unreadCount,
      members: room.members.map((m) => ({
        userId: m.userId,
        user: {
          id: m.user.id,
          fullName: m.user.fullName
        }
      })),
      messages: lastMsg ? [this.mapMessagePreview(lastMsg)!] : []
    };
  }

  private async loadRoomForUser(forUserId: string, roomId: string) {
    const room = await this.prisma.chatRoom.findFirst({
      where: { id: roomId },
      include: ROOM_LIST_INCLUDE
    });
    if (!room) {
      throw new NotFoundException("Salon introuvable");
    }
    const membership = room.members.find((m) => m.userId === forUserId);
    if (!membership) {
      throw new ForbiddenException("Acces au salon refuse");
    }
    const unreadCount = await this.countUnreadMessages(
      room.id,
      forUserId,
      membership.lastReadAt
    );
    return this.mapRoomForClient(room, forUserId, unreadCount);
  }

  async ensureFarmRoom(user: User, farmId: string) {
    await this.farmAccess.requireFarmAccess(user.id, farmId);
    let room = await this.prisma.chatRoom.findUnique({
      where: { farmId }
    });
    if (!room) {
      room = await this.prisma.chatRoom.create({
        data: {
          kind: ChatRoomKind.farm,
          farmId,
          title: null
        }
      });
    }
    await this.prisma.chatRoomMember.upsert({
      where: {
        roomId_userId: { roomId: room.id, userId: user.id }
      },
      create: { roomId: room.id, userId: user.id },
      update: {}
    });
    return this.loadRoomForUser(user.id, room.id);
  }

  async ensureDirectRoom(
    user: User,
    peerUserId: string,
    marketplaceListingId?: string,
    merchantProductId?: string
  ) {
    if (peerUserId === user.id) {
      throw new BadRequestException("Conversation directe invalide");
    }
    const peer = await this.prisma.user.findUnique({
      where: { id: peerUserId }
    });
    if (!peer) {
      throw new NotFoundException("Utilisateur introuvable");
    }

    let listingTitle: string | null = null;
    if (marketplaceListingId) {
      const listing = await this.prisma.marketplaceListing.findUnique({
        where: { id: marketplaceListingId },
        select: { id: true, title: true, sellerUserId: true }
      });
      if (!listing) {
        throw new NotFoundException("Annonce introuvable");
      }
      const participants = new Set([listing.sellerUserId, user.id, peerUserId]);
      if (!participants.has(listing.sellerUserId)) {
        throw new BadRequestException("Contexte annonce invalide");
      }
      listingTitle = listing.title;
    }

    let productTitle: string | null = null;
    if (merchantProductId) {
      const product = await this.prisma.merchantProduct.findUnique({
        where: { id: merchantProductId },
        select: {
          id: true,
          name: true,
          shop: { select: { merchantProfile: { select: { userId: true } } } }
        }
      });
      if (!product) {
        throw new NotFoundException("Produit introuvable");
      }
      const sellerId = product.shop.merchantProfile.userId;
      const participants = new Set([sellerId, user.id, peerUserId]);
      if (!participants.has(sellerId)) {
        throw new BadRequestException("Contexte produit invalide");
      }
      productTitle = product.name;
    }

    const key = marketplaceListingId
      ? directKeyForListing(user.id, peerUserId, marketplaceListingId)
      : merchantProductId
        ? directKeyForMerchantProduct(user.id, peerUserId, merchantProductId)
        : directKeyForPair(user.id, peerUserId);

    let room = await this.prisma.chatRoom.findUnique({
      where: { directKey: key }
    });
    if (!room) {
      try {
        room = await this.prisma.chatRoom.create({
          data: {
            kind: ChatRoomKind.direct,
            directKey: key,
            title: listingTitle ?? productTitle,
            marketplaceListingId: marketplaceListingId ?? null,
            merchantProductId: merchantProductId ?? null,
            members: {
              create: [{ userId: user.id }, { userId: peerUserId }]
            }
          }
        });
      } catch {
        room = await this.prisma.chatRoom.findUnique({
          where: { directKey: key }
        });
        if (!room) {
          throw new BadRequestException("Creation du salon impossible");
        }
      }
    } else {
      await this.prisma.chatRoomMember.upsert({
        where: { roomId_userId: { roomId: room.id, userId: user.id } },
        create: { roomId: room.id, userId: user.id },
        update: {}
      });
      await this.prisma.chatRoomMember.upsert({
        where: { roomId_userId: { roomId: room.id, userId: peerUserId } },
        create: { roomId: room.id, userId: peerUserId },
        update: {}
      });
    }
    return this.loadRoomForUser(user.id, room.id);
  }

  /**
   * Salons de l'utilisateur. Avec un profil actif, seuls les salons qui
   * relèvent de ce profil sont renvoyés (les discussions directes sans
   * contexte restent visibles partout).
   */
  async listRooms(user: User, profileType?: ProfileType | null) {
    const allMemberships = await this.prisma.chatRoomMember.findMany({
      where: { userId: user.id },
      include: {
        room: { include: ROOM_LIST_INCLUDE }
      },
      orderBy: { joinedAt: "desc" }
    });

    const visibleRoomIds = profileType
      ? await this.roomIdsVisibleForProfile(
          user.id,
          allMemberships.map((m) => m.roomId),
          profileType
        )
      : null;
    const memberships = visibleRoomIds
      ? allMemberships.filter((m) => visibleRoomIds.has(m.roomId))
      : allMemberships;

    const mapped = await Promise.all(
      memberships.map(async (m) => {
        const unreadCount = await this.countUnreadMessages(
          m.room.id,
          user.id,
          m.lastReadAt
        );
        return this.mapRoomForClient(m.room, user.id, unreadCount);
      })
    );

    return mapped.sort((a, b) => {
      const ta = a.messages[0]?.createdAt
        ? new Date(a.messages[0].createdAt).getTime()
        : 0;
      const tb = b.messages[0]?.createdAt
        ? new Date(b.messages[0].createdAt).getTime()
        : 0;
      return tb - ta;
    });
  }

  /** Profil appartenant à l'utilisateur, ou null (en-tête absent ou étranger). */
  findOwnProfile(userId: string, profileId: string) {
    return this.prisma.profile.findFirst({
      where: { id: profileId, userId },
      select: { type: true }
    });
  }

  private async roomIdsVisibleForProfile(
    userId: string,
    roomIds: string[],
    profileType: ProfileType
  ): Promise<Set<string>> {
    if (roomIds.length === 0) {
      return new Set();
    }
    const rooms = await this.prisma.chatRoom.findMany({
      where: { id: { in: roomIds } },
      select: {
        id: true,
        kind: true,
        farmId: true,
        marketplaceListing: { select: { sellerUserId: true, farmId: true } },
        merchantProduct: {
          select: {
            shop: { select: { merchantProfile: { select: { userId: true } } } }
          }
        },
        savedComposition: { select: { createdByUserId: true } },
        vetConsultation: { select: { openedByUserId: true } }
      }
    });
    const farmIds = [
      ...new Set(rooms.map((r) => r.farmId).filter((id): id is string => !!id))
    ];
    const farms = farmIds.length
      ? await this.prisma.farm.findMany({
          where: { id: { in: farmIds } },
          select: {
            id: true,
            ownerId: true,
            memberships: { where: { userId }, select: { role: true } }
          }
        })
      : [];
    const farmRelation = new Map<
      string,
      { isOwner: boolean; roles: MembershipRole[] }
    >(
      farms.map((f) => [
        f.id,
        {
          isOwner: f.ownerId === userId,
          roles: f.memberships.map((m) => m.role)
        }
      ])
    );

    const visible = new Set<string>();
    for (const r of rooms) {
      const types = chatRoomProfileTypes(
        {
          kind: r.kind,
          farm: r.farmId ? farmRelation.get(r.farmId) ?? null : null,
          marketplaceListing: r.marketplaceListing,
          merchantProductOwnerUserId:
            r.merchantProduct?.shop.merchantProfile.userId ?? null,
          savedCompositionCreatorUserId:
            r.savedComposition?.createdByUserId ?? null,
          vetConsultationOpenedByUserId:
            r.vetConsultation?.openedByUserId ?? null
        },
        userId
      );
      if (types === null || types.includes(profileType)) {
        visible.add(r.id);
      }
    }
    return visible;
  }

  async getRoom(user: User, roomId: string) {
    await this.assertRoomMember(user.id, roomId);
    return this.loadRoomForUser(user.id, roomId);
  }

  async markRoomRead(user: User, roomId: string) {
    await this.assertRoomMember(user.id, roomId);
    await this.prisma.chatRoomMember.update({
      where: {
        roomId_userId: { roomId, userId: user.id }
      },
      data: { lastReadAt: new Date() }
    });
    return { ok: true as const };
  }

  async listMessages(user: User, roomId: string, cursor?: string, take = 50) {
    await this.assertRoomMember(user.id, roomId);
    const lim = Math.min(Math.max(take, 1), 100);
    const include = {
      sender: { select: { id: true, fullName: true } }
    };
    if (cursor) {
      const ref = await this.prisma.chatMessage.findFirst({
        where: { id: cursor, roomId }
      });
      if (!ref) {
        throw new BadRequestException("Curseur invalide");
      }
      return this.prisma.chatMessage.findMany({
        where: {
          roomId,
          OR: [
            { createdAt: { lt: ref.createdAt } },
            {
              AND: [
                { createdAt: ref.createdAt },
                { id: { lt: ref.id } }
              ]
            }
          ]
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: lim,
        include
      });
    }
    return this.prisma.chatMessage.findMany({
      where: { roomId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: lim,
      include
    });
  }

  async createMessage(senderId: string, roomId: string, body: string) {
    const trimmed = body.trim();
    if (!trimmed) {
      throw new BadRequestException("Message vide");
    }
    await this.assertRoomMember(senderId, roomId);
    const room = await this.prisma.chatRoom.findUnique({
      where: { id: roomId },
      select: { farmId: true }
    });
    const sanitized = await this.phoneSecurity.sanitizeMessageText(
      senderId,
      room?.farmId ?? null,
      trimmed
    );
    return this.prisma.chatMessage.create({
      data: {
        roomId,
        senderUserId: senderId,
        body: sanitized.body,
        wasModified: sanitized.wasModified,
        modificationType: sanitized.modificationType ?? undefined
      },
      include: {
        sender: { select: { id: true, fullName: true } }
      }
    });
  }

  /** Notifie les autres membres du salon (hors expéditeur). */
  notifyPeersOfNewMessage(
    senderId: string,
    roomId: string,
    body: string
  ): void {
    const preview =
      body.length > 120 ? `${body.slice(0, 117).trimEnd()}…` : body;
    void this.prisma.chatRoomMember
      .findMany({
        where: { roomId, userId: { not: senderId } },
        select: { userId: true }
      })
      .then((members) => {
        for (const member of members) {
          void this.push.sendToUser(
            member.userId,
            "Nouveau message",
            preview,
            { type: "chat_message", roomId }
          );
        }
      })
      .catch(() => undefined);
  }

  async postFarmInvitationMessage(
    roomId: string,
    senderId: string,
    payload: FarmInvitationChatPayload
  ) {
    await this.assertRoomMember(senderId, roomId);
    const body = buildFarmInvitationMessageBody(payload);
    return this.prisma.chatMessage.create({
      data: {
        roomId,
        senderUserId: senderId,
        body
      },
      include: {
        sender: { select: { id: true, fullName: true } }
      }
    });
  }

  /** Met à jour le statut des cartes invitation JSON dans les salons. */
  async syncFarmInvitationMessageStatus(
    invitationId: string,
    status: "accepted" | "rejected"
  ): Promise<void> {
    const needle = `"invitationId":"${invitationId}"`;
    const messages = await this.prisma.chatMessage.findMany({
      where: { body: { contains: needle } },
      select: { id: true, body: true }
    });
    for (const msg of messages) {
      const parsed = parseFarmInvitationMessageBody(msg.body);
      if (!parsed || parsed.invitationId !== invitationId) {
        continue;
      }
      if (parsed.status === status) {
        continue;
      }
      const next: FarmInvitationChatPayload = { ...parsed, status };
      await this.prisma.chatMessage.update({
        where: { id: msg.id },
        data: { body: buildFarmInvitationMessageBody(next) }
      });
    }
  }

  async postMarketplaceOfferMessage(
    roomId: string,
    senderId: string,
    payload: MarketplaceOfferChatPayload
  ) {
    await this.assertRoomMember(senderId, roomId);
    const body = buildMarketplaceOfferMessageBody(payload);
    return this.prisma.chatMessage.create({
      data: {
        roomId,
        senderUserId: senderId,
        body
      },
      include: {
        sender: { select: { id: true, fullName: true } }
      }
    });
  }

  /**
   * Salon dédié producteur ↔ véto pour une SavedComposition.
   * kind=feed_composition, ancré savedCompositionId + vetConsultationId.
   */
  async ensureCompositionReviewRoom(params: {
    producerUserId: string;
    veterinarianUserId: string;
    compositionId: string;
    consultationId: string;
    title: string;
  }) {
    const {
      producerUserId,
      veterinarianUserId,
      compositionId,
      consultationId,
      title
    } = params;
    if (producerUserId === veterinarianUserId) {
      throw new BadRequestException("Salon composition invalide");
    }
    const key = directKeyForComposition(
      producerUserId,
      veterinarianUserId,
      compositionId
    );

    let room = await this.prisma.chatRoom.findUnique({
      where: { directKey: key }
    });
    if (!room) {
      try {
        room = await this.prisma.chatRoom.create({
          data: {
            kind: ChatRoomKind.feed_composition,
            directKey: key,
            title,
            savedCompositionId: compositionId,
            vetConsultationId: consultationId,
            members: {
              create: [
                { userId: producerUserId },
                { userId: veterinarianUserId }
              ]
            }
          }
        });
      } catch {
        room = await this.prisma.chatRoom.findUnique({
          where: { directKey: key }
        });
        if (!room) {
          throw new BadRequestException("Création du salon composition impossible");
        }
      }
    } else {
      await this.prisma.chatRoom.update({
        where: { id: room.id },
        data: {
          savedCompositionId: compositionId,
          vetConsultationId: consultationId,
          title
        }
      });
      for (const uid of [producerUserId, veterinarianUserId]) {
        await this.prisma.chatRoomMember.upsert({
          where: { roomId_userId: { roomId: room.id, userId: uid } },
          create: { roomId: room.id, userId: uid },
          update: {}
        });
      }
    }
    return this.loadRoomForUser(producerUserId, room.id);
  }

  async postCompositionCardMessage(
    roomId: string,
    senderId: string,
    payload: FeedCompositionCardPayload
  ) {
    await this.assertRoomMember(senderId, roomId);
    const body = buildFeedCompositionCardBody(payload);
    const msg = await this.prisma.chatMessage.create({
      data: {
        roomId,
        senderUserId: senderId,
        body
      },
      include: {
        sender: { select: { id: true, fullName: true } }
      }
    });
    this.notifyPeersOfNewMessage(
      senderId,
      roomId,
      feedCompositionCardPreview(payload)
    );
    return msg;
  }

  async findCompositionRoomId(
    compositionId: string
  ): Promise<string | null> {
    const room = await this.prisma.chatRoom.findFirst({
      where: {
        kind: ChatRoomKind.feed_composition,
        savedCompositionId: compositionId
      },
      select: { id: true },
      orderBy: { createdAt: "desc" }
    });
    return room?.id ?? null;
  }

  /** Met à jour le statut des cartes proposition JSON dans les salons. */
  async syncMarketplaceOfferMessageStatus(
    offerId: string,
    status: string
  ): Promise<void> {
    const needle = `"offerId":"${offerId}"`;
    const messages = await this.prisma.chatMessage.findMany({
      where: { body: { contains: needle } },
      select: { id: true, body: true }
    });
    for (const msg of messages) {
      const parsed = parseMarketplaceOfferMessageBody(msg.body);
      if (!parsed || parsed.offerId !== offerId) {
        continue;
      }
      if (parsed.status === status) {
        continue;
      }
      const next: MarketplaceOfferChatPayload = { ...parsed, status };
      await this.prisma.chatMessage.update({
        where: { id: msg.id },
        data: { body: buildMarketplaceOfferMessageBody(next) }
      });
    }
  }

  /**
   * Annuaire pour DM : uniquement les utilisateurs avec au moins une ferme en commun
   * (propriétaire ou membre), + recherche par fragment de nom ou d’e-mail (hors soi).
   */
  async searchUsersForChat(actor: User, rawQ: string) {
    const q = rawQ.trim();
    if (q.length < 2) {
      throw new BadRequestException(
        "Requete trop courte (minimum 2 caracteres)"
      );
    }

    const myFarms = await this.prisma.farm.findMany({
      where: {
        OR: [
          { ownerId: actor.id },
          { memberships: { some: { userId: actor.id } } }
        ]
      },
      select: { id: true }
    });
    const farmIds = myFarms.map((f) => f.id);
    if (farmIds.length === 0) {
      return [];
    }

    return this.prisma.user.findMany({
      where: {
        id: { not: actor.id },
        AND: [
          {
            OR: [
              { email: { contains: q, mode: "insensitive" } },
              { fullName: { contains: q, mode: "insensitive" } }
            ]
          },
          {
            OR: [
              { ownedFarms: { some: { id: { in: farmIds } } } },
              { memberships: { some: { farmId: { in: farmIds } } } }
            ]
          }
        ]
      },
      select: {
        id: true,
        fullName: true,
        email: true
      },
      take: 20,
      orderBy: [{ fullName: "asc" }, { email: "asc" }]
    });
  }
}
