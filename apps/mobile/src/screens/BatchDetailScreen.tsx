import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { useTranslation } from "react-i18next";
import { AppDatePicker } from "../components/common/AppDatePicker";
import { BatchExitModal } from "../components/cheptel/exits/BatchExitModal";
import { ExitVerbActions } from "../components/cheptel/exits/ExitVerbActions";
import type { LivestockExitKind } from "../components/cheptel/exits/livestockExitKind";
import { EventCard, CheptelBatchDetailHeader } from "../components/farm";
import { ScreenSection } from "../components/layout";
import {
  SellChooserSheet,
  type SellChooserChoice
} from "../components/quickactions/SellChooserSheet";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { useSession } from "../context/SessionContext";
import { useDeleteFarmBatch } from "../hooks/useDeleteFarmBatch";
import {
  offlineQueuedMessage,
  useOfflineMutation
} from "../hooks/useOfflineMutation";
import {
  fetchBatchHealthEvents,
  fetchFarmBatch,
  postBatchHealthEvent,
  postBatchWeight,
  type BatchHealthEventRow,
  type PostBatchHealthEventPayload
} from "../lib/api";
import { isOfflineQueuedResult } from "../lib/offline/types";
import { mobileColors, mobileRadius, mobileSpacing, mobileTypography, mobileStatusSurfaces, mobileFontSize } from "../theme/mobileTheme";
import { spacing } from "../theme/tokens";
import type { RootStackParamList } from "../types/navigation";
import { getQueryErrorMessage, getUserFacingError } from "../lib/userFacingError";
import { useBottomInset } from "../hooks/useBottomInset";
import { marketplaceColors } from "../theme/marketplaceTheme";
import { producerColors } from "../theme/producerTheme";
import {
  Badge,
  Button,
  Card,
  ChipGroup,
  Note,
  ScreenError,
  ScreenLoading,
  SkeletonList,
  TextField
} from "../components/kit";

type Props = NativeStackScreenProps<RootStackParamList, "BatchDetail">;

function formatKg(v: string | number | undefined): string {
  if (v === undefined || v === null) {
    return "—";
  }
  const n = typeof v === "string" ? Number.parseFloat(v) : Number(v);
  if (!Number.isFinite(n)) {
    return String(v);
  }
  return `${n.toFixed(3)} kg`;
}

const SEVERITY_OPTIONS: {
  value: PostBatchHealthEventPayload["severity"];
  label: string;
}[] = [
  { value: "info", label: "Info" },
  { value: "watch", label: "À surveiller" },
  { value: "urgent", label: "Urgent" }
];

const SEVERITY_FR: Record<string, string> = {
  info: "Info",
  watch: "À surveiller",
  urgent: "Urgent"
};

type BatchTab = "health" | "weight" | "feed" | "events";

export function BatchDetailScreen({ route, navigation }: Props) {
  const bottomInset = useBottomInset();
  const { t } = useTranslation();
  const { farmId, batchId } = route.params;
  const { accessToken, activeProfileId } = useSession();
  const queryClient = useQueryClient();

  const [avgText, setAvgText] = useState("");
  const [headText, setHeadText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [healthSeverity, setHealthSeverity] =
    useState<PostBatchHealthEventPayload["severity"]>("info");
  const [healthTitle, setHealthTitle] = useState("");
  const [healthBody, setHealthBody] = useState("");
  const [healthDate, setHealthDate] = useState("");
  const [batchTab, setBatchTab] = useState<BatchTab>("health");
  const [sellChooserOpen, setSellChooserOpen] = useState(false);
  const [exitKind, setExitKind] = useState<LivestockExitKind | null>(null);

  const batchQuery = useQuery({
    queryKey: ["farmBatch", farmId, batchId, activeProfileId],
    queryFn: () => fetchFarmBatch(accessToken, farmId, batchId, activeProfileId)
  });

  const buildBatchWeightPayload = () => {
    const avg = Number.parseFloat(avgText.replace(",", "."));
    if (!Number.isFinite(avg) || avg <= 0) {
      throw new Error("Indiquez un poids moyen valide (kg).");
    }
    let headcountSnapshot: number | undefined;
    const ht = headText.trim();
    if (ht) {
      const h = Number.parseInt(ht, 10);
      if (!Number.isFinite(h) || h < 0) {
        throw new Error("Effectif optionnel : nombre entier positif.");
      }
      headcountSnapshot = h;
    }
    return {
      avgWeightKg: avg,
      headcountSnapshot,
      note: noteText.trim() || undefined
    };
  };

  const mutation = useOfflineMutation({
    farmId,
    type: "cheptel.postBatchWeight",
    label: t("offline.labels.batchWeight"),
    mutationFn: async () => {
      const payload = buildBatchWeightPayload();
      return postBatchWeight(
        accessToken,
        farmId,
        batchId,
        payload,
        activeProfileId
      );
    },
    buildOfflineItem: () => {
      const payload = buildBatchWeightPayload();
      return {
        calls: [
          {
            method: "POST",
            path: `/farms/${farmId}/batches/${batchId}/weights`,
            body: payload
          }
        ],
        invalidateRoots: ["farmBatch", "farmBatches"]
      };
    },
    onSuccess: (data) => {
      setAvgText("");
      setHeadText("");
      setNoteText("");
      void queryClient.invalidateQueries({
        queryKey: ["farmBatch", farmId, batchId]
      });
      void queryClient.invalidateQueries({
        queryKey: ["farmBatches", farmId]
      });
      if (isOfflineQueuedResult(data)) {
        Alert.alert(t("common.infoTitle"), offlineQueuedMessage(t));
      }
    },
    onQueued: () => {
      setAvgText("");
      setHeadText("");
      setNoteText("");
      Alert.alert(t("common.infoTitle"), offlineQueuedMessage(t));
    },
    onError: (e: Error) => {
      Alert.alert(t("common.errors.saveFailed"), getUserFacingError(e, t));
    }
  });

  const healthQuery = useQuery({
    queryKey: ["batchHealthEvents", farmId, batchId, activeProfileId],
    queryFn: () =>
      fetchBatchHealthEvents(
        accessToken,
        farmId,
        batchId,
        activeProfileId
      ),
    enabled: Boolean(batchQuery.data)
  });

  const healthMutation = useMutation({
    mutationFn: async () => {
      const t = healthTitle.trim();
      if (!t) {
        throw new Error("Le titre de l’événement est obligatoire.");
      }
      const payload: PostBatchHealthEventPayload = {
        severity: healthSeverity,
        title: t,
        body: healthBody.trim() || undefined,
        recordedAt: healthDate.trim()
          ? `${healthDate.trim()}T12:00:00.000Z`
          : undefined
      };
      return postBatchHealthEvent(
        accessToken,
        farmId,
        batchId,
        payload,
        activeProfileId
      );
    },
    onSuccess: () => {
      setHealthTitle("");
      setHealthBody("");
      setHealthDate("");
      setHealthSeverity("info");
      void queryClient.invalidateQueries({
        queryKey: ["batchHealthEvents", farmId, batchId]
      });
    },
    onError: (e: Error) => {
      Alert.alert(t("common.errors.saveFailed"), getUserFacingError(e, t));
    }
  });

  const { confirmDelete: confirmDeleteBatch, isDeleting } = useDeleteFarmBatch({
    farmId,
    accessToken: accessToken!,
    activeProfileId,
    onDeleted: () => navigation.goBack()
  });

  const batch = batchQuery.data;
  const loading = batchQuery.isPending;
  const err =
    batchQuery.error instanceof Error
      ? getUserFacingError(batchQuery.error, t)
      : batchQuery.error
        ? String(batchQuery.error)
        : null;

  const mergedTimeline = useMemo(() => {
    if (!batch) {
      return [];
    }
    const rows: Array<{
      id: string;
      title: string;
      subtitle: string;
      timeLabel: string;
      ts: number;
    }> = [];
    for (const w of batch.weights) {
      const ts = new Date(w.measuredAt).getTime();
      rows.push({
        id: `w-${w.id}`,
        title: "Pesée",
        subtitle: `${formatKg(w.avgWeightKg)} moyenne`,
        timeLabel: new Date(w.measuredAt).toLocaleString(),
        ts
      });
    }
    const healthRows = healthQuery.data ?? [];
    for (const ev of healthRows) {
      const ts = new Date(ev.recordedAt).getTime();
      rows.push({
        id: `h-${ev.id}`,
        title: ev.title,
        subtitle: SEVERITY_FR[ev.severity] ?? ev.severity,
        timeLabel: new Date(ev.recordedAt).toLocaleString(),
        ts
      });
    }
    return rows.sort((a, b) => b.ts - a.ts);
  }, [batch, healthQuery.data]);

  if (loading) {
    return (
      <ScreenLoading />
    );
  }

  if (err || !batch) {
    return (
      <ScreenError message={err || "Bande introuvable."} />
    );
  }

  const speciesLabel = [batch.species.name, batch.breed?.name]
    .filter(Boolean)
    .join(" · ");

  const onSellChoice = (choice: SellChooserChoice) => {
    if (choice === "marketplace") {
      navigation.navigate("CreateMarketplaceListing", { farmId });
      return;
    }
    setExitKind("sale");
  };

  return (
    <View style={styles.root}>
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingBottom: bottomInset }]}
      keyboardShouldPersistTaps="handled"
    >
      <CheptelBatchDetailHeader
        batchName={route.params.batchName}
        farmName={route.params.farmName}
        headCount={batch.headcount}
        speciesLabel={speciesLabel}
        statusLabel={batch.status != null ? String(batch.status) : "—"}
      />
      {batch.notes ? (
        <Text style={styles.notes}>{batch.notes}</Text>
      ) : null}

      <ScreenSection title={t("cheptel.exits.sectionTitle")} plain>
        <ExitVerbActions
          onSelect={(kind) => {
            if (kind === "sale") {
              setSellChooserOpen(true);
              return;
            }
            setExitKind(kind);
          }}
        />
      </ScreenSection>

      <View style={styles.segmentWrap}>
        <SegmentedControl
          items={[
            { key: "health", label: "Santé" },
            { key: "weight", label: "Poids" },
            { key: "feed", label: "Alim." },
            { key: "events", label: "Journal" }
          ]}
          activeKey={batchTab}
          onChange={(k) => setBatchTab(k as BatchTab)}
        />
      </View>

      {batchTab === "weight" ? (
        <>
          <Text style={styles.section}>Enregistrer une pesée (poids moyen)</Text>
          <View style={styles.form}>
            <TextField
              label="Poids moyen par tête"
              suffix="kg"
              value={avgText}
              onChangeText={setAvgText}
              keyboardType="decimal-pad"
            />
            <TextField
              label="Effectif au moment de la pesée"
              hint="Facultatif"
              value={headText}
              onChangeText={setHeadText}
              keyboardType="number-pad"
            />
            <TextField
              label="Note"
              hint="Facultatif"
              value={noteText}
              onChangeText={setNoteText}
            />
            <Button
              label="Ajouter la pesée"
              onPress={() => mutation.mutate()}
              loading={mutation.isPending}
              disabled={mutation.isPending}
            />
          </View>

          <Text style={[styles.section, styles.historyTitle]}>Historique</Text>
          {batch.weights.length === 0 ? (
            <Text style={styles.emptyHist}>Aucune pesée enregistrée.</Text>
          ) : (
            batch.weights.map((row) => (
              <Card key={row.id} padding="md" style={styles.histCard}>
                <Text style={styles.rowMain}>{formatKg(row.avgWeightKg)}</Text>
                <Text style={styles.rowSub}>
                  {new Date(row.measuredAt).toLocaleString()}
                  {row.headcountSnapshot != null
                    ? ` · ${row.headcountSnapshot} têtes`
                    : ""}
                </Text>
                {row.note ? (
                  <Text style={styles.rowNote}>{row.note}</Text>
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : null}

      {batchTab === "health" ? (
        <>
          <Text style={[styles.section, styles.healthSectionTitle]}>
            Santé de la bande
          </Text>
          {healthQuery.isError ? (
            <Note
              tone="danger"
              actionLabel={t("common.retry")}
              onAction={() => void healthQuery.refetch()}
            >
              Impossible de charger l’historique santé de la bande. Vérifiez votre accès santé sur cette ferme.
            </Note>
          ) : healthQuery.isPending ? (
            <SkeletonList rows={2} />
          ) : (
            <>
              <Text style={styles.subSection}>Nouvel événement</Text>
              <View style={styles.form}>
                <ChipGroup
                  label="Gravité"
                  options={SEVERITY_OPTIONS}
                  value={healthSeverity}
                  onChange={setHealthSeverity}
                />
                <TextField
                  label="Titre"
                  value={healthTitle}
                  onChangeText={setHealthTitle}
                />
                <TextField
                  label="Détail clinique, traitement"
                  hint="Facultatif"
                  value={healthBody}
                  onChangeText={setHealthBody}
                  multiline
                />
              <AppDatePicker
                isoValue={healthDate}
                onIsoChange={setHealthDate}
                farmId={farmId}
                maxDate={new Date()}
                placeholder="Date de l'événement (optionnel)"
              />
                <Button
                  variant="secondary"
                  label="Enregistrer l’événement"
                  onPress={() => healthMutation.mutate()}
                  loading={healthMutation.isPending}
                  disabled={healthMutation.isPending}
                />
              </View>

              <Text style={styles.subSection}>Historique santé</Text>
              {!healthQuery.data?.length ? (
                <Text style={styles.emptyHist}>Aucun événement santé.</Text>
              ) : (
                healthQuery.data.map((ev) => (
                  <HealthEventCard key={ev.id} ev={ev} />
                ))
              )}
            </>
          )}
        </>
      ) : null}

      {batchTab === "feed" ? (
        <Card>
          <Text style={styles.feedTitle}>Alimentation</Text>
          <Text style={styles.feedBody}>
            Suivi des rations, consommation et stock aliment : branche ici les indicateurs
            ICP / ration quotidienne et les entrées de mouvement depuis le module nutrition.
          </Text>
        </Card>
      ) : null}

      {batchTab === "events" ? (
        <>
          <Text style={styles.section}>Journal de la bande</Text>
          {mergedTimeline.length === 0 ? (
            <Text style={styles.emptyHist}>Aucun événement enregistré.</Text>
          ) : (
            <View style={styles.timeline}>
              {mergedTimeline.map((ev) => (
                <EventCard
                  key={ev.id}
                  title={ev.title}
                  subtitle={ev.subtitle}
                  timestamp={ev.timeLabel}
                />
              ))}
            </View>
          )}
        </>
      ) : null}

      {batch.headcount > 0 ? (
        <Text style={styles.deleteHint}>{t("cheptel.batches.deleteBlockedHint")}</Text>
      ) : null}

      <Button
        variant="danger"
        label={t("cheptel.batches.deleteAction")}
        onPress={() =>
          confirmDeleteBatch({
            id: batchId,
            name: route.params.batchName
          })
        }
        loading={isDeleting}
        disabled={isDeleting}
        style={styles.deleteBtn}
      />
    </ScrollView>

    <SellChooserSheet
      visible={sellChooserOpen}
      onClose={() => setSellChooserOpen(false)}
      onChoose={onSellChoice}
    />
    {exitKind ? (
      <BatchExitModal
        visible
        farmId={farmId}
        batchId={batchId}
        batchName={route.params.batchName}
        headcount={batch.headcount}
        accessToken={accessToken!}
        activeProfileId={activeProfileId}
        presetKind={exitKind}
        onClose={() => setExitKind(null)}
        onSaved={() => {
          void batchQuery.refetch();
        }}
      />
    ) : null}
    </View>
  );
}

function HealthEventCard({ ev }: { ev: BatchHealthEventRow }) {
  return (
    <Card padding="md" style={styles.histCard}>
      <View style={styles.healthCardTop}>
        <Text style={styles.healthTitle} numberOfLines={3}>
          {ev.title}
        </Text>
        <Badge
          label={SEVERITY_FR[ev.severity] ?? ev.severity}
          tone={
            ev.severity === "urgent"
              ? "danger"
              : ev.severity === "watch"
                ? "warning"
                : "neutral"
          }
        />
      </View>
      <Text style={styles.rowSub}>
        {new Date(ev.recordedAt).toLocaleString()}
        {ev.recorder?.fullName ? ` · ${ev.recorder.fullName}` : ""}
      </Text>
      {ev.body ? (
        <Text style={styles.rowNote}>{ev.body}</Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.md,
    marginBottom: spacing.lg
  },
  histCard: {
    marginBottom: spacing.sm
  },
  deleteBtn: {
    marginTop: spacing.lg
  },
  root: { flex: 1, backgroundColor: mobileColors.canvas },
  scroll: {
    flex: 1,
    backgroundColor: mobileColors.canvas
  },
  content: {
    padding: mobileSpacing.lg,

  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: mobileColors.canvas
  },
  error: {
    color: mobileColors.error,
    textAlign: "center"
  },
  segmentWrap: {
    marginBottom: mobileSpacing.lg
  },
  timeline: {
    gap: mobileSpacing.md
  },
  feedTitle: {
    fontSize: mobileFontSize.lg,
    fontWeight: "700",
    color: mobileColors.textPrimary,
    marginBottom: 8
  },
  feedBody: {
    fontSize: mobileFontSize.md,
    lineHeight: 20,
    color: mobileColors.textSecondary
  },
  notes: {
    fontSize: mobileFontSize.md,
    color: mobileColors.textSecondary,
    fontStyle: "italic",
    marginBottom: 16
  },
  section: {
    fontSize: mobileFontSize.md,
    fontWeight: "700",
    color: mobileColors.accent,
    marginBottom: 10,
    marginTop: 8
  },
  historyTitle: {
    marginTop: 24
  },
  healthSectionTitle: {
    marginTop: 28
  },
  subSection: {
    fontSize: mobileFontSize.sm,
    fontWeight: "600",
    color: mobileColors.textSecondary,
    marginBottom: 8,
    marginTop: 4
  },
  healthCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8
  },
  healthTitle: {
    flex: 1,
    fontSize: mobileFontSize.md,
    fontWeight: "600",
    color: mobileColors.textPrimary
  },
  emptyHist: {
    color: mobileColors.textSecondary,
    fontStyle: "italic"
  },
  rowMain: {
    fontSize: mobileFontSize.lg,
    fontWeight: "600",
    color: mobileColors.textPrimary
  },
  rowSub: {
    fontSize: mobileFontSize.sm,
    color: mobileColors.textSecondary,
    marginTop: 4
  },
  rowNote: {
    fontSize: mobileFontSize.sm,
    color: mobileColors.textSecondary,
    marginTop: 6
  },
  deleteHint: {
    ...mobileTypography.meta,
    color: mobileColors.textSecondary,
    fontStyle: "italic",
    marginTop: mobileSpacing.xl,
    textAlign: "center"
  }
});
