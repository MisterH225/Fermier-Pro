import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MarketplaceModuleGate } from "../components/MarketplaceModuleGate";
import { ListingModal } from "../components/marketplace/ListingModal";
import {
  flatListingUnitPrice,
  isFlatPriceListing,
  listingDisplayHeadcount
} from "../components/marketplace/listingPricing";
import { CreditProposalModal } from "../components/marketplace/CreditProposalModal";
import { CreditScoreBadge } from "../components/marketplace/CreditScoreBadge";
import {
  formatVetDisplayName,
  HealthVerifiedBadge
} from "../components/marketplace/HealthVerifiedBadge";
import { HealthVerifyCtaBanner } from "../components/marketplace/HealthVerifyCtaBanner";
import { ProposalModal } from "../components/marketplace/ProposalModal";
import {
  formatMarketMoney,
  HEALTH_BADGE_EXPIRY_WARNING_DAYS,
  healthVerifiedDaysAgo,
  healthVerifiedDaysRemaining,
  isHealthBadgeRecentlyExpired,
  parseMarketNum
} from "../components/marketplace/MarketplaceListingCard";
import { ListingImage } from "../components/marketplace/ListingImage";
import { ListingShareButton } from "../components/marketplace/ListingShareButton";
import { VetProfileModal } from "../components/sante/VetProfileModal";
import { listingPhotoUrlsArray } from "../lib/resolveListingImage";
import { useModal } from "../components/modals/useModal";
import { PrimaryButton } from "../components/ui/PrimaryButton";
import { SecondaryButton } from "../components/ui/SecondaryButton";
import { FarmInfoCard } from "../components/market/FarmInfoCard";
import { HealthSummarySection } from "../components/market/HealthSummarySection";
import {
  DetailCard,
  DetailRow,
  DetailSectionLabel,
  ListingStatusBadge
} from "../components/marketplace/listingDetailUi";
import { useSession } from "../context/SessionContext";
import { useScrollBottomPad } from "../hooks/useScrollBottomPad";
import { useBottomChromePad } from "../hooks/useBottomInset";
import { formatAnimalDisplayLabel } from "../lib/animalDisplay";
import { invalidateBuyerDashboardQueries } from "../lib/buyerDashboardQueries";
import { openBuyerOffersHub } from "../lib/buyerMarketplacePending";
import {
  cancelMarketplaceListing,
  ensureDirectChatRoom,
  fetchMarketplaceListing,
  fetchMarketplaceTransactions,
  fetchMyCreditScore,
  postMarketplaceListingConsult,
  postMarketplaceListingView,
  postMarketplaceOffer,
  postMarketplaceCreditOffer,
  publishMarketplaceListing,
  renewMarketplaceListing,
  fetchMyCreditDefaults
} from "../lib/api";
import {
  listingStatusLabel,
  marketplaceActionErrorMessage,
  offerStatusLabel
} from "../lib/marketplaceLabels";
import { getUserFacingError } from "../lib/userFacingError";
import { presentListingShareOptions } from "../lib/shareMarketplaceListing";
import { marketplaceColors } from "../theme/marketplaceTheme";
import { mobileColors, mobileStatusSurfaces, mobileRadius, mobileShadows, mobileSpacing, mobileTypography, mobileFontSize } from "../theme/mobileTheme";
import type { ListingDurationDays } from "../lib/marketplaceListingForm";
import { formatListingWeightWithBasis } from "../lib/marketplaceListingForm";
import type { RootStackParamList } from "../types/navigation";
import { ScreenError, ScreenLoading } from "../components/kit";
import { iconSize, semantic, spacing } from "../theme/tokens";

type Props = NativeStackScreenProps<
  RootStackParamList,
  "MarketplaceListingDetail"
>;

function formatMoney(
  v: string | number | null | undefined,
  currency: string
): string {
  const n = parseMarketNum(v);
  if (n == null) return "—";
  return formatMarketMoney(n, currency);
}

export function MarketplaceListingDetailScreen({
  route,
  navigation
}: Props) {
  const { t, i18n } = useTranslation();
  const { listingId } = route.params;
  const { accessToken, activeProfileId, authMe, clientFeatures } =
    useSession();
  const qc = useQueryClient();
  const bottomChromePad = useBottomChromePad();
  const { open } = useModal();

  const showSuccess = (message: string, title?: string) => {
    open("success", { message, title, autoDismissMs: 2200 });
  };

  const [proposalOpen, setProposalOpen] = useState(false);
  const [creditOpen, setCreditOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [vetProfileOpen, setVetProfileOpen] = useState(false);
  const [publishDurationDays, setPublishDurationDays] =
    useState<ListingDurationDays>(14);

  const q = useQuery({
    queryKey: ["marketplaceListing", listingId, activeProfileId],
    queryFn: () =>
      fetchMarketplaceListing(accessToken, listingId, activeProfileId),
    enabled: clientFeatures.marketplace
  });

  const txQ = useQuery({
    queryKey: ["marketplaceTransactions", activeProfileId],
    queryFn: () => fetchMarketplaceTransactions(accessToken, activeProfileId),
    enabled: Boolean(accessToken) && clientFeatures.marketplace
  });

  useLayoutEffect(() => {
    const L = q.data;
    const canShare = Boolean(
      L && (L.status === "published" || L.status === "sold")
    );
    navigation.setOptions({
      title: route.params?.headline?.trim() || t("marketScreen.detailTitle"),
      headerRight: canShare
        ? () => (
            <ListingShareButton
              listing={L!}
              navigation={navigation}
              style={{ marginRight: 8 }}
            />
          )
        : undefined
    });
  }, [navigation, route.params?.headline, t, q.data]);

  useEffect(() => {
    const L = q.data;
    if (!L || L.status !== "published" || !accessToken) return;
    void postMarketplaceListingView(accessToken, listingId, activeProfileId).catch(
      () => undefined
    );
    const myId = authMe?.user.id;
    const isSeller = myId && L.sellerUserId === myId;
    if (!isSeller) {
      void postMarketplaceListingConsult(
        accessToken,
        listingId,
        activeProfileId
      ).catch(() => undefined);
    }
  }, [
    q.data?.id,
    q.data?.status,
    q.data?.sellerUserId,
    accessToken,
    listingId,
    activeProfileId,
    authMe?.user.id
  ]);

  const contactSellerMutation = useMutation({
    mutationFn: (sellerUserId: string) =>
      ensureDirectChatRoom(
        accessToken!,
        sellerUserId,
        activeProfileId,
        listingId
      ),
    onSuccess: (room) => {
      void qc.invalidateQueries({ queryKey: ["chatRooms", activeProfileId] });
      navigation.navigate("ChatRoom", {
        roomId: room.id,
        headline: room.title?.trim() || t("marketScreen.detail.chatTitle"),
        listingId
      });
    },
    onError: (e: Error) =>
      Alert.alert(t("marketScreen.detail.contactErrorTitle"), getUserFacingError(e, t))
  });

  const creditScoreQ = useQuery({
    queryKey: ["myCreditScore", activeProfileId],
    queryFn: () => fetchMyCreditScore(accessToken!, activeProfileId),
    enabled: Boolean(accessToken) && clientFeatures.marketplace
  });

  // Impayé crédit actif : achats suspendus (l'API refuse aussi, code dédié).
  const creditDefaultsQ = useQuery({
    queryKey: ["myCreditDefaults", activeProfileId],
    queryFn: () => fetchMyCreditDefaults(accessToken!, activeProfileId),
    enabled: Boolean(accessToken) && clientFeatures.marketplace
  });
  const buyingSuspended = creditDefaultsQ.data?.suspended === true;

  const creditProposalMutation = useMutation({
    mutationFn: (input: {
      offeredPrice: number;
      advancePercentage: number;
      balanceDueDays: number;
      message?: string;
    }) =>
      postMarketplaceCreditOffer(
        accessToken,
        listingId,
        input,
        activeProfileId
      ),
    onSuccess: (data) => {
      setCreditOpen(false);
      showSuccess(t("marketScreen.creditModal.success"));
      void qc.invalidateQueries({ queryKey: ["marketplaceListing", listingId] });
      void qc.invalidateQueries({ queryKey: ["marketplaceMyOffers"] });
      invalidateBuyerDashboardQueries(qc);
      openBuyerOffersHub(navigation, {
        highlightOfferId: data.id,
        offersListingId: listingId
      });
    },
    onError: (e: Error) => {
      Alert.alert(
        t("marketScreen.creditModal.errorTitle"),
        marketplaceActionErrorMessage(e, t)
      );
    }
  });

  const proposalMutation = useMutation({
    mutationFn: (input: {
      proposedPricePerKg?: number;
      offeredPrice?: number;
      message?: string;
    }) =>
      postMarketplaceOffer(
        accessToken,
        listingId,
        {
          ...(input.offeredPrice != null
            ? { offeredPrice: input.offeredPrice }
            : { proposedPricePerKg: input.proposedPricePerKg }),
          message: input.message
        },
        activeProfileId
      ),
    onSuccess: (data) => {
      setProposalOpen(false);
      showSuccess(t("marketScreen.proposalModal.success"));
      void qc.invalidateQueries({ queryKey: ["marketplaceListing", listingId] });
      void qc.invalidateQueries({ queryKey: ["marketplaceMyOffers"] });
      void qc.invalidateQueries({ queryKey: ["marketplaceOffersCounts"] });
      invalidateBuyerDashboardQueries(qc);
      openBuyerOffersHub(navigation, {
        highlightOfferId: data.id,
        offersListingId: listingId
      });
    },
    onError: (e: Error) => {
      Alert.alert(
        t("marketScreen.proposalModal.errorTitle"),
        marketplaceActionErrorMessage(e, t)
      );
    }
  });

  const publishMutation = useMutation({
    mutationFn: () =>
      publishMarketplaceListing(
        accessToken,
        listingId,
        activeProfileId,
        publishDurationDays
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["marketplaceListing", listingId] });
      void qc.invalidateQueries({ queryKey: ["marketplaceListings"] });
      void qc.invalidateQueries({ queryKey: ["marketplaceMyListings"] });
      showSuccess(t("marketScreen.publishSuccess"));
    },
    onError: (e: Error) =>
      Alert.alert(
        "Publication impossible",
        marketplaceActionErrorMessage(e, t)
      )
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      cancelMarketplaceListing(accessToken, listingId, activeProfileId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["marketplaceListing", listingId] });
      void qc.invalidateQueries({ queryKey: ["marketplaceListings"] });
      void qc.invalidateQueries({ queryKey: ["marketplaceMyListings"] });
      showSuccess(t("marketScreen.cancelSuccess"));
    },
    onError: (e: Error) =>
      Alert.alert(
        "Annulation impossible",
        marketplaceActionErrorMessage(e, t)
      )
  });

  const renewMut = useMutation({
    mutationFn: () =>
      renewMarketplaceListing(accessToken, listingId, 14, activeProfileId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["marketplaceListing", listingId] });
      showSuccess(t("marketScreen.renewSuccess"));
    },
    onError: (e: Error) =>
      Alert.alert("Impossible", marketplaceActionErrorMessage(e, t))
  });

  const buyerFooterHeight = useMemo(() => {
    const L = q.data;
    if (!L) {
      return 0;
    }
    const myId = authMe?.user.id;
    const isSeller = Boolean(myId && L.sellerUserId === myId);
    const canSubmitOffer = Boolean(myId && !isSeller && L.status === "published");
    const showFooter = !isSeller && (canSubmitOffer || L.status === "published");
    return showFooter ? 140 : 0;
  }, [q.data, authMe?.user.id]);

  const scrollBottomPad = useScrollBottomPad({
    stickyFooterHeight: buyerFooterHeight
  });

  const loading = q.isPending;
  const err =
    q.error instanceof Error ? q.error.message : q.error ? String(q.error) : null;

  if (!clientFeatures.marketplace) {
    return (
      <MarketplaceModuleGate>
        <View />
      </MarketplaceModuleGate>
    );
  }

  if (loading) {
    return (
      <ScreenLoading />
    );
  }

  if (err || !q.data) {
    return (
      <ScreenError message={err || "Annonce introuvable."} onRetry={() => void q.refetch()} />
    );
  }

  const L = q.data;
  const myId = authMe?.user.id;
  const isSeller = Boolean(myId && L.sellerUserId === myId);
  const healthDaysLeft = healthVerifiedDaysRemaining(L.healthVerifiedAt);
  const sellerSeesExpiryWarning =
    isSeller &&
    healthDaysLeft != null &&
    healthDaysLeft <= HEALTH_BADGE_EXPIRY_WARNING_DAYS;
  const photos = listingPhotoUrlsArray(L.photoUrls);
  const wKg = parseMarketNum(L.totalWeightKg);
  const pKg = parseMarketNum(L.pricePerKg);
  const askTotal = parseMarketNum(L.totalPrice);
  const flatPrice = isFlatPriceListing(L.category);
  const headcount = listingDisplayHeadcount(L);
  const perHead = flatPrice ? flatListingUnitPrice(L) : null;
  const canSubmitOffer =
    Boolean(myId) && !isSeller && L.status === "published" && !buyingSuspended;

  const activeTxStatuses = [
    "PAYMENT_PENDING",
    "PAYMENT_HELD",
    "PICKUP_PROPOSED",
    "PICKUP_SCHEDULED",
    "SELLER_SHIPPED",
    "BUYER_RECEIVED",
    "DELIVERY_DISPUTED",
    "WEIGHT_DECLARED",
    "WEIGHT_DISPUTED",
    "WEIGHT_VALIDATED"
  ];
  const myListingTx = txQ.data?.find(
    (tx) =>
      tx.listingId === listingId &&
      (tx.buyerUserId === myId || tx.sellerUserId === myId) &&
      activeTxStatuses.includes(tx.status)
  );
  const canSubmitOfferWithEscrow =
    canSubmitOffer && !myListingTx;
  const isButcherListing = L.category === "butcher";
  const creditAccepted = L.creditEnabled === true;
  const creditBlocked = creditScoreQ.data?.blocked === true;
  const canSubmitCreditOffer =
    canSubmitOfferWithEscrow &&
    isButcherListing &&
    creditAccepted &&
    !creditBlocked;
  const showCreditScoreWarning =
    creditScoreQ.data?.score === "attention" ||
    creditScoreQ.data?.score === "risque";

  const categoryKey = L.category ?? "unknown";
  const screenW = Dimensions.get("window").width;
  const views = L.viewsCount ?? 0;
  const consults = L.consultationsCount ?? 0;

  const showBuyerFooter = buyerFooterHeight > 0;

  return (
    <>
    <View style={styles.screen}>
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingBottom: scrollBottomPad }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.heroWrap}>
        {photos.length > 1 ? (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
          >
            {photos.map((uri) => (
              <Image
                key={uri}
                source={{ uri }}
                style={[styles.heroImg, { width: screenW }]}
                resizeMode="cover"
              />
            ))}
          </ScrollView>
        ) : (
          <ListingImage
            photos={L.photoUrls}
            fallbackPhotoUrl={L.fallbackPhotoUrl}
            animal={L.animal}
            height={240}
            borderRadius={0}
          />
        )}
        <View style={styles.heroCatBadge}>
          <Text style={styles.heroCatBadgeTx}>
            {t(`marketScreen.categories.${categoryKey}`, {
              defaultValue: t("marketScreen.categories.unknown")
            })}
          </Text>
        </View>
      </View>

      <DetailCard>
        <ListingStatusBadge
          status={L.status}
          label={listingStatusLabel(L.status)}
        />
        {(L.activeOfferCount ?? 0) >= 1 ? (
          <Text style={styles.offersBadge}>
            {t("marketScreen.badgeActiveOffers", {
              count: L.activeOfferCount
            })}
          </Text>
        ) : null}
        {myListingTx ? (
          <View style={{ marginTop: mobileSpacing.sm }}>
            <PrimaryButton
              label={
                myListingTx.sellerUserId === myId
                  ? t("marketScreen.activeTransactionCtaSeller")
                  : t("marketScreen.activeTransactionCtaBuyer")
              }
              onPress={() =>
                navigation.navigate("MarketplaceTransaction", {
                  transactionId: myListingTx.id
                })
              }
            />
          </View>
        ) : null}
        {flatPrice && askTotal != null ? (
          <>
            <Text style={styles.priceMain}>
              {formatMoney(askTotal, L.currency)}
            </Text>
            {perHead != null ? (
              <Text style={styles.priceSub}>
                {headcount > 1
                  ? t("marketScreen.flatLotPricing", {
                      perHead: formatMoney(perHead, L.currency),
                      count: headcount
                    })
                  : t("marketScreen.pricePerHeadShort", {
                      amount: formatMoney(perHead, L.currency)
                    })}
              </Text>
            ) : (
              <Text style={styles.priceSub}>{t("marketScreen.flatPriceLabel")}</Text>
            )}
            <Text style={styles.priceTotal}>
              {t("marketScreen.totalPrice")}{" "}
              {formatMoney(askTotal, L.currency)}
            </Text>
          </>
        ) : pKg != null ? (
          <>
            <Text style={styles.priceMain}>
              {formatMoney(pKg, L.currency)}
              <Text style={styles.pricePerKg}>/kg</Text>
            </Text>
            {wKg != null ? (
              <Text style={styles.priceSub}>
                {t("marketScreen.totalWeight")}{" "}
                {formatListingWeightWithBasis(wKg, L.weightBasis, t)}
              </Text>
            ) : null}
            <Text style={styles.priceTotal}>
              {t("marketScreen.totalPrice")}{" "}
              {formatMoney(
                L.totalPrice ?? (pKg != null && wKg != null ? pKg * wKg : null),
                L.currency
              )}
            </Text>
          </>
        ) : askTotal != null ? (
          <Text style={styles.priceMain}>{formatMoney(askTotal, L.currency)}</Text>
        ) : null}
        <View style={styles.statsLine}>
          <Ionicons name="eye-outline" size={iconSize.sm} color={semantic.textMuted} />
          <Text style={styles.statsRow}>{views}</Text>
          <Ionicons name="chatbubble-outline" size={iconSize.sm} color={semantic.textMuted} />
          <Text style={styles.statsRow}>{consults}</Text>
        </View>
      </DetailCard>
      {L.status === "expired" && isSeller ? (
        <View style={styles.section}>
          <PrimaryButton
            label={t("marketScreen.renewAction")}
            onPress={() => renewMut.mutate()}
            loading={renewMut.isPending}
          />
        </View>
      ) : null}
      {healthVerifiedDaysAgo(L.healthVerifiedAt) != null ? (
        <View
          style={[
            styles.healthVerifiedBanner,
            sellerSeesExpiryWarning && styles.healthVerifiedBannerWarning
          ]}
        >
          <HealthVerifiedBadge
            size="detail"
            warningLabel={
              sellerSeesExpiryWarning
                ? t("marketScreen.badgeHealthExpiresIn", {
                    days: healthDaysLeft
                  })
                : null
            }
          />
          <Text style={styles.healthVerifiedFollowUp}>
            {t("marketScreen.healthVerifiedFollowUp", {
              date: new Date(
                L.healthVerifiedBy?.completedAt ?? L.healthVerifiedAt!
              ).toLocaleDateString(i18n.language === "en" ? "en-GB" : "fr-FR", {
                day: "2-digit",
                month: "long",
                year: "numeric"
              })
            })}
          </Text>
          {L.healthVerifiedBy ? (
            <Pressable onPress={() => setVetProfileOpen(true)}>
              <Text style={styles.healthVerifiedBy}>
                {t("marketScreen.healthVerifiedByVet", {
                  name: formatVetDisplayName(L.healthVerifiedBy.vetName)
                })}
              </Text>
              <Text style={styles.healthVerifiedLink}>
                {t("marketScreen.healthVerifiedViewVet")}
              </Text>
            </Pressable>
          ) : null}
          <Text style={styles.healthVerifiedHint}>
            {t("marketScreen.healthVerifiedDisclaimer")}
          </Text>
        </View>
      ) : isSeller && L.status === "published" && L.farm?.id ? (
        <HealthVerifyCtaBanner
          userId={authMe?.user.id}
          visible
          variant={
            isHealthBadgeRecentlyExpired(L.healthVerifiedLastCompletedAt)
              ? "expired"
              : "default"
          }
          onPressCta={() =>
            navigation.navigate("VetSearch", {
              farmId: L.farm!.id,
              farmName: L.farm!.name,
              bookingSource: "banner_cta"
            })
          }
        />
      ) : null}
      <HealthSummarySection healthData={L.healthData} />
      <FarmInfoCard
        farmInfo={L.farmInfo}
        sellerProducerScore={L.sellerProducerScore}
        sellerUserId={L.sellerUserId}
        onViewFarmListings={(farm) =>
          navigation.navigate("MarketplaceList", {
            searchQuery: farm.farmName
          })
        }
      />
      {L.status === "sold" ? (
        <Text style={styles.closedBanner}>
          {t("marketScreen.soldBanner")}
        </Text>
      ) : null}
      {L.status === "cancelled" ? (
        <Text style={styles.closedBanner}>
          {t("marketScreen.cancelledBanner")}
        </Text>
      ) : null}
      {L.animal ? (
        <DetailCard>
          <DetailSectionLabel>{t("marketScreen.detail.animalSection")}</DetailSectionLabel>
          <DetailRow
            label={t("marketScreen.detail.animalId")}
            value={formatAnimalDisplayLabel(L.animal)}
          />
          {L.breedLabel ? (
            <DetailRow label={t("marketScreen.detail.breed")} value={L.breedLabel} />
          ) : null}
          {wKg != null ? (
            <DetailRow
              label={t("marketScreen.detail.weight")}
              value={formatListingWeightWithBasis(wKg, L.weightBasis, t)}
            />
          ) : null}
          <DetailRow
            label={t("marketScreen.detail.category")}
            value={t(`marketScreen.categories.${categoryKey}`, {
              defaultValue: categoryKey
            })}
          />
        </DetailCard>
      ) : null}

      {L.description ? (
        <DetailCard>
          <DetailSectionLabel>{t("marketScreen.detail.description")}</DetailSectionLabel>
          <Text style={styles.desc}>{L.description}</Text>
        </DetailCard>
      ) : null}

      {isSeller && (L.status === "draft" || L.status === "published") ? (
        <DetailCard>
          <DetailSectionLabel>{t("marketScreen.detail.sellerActions")}</DetailSectionLabel>
          {L.status === "draft" ? (
            <Text style={styles.sellerHint}>
              {t("marketScreen.createForm.draftHint")}
            </Text>
          ) : null}
          {L.status === "draft" ? (
            <>
              <Text style={styles.labelSmall}>
                {t("marketScreen.createForm.sectionDuration")}
              </Text>
              <View style={styles.durationRow}>
                {([7, 14, 30] as const).map((d) => (
                  <TouchableOpacity
                    key={d}
                    style={[
                      styles.durationChip,
                      publishDurationDays === d && styles.durationChipOn
                    ]}
                    onPress={() => setPublishDurationDays(d)}
                  >
                    <Text
                      style={[
                        styles.durationChipTx,
                        publishDurationDays === d && styles.durationChipTxOn
                      ]}
                    >
                      {t("marketScreen.createForm.durationDays", { count: d })}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <PrimaryButton
                label={
                  publishMutation.isPending
                    ? t("marketScreen.publishing")
                    : t("marketScreen.publishAction")
                }
                onPress={() =>
                  Alert.alert(
                    t("marketScreen.publishConfirmTitle"),
                    t("marketScreen.publishConfirmBody"),
                    [
                      { text: t("marketScreen.publishCancel"), style: "cancel" },
                      {
                        text: t("marketScreen.publishAction"),
                        onPress: () => publishMutation.mutate()
                      }
                    ]
                  )
                }
                loading={publishMutation.isPending}
                disabled={cancelMutation.isPending}
              />
            </>
          ) : null}
          <SecondaryButton
            label={t("marketScreen.detail.editListing")}
            onPress={() => setEditModalOpen(true)}
            disabled={publishMutation.isPending || cancelMutation.isPending}
            style={{ marginTop: mobileSpacing.sm }}
          />
          {L.status === "published" ? (
            <SecondaryButton
              label={t("marketScreen.share.action")}
              onPress={() =>
                presentListingShareOptions({
                  listing: L,
                  t,
                  onShareInApp: () =>
                    navigation.navigate("ChatSearchUser", {
                      shareListingId: L.id,
                      shareListingTitle: L.title
                    })
                })
              }
              style={{ marginTop: mobileSpacing.sm }}
            />
          ) : null}
          <Pressable
            style={styles.cancelTextBtn}
            disabled={publishMutation.isPending || cancelMutation.isPending}
            onPress={() =>
              Alert.alert(
                t("marketScreen.detail.cancelConfirmTitle"),
                t("marketScreen.detail.cancelConfirmBody"),
                [
                  { text: t("marketScreen.publishCancel"), style: "cancel" },
                  {
                    text: t("marketScreen.detail.cancelAction"),
                    style: "destructive",
                    onPress: () => cancelMutation.mutate()
                  }
                ]
              )
            }
          >
            <Text style={styles.cancelTextBtnTx}>
              {cancelMutation.isPending
                ? t("marketScreen.detail.cancelling")
                : t("marketScreen.detail.cancelAction")}
            </Text>
          </Pressable>
        </DetailCard>
      ) : null}

      {isSeller && (L.activeOfferCount ?? 0) > 0 ? (
        <DetailCard>
          <DetailSectionLabel>
            {t("marketScreen.proposals.receivedSection")}
          </DetailSectionLabel>
          <Text style={styles.offersSummary}>
            {t("marketScreen.badgeActiveOffers", {
              count: L.activeOfferCount ?? L.offers?.length ?? 0
            })}
          </Text>
          <SecondaryButton
            label={t("marketScreen.proposals.viewReceived")}
            onPress={() =>
              navigation.navigate("MarketplaceList", {
                tab: "offers",
                offersSubTab: "received",
                offersListingId: listingId
              })
            }
            style={{ marginTop: mobileSpacing.sm }}
          />
        </DetailCard>
      ) : null}

      {!isSeller && L.myOffers && L.myOffers.length > 0 ? (
        <DetailCard>
          <DetailSectionLabel>
            {t("marketScreen.myOffersTitle")}
          </DetailSectionLabel>
          {L.myOffers.map((o) => (
            <Text key={o.id} style={styles.offersSummary}>
              {formatMoney(o.offeredPrice, L.currency)} —{" "}
              {offerStatusLabel(o.status)}
            </Text>
          ))}
          <SecondaryButton
            label={t("marketScreen.proposals.viewSent")}
            onPress={() =>
              openBuyerOffersHub(navigation, { offersListingId: listingId })
            }
            style={{ marginTop: mobileSpacing.sm }}
          />
        </DetailCard>
      ) : null}

    </ScrollView>

    {showBuyerFooter ? (
      <View
        style={[
          styles.footerBar,
          { paddingBottom: bottomChromePad + mobileSpacing.md }
        ]}
      >
        {buyingSuspended && !isSeller && L.status === "published" ? (
          <Pressable onPress={() => navigation.navigate("CreditDashboard")}>
            <Text style={styles.creditBlocked}>
              {t("marketScreen.credit.defaults.suspendedShort")}
            </Text>
          </Pressable>
        ) : null}
        {canSubmitOfferWithEscrow ? (
          <SecondaryButton
            label={t("marketScreen.detail.makeProposal")}
            onPress={() => setProposalOpen(true)}
          />
        ) : null}
        {isButcherListing && canSubmitOffer ? (
          <View style={{ marginTop: mobileSpacing.sm }}>
            <PrimaryButton
              label={t("marketScreen.creditModal.open")}
              onPress={() => setCreditOpen(true)}
              disabled={!canSubmitCreditOffer}
            />
          </View>
        ) : null}
        {isButcherListing && creditBlocked ? (
          <Text style={styles.creditBlocked}>
            {t("marketScreen.creditModal.blocked")}
          </Text>
        ) : null}
        {isButcherListing ? (
          <Pressable onPress={() => navigation.navigate("CreditDashboard")}>
            <CreditScoreBadge
              score={creditScoreQ.data}
              prefix={t("marketScreen.creditModal.yourScore")}
            />
          </Pressable>
        ) : null}
        {L.status === "published" && L.sellerUserId ? (
          <SecondaryButton
            label={t("marketScreen.detail.contactSeller")}
            onPress={() => contactSellerMutation.mutate(L.sellerUserId)}
            loading={contactSellerMutation.isPending}
            style={{ marginTop: mobileSpacing.sm }}
          />
        ) : null}
      </View>
    ) : null}
    </View>

    <ProposalModal
      visible={proposalOpen}
      listing={L}
      submitting={proposalMutation.isPending}
      onClose={() => setProposalOpen(false)}
      onSubmit={(payload) => proposalMutation.mutate(payload)}
    />
    <CreditProposalModal
      visible={creditOpen}
      listing={L}
      submitting={creditProposalMutation.isPending}
      buyerScoreWarning={showCreditScoreWarning}
      onClose={() => setCreditOpen(false)}
      onSubmit={(payload) => creditProposalMutation.mutate(payload)}
    />
    {isSeller ? (
      <ListingModal
        visible={editModalOpen}
        mode="edit"
        listingId={listingId}
        lockFarm
        onClose={() => setEditModalOpen(false)}
        onSuccess={() => {
          void q.refetch();
        }}
      />
    ) : null}
    {L.healthVerifiedBy && accessToken ? (
      <VetProfileModal
        visible={vetProfileOpen}
        vetId={L.healthVerifiedBy.vetProfileId}
        farmId={L.farm?.id ?? ""}
        farmName={L.farm?.name ?? ""}
        accessToken={accessToken}
        activeProfileId={activeProfileId}
        onClose={() => setVetProfileOpen(false)}
        onPlanVisit={() => {
          setVetProfileOpen(false);
          if (L.farm?.id) {
            navigation.navigate("ProducerScheduleVetVisit", {
              farmId: L.farm.id,
              farmName: L.farm.name,
              vetProfileId: L.healthVerifiedBy!.vetProfileId
            });
          }
        }}
        onOpenChat={(roomId, headline, peerUserId) => {
          setVetProfileOpen(false);
          navigation.navigate("ChatRoom", { roomId, headline, peerUserId });
        }}
      />
    ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  statsLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs
  },
  screen: {
    flex: 1,
    backgroundColor: mobileColors.canvas
  },
  scroll: {
    flex: 1,
    backgroundColor: mobileColors.canvas
  },
  cardsPad: {
    paddingHorizontal: mobileSpacing.lg
  },
  content: {},
  heroWrap: {
    position: "relative",
    marginBottom: mobileSpacing.md,
    backgroundColor: mobileColors.surfaceMuted
  },
  heroImg: { height: 240 },
  heroCatBadge: {
    position: "absolute",
    top: mobileSpacing.md,
    left: mobileSpacing.md,
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: mobileSpacing.sm,
    paddingVertical: 4,
    borderRadius: mobileRadius.sm
  },
  heroCatBadgeTx: {
    ...mobileTypography.meta,
    color: mobileColors.onAccent,
    fontWeight: "700"
  },
  footerBar: {
    padding: mobileSpacing.lg,
    paddingBottom: mobileSpacing.md,
    backgroundColor: mobileColors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mobileColors.border
  },
  sellerRow: {
    flexDirection: "row",
    gap: mobileSpacing.md,
    alignItems: "flex-start"
  },
  sellerAvatar: {
    width: 48,
    height: 48,
    borderRadius: mobileRadius.xl,
    backgroundColor: mobileColors.accentSoft,
    alignItems: "center",
    justifyContent: "center"
  },
  sellerAvatarTx: {
    fontWeight: "800",
    color: mobileColors.accent,
    fontSize: mobileFontSize.lg
  },
  sellerMeta: { flex: 1, gap: 2 },
  sellerName: {
    ...mobileTypography.cardTitle,
    color: mobileColors.textPrimary
  },
  sellerFarm: {
    ...mobileTypography.body,
    color: mobileColors.textSecondary,
    fontSize: mobileFontSize.md
  },
  sellerLoc: {
    ...mobileTypography.meta,
    color: mobileColors.textSecondary
  },
  statsRow: {
    ...mobileTypography.meta,
    color: mobileColors.textSecondary,
    marginTop: mobileSpacing.sm
  },
  pricePerKg: {
    fontSize: mobileFontSize.lg,
    fontWeight: "600",
    color: mobileColors.textSecondary
  },
  cancelTextBtn: {
    alignSelf: "center",
    marginTop: mobileSpacing.md,
    paddingVertical: mobileSpacing.sm
  },
  cancelTextBtnTx: {
    ...mobileTypography.body,
    color: mobileColors.error,
    fontWeight: "700"
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: mobileSpacing.lg,
    backgroundColor: mobileColors.canvas
  },
  error: {
    color: mobileColors.error,
    textAlign: "center"
  },
  status: {
    fontSize: mobileFontSize.sm,
    color: marketplaceColors.muted,
    marginBottom: 8
  },
  healthVerifiedBanner: {
    marginHorizontal: mobileSpacing.lg,
    marginBottom: mobileSpacing.md,
    padding: mobileSpacing.md,
    borderRadius: mobileRadius.lg,
    backgroundColor: mobileColors.success + "18",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: mobileColors.success + "55",
    gap: 6
  },
  healthVerifiedBannerWarning: {
    backgroundColor: mobileStatusSurfaces.warningBg,
    borderColor: mobileStatusSurfaces.warningText + "55"
  },
  healthVerifiedFollowUp: {
    ...mobileTypography.body,
    color: mobileColors.textPrimary,
    fontWeight: "600"
  },
  healthVerifiedHint: {
    ...mobileTypography.meta,
    color: mobileColors.textSecondary,
    marginTop: 2
  },
  healthVerifiedBy: {
    ...mobileTypography.meta,
    color: mobileColors.textPrimary,
    fontWeight: "600"
  },
  healthVerifiedLink: {
    ...mobileTypography.meta,
    color: mobileColors.accent,
    fontWeight: "700",
    marginTop: 2
  },
  closedBanner: {
    fontSize: mobileFontSize.md,
    fontWeight: "600",
    color: marketplaceColors.closedText,
    backgroundColor: marketplaceColors.closedBg,
    padding: 12,
    borderRadius: mobileRadius.md,
    marginBottom: 12,
    lineHeight: 20
  },
  offersBadge: {
    fontSize: mobileFontSize.sm,
    fontWeight: "600",
    color: marketplaceColors.offers,
    marginTop: 4,
    marginBottom: 8
  },
  offersSummary: {
    ...mobileTypography.body,
    color: mobileColors.textSecondary,
    marginTop: mobileSpacing.xs
  },
  reservedBanner: {
    fontSize: mobileFontSize.md,
    fontWeight: "600",
    color: marketplaceColors.reservedText,
    backgroundColor: marketplaceColors.reservedBg,
    padding: 12,
    borderRadius: mobileRadius.md,
    marginBottom: 12,
    lineHeight: 20
  },
  hintSmall: {
    fontSize: mobileFontSize.sm,
    color: marketplaceColors.muted,
    marginBottom: 8,
    lineHeight: 17
  },
  labelSmall: {
    fontSize: mobileFontSize.sm,
    fontWeight: "600",
    color: marketplaceColors.muted,
    marginBottom: 4,
    marginTop: 8
  },
  pickupInput: {
    backgroundColor: mobileColors.background,
    borderWidth: 1,
    borderColor: marketplaceColors.border,
    borderRadius: mobileRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: mobileFontSize.md,
    color: marketplaceColors.primaryDark
  },
  pickupNote: {
    minHeight: 72,
    textAlignVertical: "top"
  },
  pickupSave: {
    marginTop: 12,
    alignSelf: "flex-start",
    backgroundColor: marketplaceColors.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: mobileRadius.md
  },
  pickupSaveTxt: {
    color: mobileColors.onAccent,
    fontWeight: "700",
    fontSize: mobileFontSize.md
  },
  handoverBtn: {
    marginTop: 8,
    backgroundColor: marketplaceColors.handover,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  handoverBtnTxt: {
    color: mobileColors.onAccent,
    fontWeight: "700",
    fontSize: mobileFontSize.md
  },
  price: {
    fontSize: mobileFontSize.xl,
    fontWeight: "700",
    color: marketplaceColors.primary,
    marginBottom: 12
  },
  desc: {
    fontSize: mobileFontSize.lg,
    color: marketplaceColors.primaryDark,
    lineHeight: 24,
    marginBottom: 16
  },
  muted: {
    fontSize: mobileFontSize.md,
    color: marketplaceColors.placeholder,
    fontStyle: "italic",
    marginBottom: 16
  },
  section: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: marketplaceColors.border
  },
  sectionTitle: {
    fontSize: mobileFontSize.sm,
    fontWeight: "700",
    color: marketplaceColors.muted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8
  },
  hint: {
    fontSize: mobileFontSize.sm,
    color: marketplaceColors.muted,
    marginBottom: 6,
    marginTop: 8
  },
  input: {
    backgroundColor: mobileColors.background,
    borderWidth: 1,
    borderColor: marketplaceColors.border,
    borderRadius: mobileRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: mobileFontSize.lg,
    color: marketplaceColors.primaryDark
  },
  inputMulti: {
    minHeight: 88,
    textAlignVertical: "top"
  },
  submit: {
    marginTop: 16,
    backgroundColor: marketplaceColors.primary,
    paddingVertical: 14,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  submitDisabled: {
    opacity: 0.65
  },
  submitText: {
    color: mobileColors.onAccent,
    fontWeight: "700",
    fontSize: mobileFontSize.lg
  },
  note: {
    marginTop: 16,
    fontSize: mobileFontSize.sm,
    color: marketplaceColors.note,
    lineHeight: 18
  },
  block: {
    fontSize: mobileFontSize.md,
    color: marketplaceColors.textMuted,
    lineHeight: 22
  },
  offerCard: {
    backgroundColor: mobileColors.background,
    borderRadius: mobileRadius.md,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: marketplaceColors.border
  },
  offerBuyer: {
    fontSize: mobileFontSize.sm,
    color: marketplaceColors.muted,
    marginTop: 6
  },
  offerMsg: {
    fontSize: mobileFontSize.sm,
    color: marketplaceColors.textMuted,
    marginTop: 6,
    fontStyle: "italic"
  },
  offerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 12,
    gap: 8
  },
  btnAccept: {
    flex: 1,
    minWidth: "30%",
    backgroundColor: mobileColors.accent,
    paddingVertical: 10,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  btnAcceptTxt: {
    color: mobileColors.onAccent,
    fontWeight: "700",
    fontSize: mobileFontSize.sm
  },
  btnCounter: {
    flex: 1,
    minWidth: "30%",
    borderWidth: 1,
    borderColor: mobileColors.accent,
    paddingVertical: 10,
    borderRadius: mobileRadius.md,
    alignItems: "center",
    backgroundColor: mobileColors.background
  },
  btnCounterTxt: {
    color: mobileColors.accent,
    fontWeight: "700",
    fontSize: mobileFontSize.sm
  },
  btnReject: {
    flex: 1,
    minWidth: "30%",
    borderWidth: 1,
    borderColor: mobileColors.error,
    paddingVertical: 10,
    borderRadius: mobileRadius.md,
    alignItems: "center"
  },
  btnRejectTxt: {
    color: mobileColors.error,
    fontWeight: "700",
    fontSize: mobileFontSize.sm
  },
  gallery: { marginBottom: mobileSpacing.md },
  gallerySingle: { marginBottom: mobileSpacing.md },
  galleryContent: { gap: mobileSpacing.sm },
  galleryImg: {
    width: 200,
    height: 140,
    borderRadius: mobileRadius.lg,
    backgroundColor: mobileColors.surfaceMuted
  },
  priceBlock: {
    marginBottom: mobileSpacing.md,
    gap: 4
  },
  priceMain: {
    ...mobileTypography.title,
    color: mobileColors.accent
  },
  priceSub: {
    ...mobileTypography.meta,
    color: mobileColors.textSecondary
  },
  priceTotal: {
    ...mobileTypography.body,
    fontWeight: "700",
    color: mobileColors.textPrimary
  },
  rating: {
    ...mobileTypography.meta,
    color: mobileColors.textSecondary
  },
  sellerHint: {
    fontSize: mobileFontSize.sm,
    color: marketplaceColors.note,
    marginBottom: 12,
    lineHeight: 18
  },
  sellerBtnPrimary: {
    backgroundColor: marketplaceColors.primary,
    paddingVertical: 14,
    borderRadius: mobileRadius.md,
    alignItems: "center",
    marginBottom: 10
  },
  sellerBtnPrimaryTxt: {
    color: mobileColors.onAccent,
    fontWeight: "700",
    fontSize: mobileFontSize.lg
  },
  sellerBtnSecondary: {
    borderWidth: 2,
    borderColor: marketplaceColors.primary,
    paddingVertical: 12,
    borderRadius: mobileRadius.md,
    alignItems: "center",
    marginBottom: 10,
    backgroundColor: mobileColors.background
  },
  sellerBtnSecondaryTxt: {
    color: marketplaceColors.primary,
    fontWeight: "700",
    fontSize: mobileFontSize.md
  },
  sellerBtnDanger: {
    borderWidth: 2,
    borderColor: mobileColors.error,
    paddingVertical: 12,
    borderRadius: mobileRadius.md,
    alignItems: "center",
    backgroundColor: mobileColors.background
  },
  sellerBtnDangerTxt: {
    color: mobileColors.error,
    fontWeight: "700",
    fontSize: mobileFontSize.md
  },
  sellerBtnDisabled: {
    opacity: 0.55
  },
  durationRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: mobileSpacing.xs,
    marginBottom: mobileSpacing.md
  },
  durationChip: {
    paddingHorizontal: mobileSpacing.md,
    paddingVertical: 8,
    borderRadius: mobileRadius.pill,
    borderWidth: 1,
    borderColor: mobileColors.border,
    backgroundColor: mobileColors.surfaceMuted
  },
  durationChipOn: {
    borderColor: mobileColors.accent,
    backgroundColor: mobileColors.accentSoft
  },
  durationChipTx: {
    ...mobileTypography.meta,
    color: mobileColors.textSecondary
  },
  durationChipTxOn: {
    color: mobileColors.accent,
    fontWeight: "700"
  },
  creditBlocked: {
    ...mobileTypography.meta,
    color: mobileColors.error,
    marginTop: mobileSpacing.xs
  }
});
