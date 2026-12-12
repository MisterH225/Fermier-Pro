import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { CompositionDisclaimer } from "../../components/feed-composition/CompositionDisclaimer";
import { ProposeAdjustmentModal } from "../../components/feed-composition/ProposeAdjustmentModal";
import { FormulationResultCard } from "../../components/feed-composition/FormulationResultCard";
import { useSession } from "../../context/SessionContext";
import { useScrollBottomPad } from "../../hooks/useScrollBottomPad";
import {
  applyCompositionAdjustment,
  fetchChatMessages,
  fetchFarm,
  getFeedComposition,
  rejectCompositionAdjustment,
  listFarmCompositionVeterinarians,
  postFeedCompositionExplain,
  previewCompositionAdjustment,
  proposeCompositionAdjustment,
  requestCompositionVetReview,
  reviewFeedComposition,
  type ChatMessageDto,
  type CompositionOpenAdjustmentDto,
  type FeedFormulateResultDto,
  type FeedNutritionResultDto
} from "../../lib/api";
import { parseChatImageMessage } from "../../lib/chatImageMessage";
import { chatMessagePreviewText } from "../../lib/messaging/chatRoomDisplay";
import { formatPrivacyDisplayName } from "../../lib/userDisplay";
import { formatApiError } from "../../lib/apiErrors";
import {
  buildLocalFactualExplanation,
  parseCachedExplanation
} from "../../lib/compositionExplanation";
import {
  asRationLines,
  computeDailyIntakeKg,
  formatKg,
  formatPct,
  formatXof,
  rationLineName,
  readPositiveInputNumber,
  stageLabelFr,
  statusLabelFr
} from "../../lib/feedCompositionFormat";
import { canOrderFeedComposition } from "../../lib/feedComposition";
import type { RootStackParamList } from "../../types/navigation";
import {
  compositionDiscussLabel,
  compositionUiColors,
  type CompositionUiTone
} from "../../theme/compositionUiTone";
import {
  mobileFontSize,
  mobileRadius,
  mobileSpacing,
  mobileStatusSurfaces
} from "../../theme/mobileTheme";
import { vetStackScreenOptions } from "../../theme/vetTheme";

/** Aperçu du fil : 3 derniers messages (requête légère, clé distincte du chat complet). */
const THREAD_PREVIEW_TAKE = 3;
const ADJUSTMENT_PREVIEW_LINES = 6;

type Props = NativeStackScreenProps<RootStackParamList, "FeedCompositionDetail">;

export function FeedCompositionDetailScreen({ navigation, route }: Props) {
  const { farmId, farmName, compositionId } = route.params;
  const { t } = useTranslation();
  const { accessToken, activeProfileId, authMe, clientFeatures } = useSession();
  const qc = useQueryClient();
  const myId = authMe?.user.id;
  /** Navbar flottante + FAB + marge pour la zone d’actions véto. */
  const scrollPad = useScrollBottomPad({ extra: 48 });
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [vetCommentDraft, setVetCommentDraft] = useState("");

  const profileType =
    authMe?.profiles?.find((p) => p.id === activeProfileId)?.type ??
    authMe?.activeProfile?.type;
  const isVetProfile = profileType === "veterinarian";
  const tone: CompositionUiTone = isVetProfile ? "vet" : "producer";
  const ui = compositionUiColors(tone);

  useLayoutEffect(() => {
    if (isVetProfile) {
      navigation.setOptions({
        ...vetStackScreenOptions,
        title: "Composition"
      });
    }
  }, [isVetProfile, navigation]);

  const detailQ = useQuery({
    queryKey: ["feed-composition", compositionId],
    queryFn: () =>
      getFeedComposition(accessToken!, compositionId, activeProfileId),
    enabled: Boolean(accessToken)
  });

  const farmQ = useQuery({
    queryKey: ["farm", farmId, activeProfileId],
    queryFn: () => fetchFarm(accessToken!, farmId, activeProfileId),
    enabled: Boolean(accessToken && !isVetProfile)
  });

  const vetsQ = useQuery({
    queryKey: ["feed-composition-vets", farmId, activeProfileId],
    queryFn: () =>
      listFarmCompositionVeterinarians(
        accessToken!,
        farmId,
        activeProfileId
      ),
    enabled: Boolean(accessToken)
  });

  const isAssociatedVet = Boolean(
    myId && vetsQ.data?.some((v) => v.userId === myId)
  );

  const cachedExplanation = parseCachedExplanation(
    detailQ.data?.explanation
  );

  const explainQ = useQuery({
    queryKey: ["feed-composition-explain", compositionId],
    queryFn: async () => {
      const row = detailQ.data!;
      const ration = asRationLines(row.ration);
      const nutrition = (row.nutritionResult ??
        null) as FeedNutritionResultDto | null;
      const animalCount =
        readPositiveInputNumber(row.inputParams, "animalCount") ?? 1;
      const durationDays = readPositiveInputNumber(
        row.inputParams,
        "durationDays"
      );
      const avgWeightKg =
        readPositiveInputNumber(row.inputParams, "avgWeightKg") ?? undefined;
      const totalKg = ration.reduce((s, l) => s + (l.quantityKg || 0), 0);
      const dailyKg = computeDailyIntakeKg(totalKg, animalCount, durationDays);
      if (!nutrition || ration.length === 0) {
        return buildLocalFactualExplanation({
          stage: row.stage,
          formulation: {
            feasible: ration.length > 0,
            ration,
            totalFeedKg: totalKg,
            dailyIntakeKg: dailyKg,
            totalCostXof: 0,
            costPerKg: 0,
            nutritionResult: nutrition,
            deviations: [],
            warnings: [],
            infeasibilityReasons: []
          }
        });
      }
      try {
        const res = await postFeedCompositionExplain(
          accessToken!,
          {
            farmId,
            stage: row.stage,
            animalCount,
            avgWeightKg,
            ration,
            nutritionResult: nutrition,
            deviations: [],
            savedCompositionId: compositionId
          },
          activeProfileId
        );
        return res.explanation;
      } catch {
        return buildLocalFactualExplanation({
          stage: row.stage,
          animalCount,
          avgWeightKg,
          formulation: {
            feasible: true,
            ration,
            totalFeedKg: totalKg,
            dailyIntakeKg: dailyKg,
            totalCostXof: 0,
            costPerKg: 0,
            nutritionResult: nutrition,
            deviations: [],
            warnings: [],
            infeasibilityReasons: []
          }
        });
      }
    },
    enabled: Boolean(
      accessToken && detailQ.data && !cachedExplanation
    )
  });

  const explanation = cachedExplanation ?? explainQ.data ?? null;

  const chatRoomId = detailQ.data?.chatRoomId ?? null;
  const threadPreviewKey = [
    "chatMessagesPreview",
    chatRoomId,
    activeProfileId
  ] as const;
  const threadPreviewQ = useQuery({
    queryKey: threadPreviewKey,
    queryFn: () =>
      fetchChatMessages(accessToken, chatRoomId!, activeProfileId, {
        take: THREAD_PREVIEW_TAKE
      }),
    enabled: Boolean(accessToken && chatRoomId && clientFeatures.chat)
  });

  /** Retour du chat / d’une autre page : rafraîchir ration, proposition et aperçu. */
  const firstFocusRef = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        return;
      }
      void qc.invalidateQueries({ queryKey: ["feed-composition", compositionId] });
      void qc.invalidateQueries({ queryKey: ["chatMessagesPreview"] });
    }, [qc, compositionId])
  );

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["feed-composition", compositionId] });
    void qc.invalidateQueries({ queryKey: ["feed-compositions", farmId] });
    void qc.invalidateQueries({ queryKey: ["chatMessagesPreview"] });
  };

  const sendMut = useMutation({
    mutationFn: () =>
      requestCompositionVetReview(
        accessToken!,
        compositionId,
        {},
        activeProfileId
      ),
    onSuccess: (row) => {
      invalidate();
      Alert.alert("Envoyé", "Discussion ouverte avec votre vétérinaire.", [
        {
          text: "Ouvrir le fil",
          onPress: () => {
            if (row.chatRoomId) {
              navigation.navigate("ChatRoom", {
                roomId: row.chatRoomId,
                headline: "Composition — avis véto",
                farmId
              });
            }
          }
        },
        { text: "OK" }
      ]);
    },
    onError: (err) => Alert.alert("Erreur", formatApiError(err))
  });

  const reviewMut = useMutation({
    mutationFn: (body: {
      decision: "approve" | "request_changes";
      comment?: string;
    }) =>
      reviewFeedComposition(
        accessToken!,
        compositionId,
        body,
        activeProfileId
      ),
    onSuccess: (row) => {
      invalidate();
      void qc.invalidateQueries({ queryKey: ["vet-dashboard"] });
      void qc.invalidateQueries({ queryKey: ["vet-pending-compositions"] });
      setVetCommentDraft("");
      Alert.alert(
        row.status === "validated" ? "Validée" : "Commentaire envoyé",
        row.status === "validated"
          ? "La composition est validée. Le dossier de suivi est clôturé."
          : "Votre message a été envoyé au producteur dans le fil."
      );
    },
    onError: (err) => Alert.alert("Erreur", formatApiError(err))
  });

  const adjustMut = useMutation({
    mutationFn: (body: {
      removeIngredientId: string;
      addIngredientId: string;
      comment?: string;
    }) =>
      proposeCompositionAdjustment(
        accessToken!,
        compositionId,
        body,
        activeProfileId
      ),
    onSuccess: () => {
      setAdjustOpen(false);
      invalidate();
      Alert.alert(
        t("feedCompositionDetail.adjustment.proposedTitle"),
        t("feedCompositionDetail.adjustment.proposedBody")
      );
    },
    onError: (err) => Alert.alert("Erreur", formatApiError(err))
  });

  const applyMut = useMutation({
    mutationFn: (proposalId: string) =>
      applyCompositionAdjustment(
        accessToken!,
        compositionId,
        { proposalId },
        activeProfileId
      ),
    onSuccess: () => {
      invalidate();
      void qc.invalidateQueries({ queryKey: ["feed-composition-explain", compositionId] });
      if (chatRoomId) {
        void qc.invalidateQueries({ queryKey: ["chatMessages", chatRoomId] });
      }
      Alert.alert(
        t("feedCompositionDetail.adjustment.appliedTitle"),
        t("feedCompositionDetail.adjustment.appliedBody")
      );
    },
    onError: (err) => Alert.alert(t("common.error"), formatApiError(err))
  });

  const rejectMut = useMutation({
    mutationFn: (proposalId: string) =>
      rejectCompositionAdjustment(
        accessToken!,
        compositionId,
        proposalId,
        undefined,
        activeProfileId
      ),
    onSuccess: () => {
      invalidate();
      if (chatRoomId) {
        void qc.invalidateQueries({ queryKey: ["chatMessages", chatRoomId] });
      }
      Alert.alert(
        t("feedCompositionDetail.adjustment.rejectedTitle"),
        t("feedCompositionDetail.adjustment.rejectedBody")
      );
    },
    onError: (err) => Alert.alert(t("common.error"), formatApiError(err))
  });

  const onRejectAdjustment = (proposalId: string) => {
    Alert.alert(
      t("feedCompositionDetail.adjustment.rejectConfirmTitle"),
      t("feedCompositionDetail.adjustment.rejectConfirmBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("feedCompositionDetail.adjustment.reject"),
          style: "destructive",
          onPress: () => rejectMut.mutate(proposalId)
        }
      ]
    );
  };

  if (detailQ.isPending) {
    return (
      <View style={[styles.center, { backgroundColor: ui.canvas }]}>
        <ActivityIndicator color={ui.accent} />
      </View>
    );
  }

  const row = detailQ.data;
  if (!row) {
    return (
      <View style={[styles.center, { backgroundColor: ui.canvas }]}>
        <Text style={{ color: ui.textPrimary }}>Composition introuvable.</Text>
      </View>
    );
  }

  const ration = asRationLines(row.ration);
  const nutrition = (row.nutritionResult ??
    null) as FeedNutritionResultDto | null;
  const totalCost =
    typeof row.totalCostXof === "string"
      ? Number(row.totalCostXof)
      : row.totalCostXof;
  const totalFeedKg = ration.reduce((s, l) => s + (l.quantityKg || 0), 0);
  const animalCount = readPositiveInputNumber(row.inputParams, "animalCount");
  const durationDays = readPositiveInputNumber(row.inputParams, "durationDays");
  const dailyIntakeKg = computeDailyIntakeKg(
    totalFeedKg,
    animalCount,
    durationDays
  );
  const formulation: FeedFormulateResultDto = {
    feasible: ration.length > 0,
    ration,
    totalFeedKg,
    dailyIntakeKg,
    totalCostXof: Number.isFinite(totalCost) ? totalCost : 0,
    costPerKg:
      totalFeedKg > 0 && Number.isFinite(totalCost) ? totalCost / totalFeedKg : 0,
    nutritionResult: nutrition,
    deviations: [],
    warnings: [],
    infeasibilityReasons:
      ration.length === 0
        ? ["Aucune ligne d’intrant enregistrée pour cette composition."]
        : []
  };

  const hasVets = (vetsQ.data?.length ?? 0) > 0;
  const canDiscuss =
    Boolean(row.chatRoomId) &&
    (row.status === "vet_review" || row.status === "validated");
  const discussTone: CompositionUiTone =
    isVetProfile || isAssociatedVet ? "vet" : "producer";
  const openAdjustment =
    row.status === "vet_review" ? row.openAdjustment ?? null : null;
  const canActOnAdjustment = !isVetProfile && !isAssociatedVet;
  const adjustmentBusy = applyMut.isPending || rejectMut.isPending;

  const showOrderButton =
    !isVetProfile &&
    row.status === "validated" &&
    canOrderFeedComposition({
      profileType,
      effectiveScopes: farmQ.data?.effectiveScopes,
      writeLocked: Boolean(farmQ.data?.writeLockedAt)
    });

  const onSendToVet = () => {
    if (!hasVets) {
      Alert.alert(
        "Aucun vétérinaire associé",
        "Ajoutez d’abord votre vétérinaire à cette ferme (Équipe / membres), puis renvoyez pour validation.",
        [
          {
            text: "Ouvrir l’équipe",
            onPress: () =>
              navigation.navigate("FarmMembers", { farmId, farmName })
          },
          { text: "OK", style: "cancel" }
        ]
      );
      return;
    }
    sendMut.mutate();
  };

  return (
    <>
      <KeyboardAvoidingView
        style={[styles.root, { backgroundColor: ui.canvas }]}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 24}
      >
        <ScrollView
          style={styles.root}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: scrollPad }
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator
          testID="composition-detail"
        >
          <CompositionDisclaimer />
          <Text style={[styles.title, { color: ui.textPrimary }]}>
            {stageLabelFr(row.stage)}
          </Text>
          <Text style={[styles.meta, { color: ui.textSecondary }]}>
            {statusLabelFr(row.status)} · {formatXof(row.totalCostXof)} ·{" "}
            {new Date(row.createdAt).toLocaleDateString("fr-FR")}
          </Text>

          {row.status === "validated" && row.vetReviewedAt ? (
            <View style={styles.validatedBanner} testID="validated-banner">
              <Text style={styles.validatedText}>
                Validée par {row.vetReviewedByName ?? "votre vétérinaire"} le{" "}
                {new Date(row.vetReviewedAt).toLocaleDateString("fr-FR")}
              </Text>
            </View>
          ) : null}

          {row.vetComment ? (
            <Text
              style={[
                styles.vetComment,
                {
                  color: ui.textPrimary,
                  backgroundColor: ui.surfaceMuted
                }
              ]}
            >
              Message du véto : {row.vetComment}
            </Text>
          ) : null}

          <FormulationResultCard
            formulation={formulation}
            stage={row.stage}
            isTheoretical={row.isTheoretical}
            explanation={explanation}
            explanationLoading={explainQ.isPending && !cachedExplanation}
            tone={tone}
          />

          {openAdjustment ? (
            <OpenAdjustmentCard
              adjustment={openAdjustment}
              currentCostXof={row.totalCostXof}
              ui={ui}
              canAct={canActOnAdjustment}
              busy={adjustmentBusy}
              onApply={() => applyMut.mutate(openAdjustment.proposalId)}
              onReject={() => onRejectAdjustment(openAdjustment.proposalId)}
            />
          ) : null}

          {row.status === "draft" && !isVetProfile ? (
            <>
              <Pressable
                style={[styles.secondaryBtn, { borderColor: ui.accent }]}
                onPress={onSendToVet}
                disabled={sendMut.isPending}
                testID="detail-send-to-vet"
              >
                <Text style={[styles.secondaryBtnLabel, { color: ui.accent }]}>
                  Envoyer à mon vétérinaire pour validation
                </Text>
              </Pressable>
              {!hasVets && !vetsQ.isPending ? (
                <Text
                  style={[styles.vetHint, { color: ui.textSecondary }]}
                  testID="detail-no-vet-hint"
                >
                  Associez d’abord votre véto dans l’équipe de la ferme pour
                  ouvrir la discussion.
                </Text>
              ) : (
                <Text style={[styles.vetHint, { color: ui.textSecondary }]}>
                  Une discussion s’ouvre automatiquement pour échanger et
                  valider ce mélange.
                </Text>
              )}
            </>
          ) : null}

          {canDiscuss && clientFeatures.chat ? (
            <ThreadPreview
              messages={threadPreviewQ.data}
              loading={threadPreviewQ.isPending}
              failed={threadPreviewQ.isError}
              myUserId={myId}
              ui={ui}
            />
          ) : null}

          {canDiscuss ? (
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: ui.accent }]}
              testID="discuss-with-peer"
              accessibilityRole="button"
              accessibilityLabel={compositionDiscussLabel(discussTone)}
              onPress={() =>
                navigation.navigate("ChatRoom", {
                  roomId: row.chatRoomId!,
                  headline: "Composition — avis véto",
                  farmId
                })
              }
            >
              <Text style={[styles.primaryBtnLabel, { color: ui.onAccent }]}>
                {compositionDiscussLabel(discussTone)}
              </Text>
            </Pressable>
          ) : null}

          {isAssociatedVet && row.status === "vet_review" ? (
            <View style={styles.vetActions} testID="vet-review-actions">
              <Pressable
                style={[styles.primaryBtn, { backgroundColor: ui.accent }]}
                testID="vet-approve"
                onPress={() => reviewMut.mutate({ decision: "approve" })}
                disabled={reviewMut.isPending}
              >
                <Text style={[styles.primaryBtnLabel, { color: ui.onAccent }]}>
                  Valider la composition
                </Text>
              </Pressable>
              <Pressable
                style={[styles.secondaryBtn, { borderColor: ui.accent }]}
                testID="vet-propose-adjustment"
                onPress={() => setAdjustOpen(true)}
              >
                <Text style={[styles.secondaryBtnLabel, { color: ui.accent }]}>
                  Proposer un ajustement
                </Text>
              </Pressable>
              <TextInput
                style={[
                  styles.commentInput,
                  {
                    color: ui.textPrimary,
                    borderColor: ui.accent + "55",
                    backgroundColor: ui.surfaceMuted
                  }
                ]}
                placeholder="Commentaire pour le producteur…"
                placeholderTextColor={ui.textSecondary}
                value={vetCommentDraft}
                onChangeText={setVetCommentDraft}
                multiline
                testID="vet-comment-input"
              />
              <Pressable
                style={[styles.secondaryBtn, { borderColor: ui.accent }]}
                testID="vet-comment"
                onPress={() => {
                  const comment = vetCommentDraft.trim();
                  if (!comment) {
                    Alert.alert(
                      "Commentaire requis",
                      "Écrivez un message avant d’envoyer."
                    );
                    return;
                  }
                  reviewMut.mutate({
                    decision: "request_changes",
                    comment
                  });
                }}
                disabled={reviewMut.isPending}
              >
                <Text style={[styles.secondaryBtnLabel, { color: ui.accent }]}>
                  Commenter
                </Text>
              </Pressable>
            </View>
          ) : null}

          {showOrderButton ? (
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: ui.accent }]}
              testID="order-composition"
              onPress={() =>
                navigation.navigate("MillPricesCompare", {
                  compositionId,
                  farmId,
                  farmName
                })
              }
            >
              <Text style={[styles.primaryBtnLabel, { color: ui.onAccent }]}>
                Commander
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <ProposeAdjustmentModal
        visible={adjustOpen}
        ration={ration}
        submitting={adjustMut.isPending}
        tone={tone}
        onClose={() => setAdjustOpen(false)}
        onPreview={async (body) => {
          if (!accessToken) {
            throw new Error("Session expirée");
          }
          return previewCompositionAdjustment(
            accessToken,
            compositionId,
            body,
            activeProfileId
          );
        }}
        onSubmit={(body) => adjustMut.mutate(body)}
      />
    </>
  );
}

type CompositionUi = ReturnType<typeof compositionUiColors>;

function formatSigned(value: number, digits: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;
}

function OpenAdjustmentCard({
  adjustment,
  currentCostXof,
  ui,
  canAct,
  busy,
  onApply,
  onReject
}: {
  adjustment: CompositionOpenAdjustmentDto;
  currentCostXof: number | string;
  ui: CompositionUi;
  canAct: boolean;
  busy: boolean;
  onApply: () => void;
  onReject: () => void;
}) {
  const { t } = useTranslation();
  const ration = asRationLines(adjustment.ration);
  const shown = ration.slice(0, ADJUSTMENT_PREVIEW_LINES);
  const byline = adjustment.proposedByName?.trim()
    ? t("feedCompositionDetail.adjustment.byline", {
        name: formatPrivacyDisplayName(adjustment.proposedByName)
      })
    : t("feedCompositionDetail.adjustment.bylineFallback");
  const deltas = [
    adjustment.energyChangePct != null
      ? t("feedCompositionDetail.adjustment.energyDelta", {
          value: formatSigned(adjustment.energyChangePct, 1)
        })
      : null,
    adjustment.crudeProteinDeltaPct != null
      ? t("feedCompositionDetail.adjustment.proteinDelta", {
          value: formatSigned(adjustment.crudeProteinDeltaPct, 2)
        })
      : null
  ].filter(Boolean);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: ui.background, borderColor: ui.accent }
      ]}
      testID="open-adjustment-card"
      accessibilityLabel={`${t("feedCompositionDetail.adjustment.title")}. ${byline}`}
    >
      <Text
        style={[styles.cardBadge, { color: ui.accent }]}
        accessibilityRole="header"
      >
        {t("feedCompositionDetail.adjustment.title")}
      </Text>
      <Text style={[styles.cardMeta, { color: ui.textSecondary }]}>
        {byline}
      </Text>

      <View style={styles.costRow}>
        <View style={styles.costCol}>
          <Text style={[styles.cardMeta, { color: ui.textSecondary }]}>
            {t("feedCompositionDetail.adjustment.current")}
          </Text>
          <Text style={[styles.costValue, { color: ui.textSecondary }]}>
            {formatXof(currentCostXof)}
          </Text>
        </View>
        <View style={styles.costCol}>
          <Text style={[styles.cardMeta, { color: ui.textSecondary }]}>
            {t("feedCompositionDetail.adjustment.proposed")}
          </Text>
          <Text style={[styles.costValue, { color: ui.textPrimary }]}>
            {formatXof(adjustment.totalCostXof)}
          </Text>
        </View>
      </View>

      {shown.length > 0 ? (
        <View style={styles.rationBlock}>
          {shown.map((l) => (
            <Text
              key={l.feedIngredientId}
              style={[styles.rationLine, { color: ui.textPrimary }]}
            >
              {rationLineName(l)} · {formatPct(l.proportionPct)}
              {l.quantityKg > 0 ? ` · ${formatKg(l.quantityKg)}` : ""}
            </Text>
          ))}
          {ration.length > shown.length ? (
            <Text style={[styles.cardMeta, { color: ui.textSecondary }]}>
              {t("feedCompositionDetail.adjustment.moreLines", {
                count: ration.length - shown.length
              })}
            </Text>
          ) : null}
        </View>
      ) : null}

      {deltas.length > 0 ? (
        <Text style={[styles.cardMeta, { color: ui.textPrimary }]}>
          {deltas.join(" · ")}
        </Text>
      ) : null}
      {adjustment.fatRiskAlert ? (
        <Text style={styles.fatRisk} testID="open-adjustment-fat-risk">
          {t("feedCompositionDetail.adjustment.fatRisk")}
        </Text>
      ) : null}
      {adjustment.comment ? (
        <Text style={[styles.cardNote, { color: ui.textSecondary }]}>
          « {adjustment.comment} »
        </Text>
      ) : null}

      {!canAct ? (
        <Text style={[styles.vetHint, { color: ui.textSecondary }]}>
          {t("feedCompositionDetail.adjustment.waitingProducer")}
        </Text>
      ) : !adjustment.feasible ? (
        <Text style={[styles.vetHint, { color: ui.textSecondary }]}>
          {t("feedCompositionDetail.adjustment.notFeasible")}
        </Text>
      ) : (
        <>
          <Pressable
            style={[
              styles.primaryBtn,
              { backgroundColor: ui.accent },
              busy && styles.disabledBtn
            ]}
            onPress={onApply}
            disabled={busy}
            testID="detail-apply-adjustment"
            accessibilityRole="button"
            accessibilityLabel={t("feedCompositionDetail.adjustment.apply")}
            accessibilityHint={t("feedCompositionDetail.adjustment.applyA11yHint")}
            accessibilityState={{ disabled: busy, busy }}
          >
            <Text style={[styles.primaryBtnLabel, { color: ui.onAccent }]}>
              {t("feedCompositionDetail.adjustment.apply")}
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.secondaryBtn,
              { borderColor: ui.border },
              busy && styles.disabledBtn
            ]}
            onPress={onReject}
            disabled={busy}
            testID="detail-reject-adjustment"
            accessibilityRole="button"
            accessibilityLabel={t("feedCompositionDetail.adjustment.reject")}
            accessibilityHint={t("feedCompositionDetail.adjustment.rejectA11yHint")}
            accessibilityState={{ disabled: busy }}
          >
            <Text style={[styles.secondaryBtnLabel, { color: ui.textPrimary }]}>
              {t("feedCompositionDetail.adjustment.reject")}
            </Text>
          </Pressable>
          <Text style={[styles.vetHint, { color: ui.textSecondary }]}>
            {t("feedCompositionDetail.adjustment.producerHint")}
          </Text>
        </>
      )}
    </View>
  );
}

function formatPreviewTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameDay = d.toDateString() === new Date().toDateString();
  return d.toLocaleString(undefined, {
    ...(sameDay
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "numeric", month: "short" })
  });
}

function ThreadPreview({
  messages,
  loading,
  failed,
  myUserId,
  ui
}: {
  messages: ChatMessageDto[] | undefined;
  loading: boolean;
  failed: boolean;
  myUserId: string | undefined;
  ui: CompositionUi;
}) {
  const { t } = useTranslation();
  /** API : plus récent d’abord → affichage chronologique. */
  const ordered = [...(messages ?? [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: ui.surfaceMuted, borderColor: ui.border }
      ]}
      testID="composition-thread-preview"
    >
      <Text
        style={[styles.cardBadge, { color: ui.textSecondary }]}
        accessibilityRole="header"
      >
        {t("feedCompositionDetail.thread.title")}
      </Text>
      {loading ? (
        <ActivityIndicator
          color={ui.accent}
          accessibilityLabel={t("feedCompositionDetail.thread.loading")}
        />
      ) : failed ? (
        <Text style={[styles.cardMeta, { color: ui.textSecondary }]}>
          {t("feedCompositionDetail.thread.unavailable")}
        </Text>
      ) : ordered.length === 0 ? (
        <Text style={[styles.cardMeta, { color: ui.textSecondary }]}>
          {t("feedCompositionDetail.thread.empty")}
        </Text>
      ) : (
        ordered.map((m) => {
          const isMine = Boolean(myUserId && m.senderUserId === myUserId);
          const sender = isMine
            ? t("feedCompositionDetail.thread.you")
            : formatPrivacyDisplayName(m.sender?.fullName);
          const text = parseChatImageMessage(m.body ?? "")
            ? t("feedCompositionDetail.thread.photo")
            : chatMessagePreviewText(m.body) ?? "—";
          const time = formatPreviewTime(m.createdAt);
          return (
            <View
              key={m.id}
              style={styles.previewRow}
              accessible
              accessibilityLabel={t("feedCompositionDetail.thread.messageA11y", {
                sender,
                time,
                text
              })}
              testID="composition-thread-preview-row"
            >
              <View style={styles.previewHead}>
                <Text
                  style={[styles.previewSender, { color: isMine ? ui.accent : ui.textPrimary }]}
                  numberOfLines={1}
                >
                  {sender}
                </Text>
                <Text style={[styles.previewTime, { color: ui.textSecondary }]}>
                  {time}
                </Text>
              </View>
              <Text
                style={[styles.previewText, { color: ui.textPrimary }]}
                numberOfLines={2}
              >
                {text}
              </Text>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    padding: mobileSpacing.lg,
    gap: mobileSpacing.md
  },
  vetHint: {
    fontSize: mobileFontSize.xs,
    lineHeight: 18,
    textAlign: "center"
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  title: {
    fontSize: mobileFontSize.xl,
    fontWeight: "800"
  },
  meta: {
    fontSize: mobileFontSize.sm,
    fontWeight: "600"
  },
  validatedBanner: {
    backgroundColor: mobileStatusSurfaces.successBg,
    borderRadius: mobileRadius.md,
    padding: mobileSpacing.md
  },
  validatedText: {
    color: mobileStatusSurfaces.successText,
    fontWeight: "800",
    fontSize: mobileFontSize.sm
  },
  vetComment: {
    fontSize: mobileFontSize.sm,
    padding: mobileSpacing.md,
    borderRadius: mobileRadius.md
  },
  vetActions: { gap: mobileSpacing.sm, marginTop: mobileSpacing.sm },
  commentInput: {
    borderWidth: 1,
    borderRadius: mobileRadius.md,
    paddingHorizontal: mobileSpacing.md,
    paddingVertical: mobileSpacing.sm,
    minHeight: 72,
    textAlignVertical: "top",
    fontSize: mobileFontSize.sm
  },
  primaryBtn: {
    borderRadius: mobileRadius.md,
    paddingVertical: mobileSpacing.md,
    alignItems: "center"
  },
  disabledBtn: { opacity: 0.45 },
  primaryBtnLabel: {
    fontWeight: "800",
    textAlign: "center"
  },
  secondaryBtn: {
    borderWidth: 1,
    borderRadius: mobileRadius.md,
    paddingVertical: mobileSpacing.md,
    alignItems: "center"
  },
  secondaryBtnLabel: {
    fontWeight: "700",
    textAlign: "center"
  },
  card: {
    borderWidth: 1,
    borderRadius: mobileRadius.lg,
    padding: mobileSpacing.md,
    gap: mobileSpacing.sm
  },
  cardBadge: {
    fontSize: mobileFontSize.xs,
    fontWeight: "800",
    textTransform: "uppercase"
  },
  cardMeta: {
    fontSize: mobileFontSize.sm
  },
  cardNote: {
    fontSize: mobileFontSize.sm,
    fontStyle: "italic"
  },
  costRow: { flexDirection: "row", gap: mobileSpacing.md },
  costCol: { flex: 1, gap: 2 },
  costValue: {
    fontSize: mobileFontSize.lg,
    fontWeight: "800"
  },
  rationBlock: { gap: 2 },
  rationLine: {
    fontSize: mobileFontSize.sm,
    fontWeight: "600"
  },
  fatRisk: {
    color: mobileStatusSurfaces.warningText,
    fontWeight: "700",
    fontSize: mobileFontSize.sm
  },
  previewRow: { gap: 2 },
  previewHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: mobileSpacing.sm
  },
  previewSender: {
    flexShrink: 1,
    fontSize: mobileFontSize.sm,
    fontWeight: "700"
  },
  previewTime: { fontSize: mobileFontSize.xs },
  previewText: { fontSize: mobileFontSize.sm }
});
