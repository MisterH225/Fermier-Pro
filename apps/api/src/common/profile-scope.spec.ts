import { MembershipRole, ProfileType } from "@prisma/client";
import {
  chatRoomProfileTypes,
  legacyTypesForProfile,
  membershipRolesForProfile,
  profileTypeForFarmRelation,
  userNotificationWhereForProfile
} from "./profile-scope";

describe("profile-scope — cloisonnement par profil", () => {
  describe("notifications", () => {
    it("sans profil actif : toutes les notifications du compte", () => {
      expect(userNotificationWhereForProfile("u1", null)).toEqual({
        userId: "u1"
      });
    });

    it("profil véto : ses notifications, les anciennes véto et celles du compte", () => {
      const where = userNotificationWhereForProfile(
        "u1",
        ProfileType.veterinarian
      );
      expect(where.userId).toBe("u1");
      expect(where.OR).toHaveLength(3);
      expect(where.OR?.[0]).toEqual({ profileType: ProfileType.veterinarian });
    });

    it("les anciennes alertes de ferme ne vont jamais sur le profil véto", () => {
      const vet = legacyTypesForProfile(ProfileType.veterinarian);
      expect(vet).toContain("feed_composition_vet_review");
      expect(vet).toContain("vet_appointment_cancelled_producer");
      expect(vet).not.toContain("smart_alert");
      expect(vet).not.toContain("merchant_order_paid");
      expect(vet).not.toContain("composition_order_paid");
    });

    it("les commandes boutique vont sur acheteur et commerçant, pas producteur", () => {
      expect(legacyTypesForProfile(ProfileType.buyer)).toContain(
        "merchant_order_delivered"
      );
      expect(legacyTypesForProfile(ProfileType.merchant)).toContain(
        "composition_order_sent"
      );
      expect(legacyTypesForProfile(ProfileType.producer)).not.toContain(
        "merchant_order_delivered"
      );
    });
  });

  describe("fermes", () => {
    it("rôle de membre → profil", () => {
      expect(profileTypeForFarmRelation(true, [])).toBe(ProfileType.producer);
      expect(
        profileTypeForFarmRelation(false, [MembershipRole.veterinarian])
      ).toBe(ProfileType.veterinarian);
      expect(profileTypeForFarmRelation(false, [MembershipRole.worker])).toBe(
        ProfileType.technician
      );
      expect(profileTypeForFarmRelation(false, [MembershipRole.manager])).toBe(
        ProfileType.producer
      );
    });

    it("profil → rôles de membre visibles", () => {
      expect(membershipRolesForProfile(ProfileType.veterinarian)).toEqual([
        MembershipRole.veterinarian
      ]);
      expect(membershipRolesForProfile(ProfileType.technician)).toEqual([
        MembershipRole.worker
      ]);
      expect(membershipRolesForProfile(ProfileType.producer)).not.toContain(
        MembershipRole.veterinarian
      );
    });
  });

  describe("salons de discussion", () => {
    it("salon d'équipe de ferme : selon la relation à la ferme", () => {
      expect(
        chatRoomProfileTypes(
          { kind: "farm", farm: { isOwner: true, roles: [] } },
          "u1"
        )
      ).toEqual([ProfileType.producer]);
      expect(
        chatRoomProfileTypes(
          {
            kind: "farm",
            farm: { isOwner: false, roles: [MembershipRole.veterinarian] }
          },
          "u1"
        )
      ).toEqual([ProfileType.veterinarian]);
    });

    it("négociation d'annonce : vendeur → producteur, sinon acheteur", () => {
      const listing = { sellerUserId: "seller", farmId: "f1" };
      expect(
        chatRoomProfileTypes(
          { kind: "direct", marketplaceListing: listing },
          "seller"
        )
      ).toEqual([ProfileType.producer]);
      expect(
        chatRoomProfileTypes(
          { kind: "direct", marketplaceListing: listing },
          "buyer"
        )
      ).toEqual([ProfileType.buyer]);
    });

    it("produit boutique : commerçant ou acheteur", () => {
      const room = {
        kind: "direct" as const,
        merchantProductOwnerUserId: "shop-owner"
      };
      expect(chatRoomProfileTypes(room, "shop-owner")).toEqual([
        ProfileType.merchant
      ]);
      expect(chatRoomProfileTypes(room, "client")).toEqual([ProfileType.buyer]);
    });

    it("ration en revue : créateur → producteur, sinon véto", () => {
      const room = {
        kind: "feed_composition" as const,
        savedCompositionCreatorUserId: "prod"
      };
      expect(chatRoomProfileTypes(room, "prod")).toEqual([ProfileType.producer]);
      expect(chatRoomProfileTypes(room, "vet")).toEqual([
        ProfileType.veterinarian
      ]);
    });

    it("discussion directe sans contexte : visible partout", () => {
      expect(chatRoomProfileTypes({ kind: "direct" }, "u1")).toBeNull();
    });
  });
});
