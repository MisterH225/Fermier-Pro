import { currencyDisplayLabel } from "@fermier/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getUserFacingError } from "../../lib/userFacingError";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { openPhoneCall } from "../../lib/phone";
import { ensureDirectChatRoom, fetchVetPublicProfile } from "../../lib/api";
import { mobileColors, mobileSpacing, mobileTypography, mobileRadius, mobileFontSize } from "../../theme/mobileTheme";
import { BaseModal } from "../modals/BaseModal";
import { useRolePalette } from "../../hooks/useRolePalette";
import { semantic } from "../../theme/tokens";
import { TrustMeteoBadge } from "../meteo/TrustMeteoBadge";

type Props = {
  visible: boolean;
  vetId: string | null;
  farmId: string;
  farmName: string;
  accessToken: string;
  activeProfileId?: string | null;
  /** Santé : appel + message si vérifié. Collaboration : message toujours proposé. */
  variant?: "health" | "collaboration";
  onClose: () => void;
  onPlanVisit: () => void;
  onOpenChat: (roomId: string, headline: string, peerUserId: string) => void;
  onInvite?: (peerUserId: string, displayName: string) => void;
};

export function VetProfileModal({
  visible,
  vetId,
  farmId,
  farmName,
  accessToken,
  activeProfileId,
  variant = "health",
  onClose,
  onPlanVisit,
  onOpenChat,
  onInvite
}: Props) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const palette = useRolePalette();
  const isCollaboration = variant === "collaboration";

  const q = useQuery({
    queryKey: ["vetPublicProfile", vetId, activeProfileId],
    queryFn: () => fetchVetPublicProfile(accessToken, vetId!, activeProfileId),
    enabled: Boolean(visible && vetId && accessToken)
  });

  const profile = q.data;

  const chatMutation = useMutation({
    mutationFn: () =>
      ensureDirectChatRoom(accessToken, profile!.userId, activeProfileId),
    onSuccess: (room) => {
      if (!profile?.userId) {
        return;
      }
      void qc.invalidateQueries({ queryKey: ["chatRooms", activeProfileId] });
      onClose();
      onOpenChat(room.id, profile.fullName ?? "Vétérinaire", profile.userId);
    },
    onError: (err: Error) => {
      Alert.alert(t("common.error"), getUserFacingError(err, t));
    }
  });

  const onCall = () => {
    void openPhoneCall(profile?.professionalPhone, {
      errorTitle: t("health.vetSearch.callErrorTitle"),
      errorMessage: t("health.vetSearch.callError")
    });
  };

  return (
    <BaseModal
      visible={visible}
      onClose={onClose}
      title={profile?.fullName ?? t("health.vetSearch.profileTitle")}
      sheetMaxHeight="92%"
      footerPrimary={
        profile && !profile.isSelf ? (
          <View style={styles.actions}>
            {isCollaboration ? (
              <>
                <Pressable
                  style={[styles.btnPrimary, { backgroundColor: palette.primary }]}
                  onPress={() => chatMutation.mutate()}
                  disabled={chatMutation.isPending}
                >
                  {chatMutation.isPending ? (
                    <ActivityIndicator size="small" color={palette.onPrimary} />
                  ) : (
                    <Text style={[styles.btnPrimaryTx, { color: palette.onPrimary }]}>
                      {t("collab.directory.message")}
                    </Text>
                  )}
                </Pressable>
                {onInvite ? (
                  <Pressable
                    style={[
                      styles.btnSecondary,
                      { borderColor: palette.primary }
                    ]}
                    onPress={() => {
                      onInvite(profile.userId, profile.fullName);
                      onClose();
                    }}
                  >
                    <Text style={[styles.btnSecondaryTx, { color: palette.primary }]}>
                      {t("collab.directory.invite")}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  style={[styles.btnSecondary, { borderColor: palette.primary }]}
                  onPress={onPlanVisit}
                >
                  <Text style={[styles.btnSecondaryTx, { color: palette.primary }]}>
                    📅 {t("health.vetSearch.planVisit")}
                  </Text>
                </Pressable>
                {profile.canContact ? (
                  <Pressable
                    style={[styles.btnSecondary, { borderColor: palette.primary }]}
                    onPress={onCall}
                  >
                    <Text style={[styles.btnSecondaryTx, { color: palette.primary }]}>
                      📞 {t("health.vetSearch.call")}
                    </Text>
                  </Pressable>
                ) : null}
              </>
            ) : (
              <>
                <Pressable
                  style={[styles.btnSecondary, { borderColor: palette.primary }]}
                  onPress={onPlanVisit}
                >
                  <Text style={[styles.btnSecondaryTx, { color: palette.primary }]}>
                    📅 {t("health.vetSearch.planVisit")}
                  </Text>
                </Pressable>
                {profile.canContact ? (
                  <View style={styles.contactRow}>
                    <Pressable
                      style={[
                        styles.btnPrimary,
                        styles.btnHalf,
                        { backgroundColor: palette.primary }
                      ]}
                      onPress={onCall}
                    >
                      <Text style={[styles.btnPrimaryTx, { color: palette.onPrimary }]}>
                        📞 {t("health.vetSearch.call")}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.btnSecondary,
                        styles.btnHalf,
                        { borderColor: palette.primary }
                      ]}
                      onPress={() => chatMutation.mutate()}
                      disabled={chatMutation.isPending}
                    >
                      {chatMutation.isPending ? (
                        <ActivityIndicator
                          size="small"
                          color={palette.primary}
                        />
                      ) : (
                        <Text style={[styles.btnSecondaryTx, { color: palette.primary }]}>
                          💬 {t("health.vetSearch.message")}
                        </Text>
                      )}
                    </Pressable>
                  </View>
                ) : null}
              </>
            )}
          </View>
        ) : undefined
      }
    >
      {q.isPending ? (
        <ActivityIndicator color={palette.primary} />
      ) : q.error ? (
        <Text style={styles.err}>{(q.error as Error).message}</Text>
      ) : profile ? (
        <View style={styles.body}>
          <View style={styles.badgeRow}>
            {profile.isVerified ? (
              <Text style={styles.verified}>{t("health.vetSearch.verified")}</Text>
            ) : (
              <Text style={styles.pending}>{t("health.vetSearch.notVerified")}</Text>
            )}
            <Text
              style={[
                styles.availability,
                profile.availability
                  ? styles.availabilityOn
                  : styles.availabilityOff
              ]}
            >
              {profile.availability
                ? t("health.vetSearch.available")
                : t("health.vetSearch.unavailable")}
            </Text>
          </View>
          {profile.userId ? (
            <TrustMeteoBadge
              profileType="vet"
              userId={profile.userId}
              visibility="public"
            />
          ) : null}
          <Text style={styles.meta}>{profile.primarySpecialty}</Text>
          {profile.otherSpecialties?.length ? (
            <Text style={styles.meta}>
              {t("health.vetSearch.otherSpecialties", {
                list: profile.otherSpecialties.join(", ")
              })}
            </Text>
          ) : null}
          <Text style={styles.meta}>
            {profile.schoolName} ({profile.schoolCountry}) · {profile.graduationYear}
          </Text>
          <Text style={styles.meta}>{profile.locationLabel}</Text>
          {profile.interventionRadiusKm != null ? (
            <Text style={styles.meta}>
              {t("health.vetSearch.radiusKm", {
                km: profile.interventionRadiusKm
              })}
            </Text>
          ) : null}
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
          <Text style={styles.meta}>
            {profile.ratingAvg != null
              ? `⭐ ${profile.ratingAvg.toFixed(1)} / 5 · ${profile.ratingCount} ${t("health.vetSearch.reviews")}`
              : t("collab.directory.noRatings")}
          </Text>
          <Text style={styles.visits}>
            {t("health.vetSearch.completedAppointments", {
              count:
                profile.stats.completedAppointments ??
                profile.stats.visitsCompleted
            })}
          </Text>
          {profile.servicePriceRange ? (
            <Text style={styles.meta}>
              {t("health.vetSearch.priceRange", {
                min: Math.round(profile.servicePriceRange.min).toLocaleString(
                  "fr-FR"
                ),
                max: Math.round(profile.servicePriceRange.max).toLocaleString(
                  "fr-FR"
                ),
                currency: currencyDisplayLabel(profile.servicePriceRange.currency)
              })}
            </Text>
          ) : null}
          <Text style={styles.meta}>
            {t("health.vetSearch.statsFarms", {
              count: profile.stats.farmsFollowed
            })}
          </Text>
          {profile.recentReviews.length > 0 ? (
            <View style={styles.reviews}>
              {profile.recentReviews.slice(0, 3).map((r, i) => (
                <View key={`${r.createdAt}-${i}`} style={styles.reviewRow}>
                  <Text style={styles.reviewScore}>
                    {"★".repeat(r.score)}
                    {"☆".repeat(Math.max(0, 5 - r.score))}
                  </Text>
                  {r.comment ? (
                    <Text style={styles.reviewComment} numberOfLines={2}>
                      {r.comment}
                    </Text>
                  ) : null}
                  {r.tags && r.tags.length > 0 ? (
                    <Text style={styles.reviewTags}>{r.tags.join(" · ")}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </BaseModal>
  );
}

const styles = StyleSheet.create({
  body: { gap: mobileSpacing.sm },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: mobileSpacing.sm
  },
  verified: { color: semantic.status.success.solid, fontWeight: "700" },
  pending: { color: mobileColors.textSecondary },
  availability: { fontWeight: "700", fontSize: mobileFontSize.sm },
  availabilityOn: { color: semantic.status.success.solid },
  availabilityOff: { color: mobileColors.textSecondary },
  meta: { ...mobileTypography.meta, color: mobileColors.textSecondary },
  visits: {
    ...mobileTypography.body,
    fontWeight: "700",
    color: mobileColors.textPrimary
  },
  bio: { ...mobileTypography.body, color: mobileColors.textPrimary },
  err: { color: mobileColors.error },
  reviews: { marginTop: mobileSpacing.sm, gap: mobileSpacing.sm },
  reviewRow: { gap: 2 },
  reviewScore: { color: mobileColors.warning, fontWeight: "700", fontSize: mobileFontSize.md },
  reviewComment: { ...mobileTypography.meta, color: mobileColors.textSecondary },
  reviewTags: { ...mobileTypography.meta, fontSize: mobileFontSize.xs, color: mobileColors.textSecondary },
  actions: { gap: mobileSpacing.sm },
  contactRow: {
    flexDirection: "row",
    gap: mobileSpacing.sm
  },
  btnHalf: { flex: 1 },
  btnPrimary: {
    padding: mobileSpacing.md,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  btnPrimaryTx: { fontWeight: "700" },
  btnSecondary: {
    borderWidth: 1,
    padding: mobileSpacing.md,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  btnSecondaryTx: { fontWeight: "700" }
});
