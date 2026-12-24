import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { mobileColors, mobileRadius, mobileFontSize } from "../theme/mobileTheme";
import { useFocusEffect } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useScreenTitle } from "../hooks/useScreenTitle";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";
import { VetModuleGate } from "../components/VetModuleGate";
import { useSession } from "../context/SessionContext";
import { useScrollBottomPad } from "../hooks/useScrollBottomPad";
import type { VetConsultationStatusDto } from "../lib/api";
import { fetchVetConsultations } from "../lib/api";
import type { RootStackParamList } from "../types/navigation";
import { getQueryErrorMessage, getUserFacingError } from "../lib/userFacingError";
import { producerColors } from "../theme/producerTheme";

type Props = NativeStackScreenProps<RootStackParamList, "FarmVetConsultations">;

const STATUS_FR: Record<string, string> = {
  open: "Ouverte",
  in_progress: "En cours",
  resolved: "Résolue",
  cancelled: "Annulée"
};

type VetFilterKey = "all" | VetConsultationStatusDto;

const FILTERS: { key: VetFilterKey; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "open", label: "Ouvertes" },
  { key: "in_progress", label: "En cours" },
  { key: "resolved", label: "Résolues" },
  { key: "cancelled", label: "Annulées" }
];

export function FarmVetConsultationsScreen({ route, navigation }: Props) {
  const { farmId, farmName } = route.params;
  const { t } = useTranslation();
  const { accessToken, activeProfileId, clientFeatures } = useSession();
  const scrollPad = useScrollBottomPad();
  const [filter, setFilter] = useState<VetFilterKey>("all");

  useScreenTitle(navigation, t("navigation.screenTitles.vetConsultations"), {
    headerRight: clientFeatures.vetConsultations
      ? () => (
          <TouchableOpacity
            onPress={() =>
              navigation.navigate("CreateVetConsultation", { farmId, farmName })
            }
            style={styles.headerBtn}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          >
            <Text style={styles.headerBtnText}>+ Dossier</Text>
          </TouchableOpacity>
        )
      : undefined
  });

  const q = useQuery({
    queryKey: ["vetConsultations", farmId, activeProfileId, filter],
    queryFn: () =>
      fetchVetConsultations(
        accessToken,
        farmId,
        activeProfileId,
        filter === "all" ? undefined : filter
      ),
    enabled: clientFeatures.vetConsultations
  });

  useFocusEffect(
    useCallback(() => {
      void q.refetch();
    }, [q.refetch])
  );

  if (!clientFeatures.vetConsultations) {
    return (
      <VetModuleGate>
        <View />
      </VetModuleGate>
    );
  }

  if (q.isPending) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={mobileColors.accent} />
      </View>
    );
  }

  const err =
    getQueryErrorMessage(q.error, t);

  if (err) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{err}</Text>
        <Text style={styles.hint}>
          Scopes requis : vet.read sur cette ferme.
        </Text>
      </View>
    );
  }

  const rows = q.data ?? [];

  return (
    <View style={styles.flex}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterRow}
      >
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[
              styles.filterChip,
              filter === f.key && styles.filterChipOn
            ]}
            onPress={() => setFilter(f.key)}
          >
            <Text
              style={[
                styles.filterChipText,
                filter === f.key && styles.filterChipTextOn
              ]}
            >
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          rows.length === 0 ? styles.emptyList : styles.list,
          { paddingBottom: scrollPad }
        ]}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={() => void q.refetch()}
            tintColor={mobileColors.accent}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Aucune consultation</Text>
            <Text style={styles.emptySub}>
              {filter === "all"
                ? "Créez un dossier pour suivre un cas avec votre vétérinaire (pièces jointes via lien après dépôt sur le stockage)."
                : "Aucun dossier pour ce filtre — essaie « Toutes » ou un autre statut."}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() =>
              navigation.navigate("VetConsultationDetail", {
                farmId,
                farmName,
                consultationId: item.id
              })
            }
          >
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.subject}
            </Text>
            <Text style={styles.cardMeta}>
              {STATUS_FR[item.status] ?? item.status} ·{" "}
              {new Date(item.openedAt).toLocaleDateString("fr-FR")}
            </Text>
            {item.animal ? (
              <Text style={styles.cardAnimal}>
                Animal : {item.animal.tagCode ?? item.animal.publicId}
              </Text>
            ) : null}
            {item.summary ? (
              <Text style={styles.cardPreview} numberOfLines={2}>
                {item.summary}
              </Text>
            ) : null}
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: mobileColors.canvas },
  farmHint: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    fontSize: mobileFontSize.sm,
    color: mobileColors.textSecondary
  },
  filterScroll: { maxHeight: 48, marginBottom: 4 },
  filterRow: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center"
  },
  filterChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: mobileRadius.xl,
    borderWidth: 1,
    borderColor: producerColors.oliveBorder,
    backgroundColor: mobileColors.background,
    marginRight: 8
  },
  filterChipOn: {
    borderColor: mobileColors.accent,
    backgroundColor: producerColors.oliveChipBg
  },
  filterChipText: {
    fontSize: mobileFontSize.sm,
    color: mobileColors.textTertiary
  },
  filterChipTextOn: {
    color: mobileColors.textPrimary,
    fontWeight: "600"
  },
  list: { padding: 16, paddingTop: 4 },
  emptyList: { flexGrow: 1 },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: mobileColors.canvas
  },
  error: { color: producerColors.accent, textAlign: "center", marginBottom: 8 },
  hint: { fontSize: mobileFontSize.sm, color: mobileColors.textSecondary, textAlign: "center" },
  emptyBox: { padding: 32 },
  emptyTitle: {
    fontSize: mobileFontSize.lg,
    fontWeight: "700",
    color: mobileColors.textPrimary,
    marginBottom: 8
  },
  emptySub: { fontSize: mobileFontSize.md, color: mobileColors.textSecondary, lineHeight: 20 },
  card: {
    backgroundColor: mobileColors.background,
    borderRadius: mobileRadius.md,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: producerColors.oliveBorderWarm
  },
  cardTitle: { fontSize: mobileFontSize.lg, fontWeight: "700", color: mobileColors.textPrimary },
  cardMeta: { fontSize: mobileFontSize.sm, color: mobileColors.textSecondary, marginTop: 6 },
  cardAnimal: { fontSize: mobileFontSize.sm, color: mobileColors.accent, marginTop: 4 },
  cardPreview: { fontSize: mobileFontSize.md, color: producerColors.oliveInk, marginTop: 8 },
  headerBtn: { marginRight: 4 },
  headerBtnText: { color: mobileColors.accent, fontWeight: "600", fontSize: mobileFontSize.md }
});
