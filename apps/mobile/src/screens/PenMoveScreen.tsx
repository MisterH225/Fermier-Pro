import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { mobileColors, mobileRadius, mobileFontSize } from "../theme/mobileTheme";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getUserFacingError } from "../lib/userFacingError";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { HousingModuleGate } from "../components/HousingModuleGate";
import { useSession } from "../context/SessionContext";
import { useScrollBottomPad } from "../hooks/useScrollBottomPad";
import { fetchFarmBarn, fetchFarmBarns, postPenMove } from "../lib/api";
import { invalidateCheptelCaches, CHEPTEL_PEN_MOVE_ROOTS } from "../lib/cheptelQueries";
import { resolvePenOccupancy } from "../lib/penOccupancy";
import type { RootStackParamList } from "../types/navigation";
import { producerColors } from "../theme/producerTheme";

type Props = NativeStackScreenProps<RootStackParamList, "PenMove">;

export function PenMoveScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const {
    farmId,
    farmName,
    fromPenId,
    fromPenLabel,
    animalId,
    batchId,
    occupantSummary
  } = route.params;
  const { accessToken, activeProfileId, clientFeatures } = useSession();
  const qc = useQueryClient();
  const scrollPad = useScrollBottomPad();
  const [selectedBarnId, setSelectedBarnId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const hasAnimal = Boolean(animalId);
  const hasBatch = Boolean(batchId);
  const occupantOk =
    (hasAnimal && !hasBatch) || (!hasAnimal && hasBatch);

  const barnsQuery = useQuery({
    queryKey: ["farmBarns", farmId, activeProfileId],
    queryFn: () => fetchFarmBarns(accessToken, farmId, activeProfileId),
    enabled: clientFeatures.housing && occupantOk
  });

  const barnDetailQuery = useQuery({
    queryKey: ["farmBarn", farmId, selectedBarnId, activeProfileId],
    queryFn: () =>
      fetchFarmBarn(accessToken, farmId, selectedBarnId!, activeProfileId),
    enabled:
      clientFeatures.housing && !!selectedBarnId && occupantOk
  });

  const mutation = useMutation({
    mutationFn: (toPenId: string) =>
      postPenMove(
        accessToken,
        farmId,
        {
          toPenId,
          fromPenId,
          ...(animalId ? { animalId } : {}),
          ...(batchId ? { batchId } : {}),
          ...(note.trim() ? { note: note.trim() } : {})
        },
        activeProfileId
      ),
    onSuccess: () => {
      invalidateCheptelCaches(qc, farmId, CHEPTEL_PEN_MOVE_ROOTS);
      navigation.goBack();
    },
    onError: (e: Error) => {
      Alert.alert("Déplacement impossible", getUserFacingError(e, t));
    }
  });

  const confirmMove = (toPenId: string, toPenName: string) => {
    if (toPenId === fromPenId) {
      Alert.alert(
        "Même loge",
        "Choisissez une autre loge que celle d’origine."
      );
      return;
    }
    Alert.alert(
      "Confirmer le déplacement",
      `Vers la loge « ${toPenName} » ?`,
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Déplacer",
          onPress: () => mutation.mutate(toPenId)
        }
      ]
    );
  };

  if (!clientFeatures.housing) {
    return (
      <HousingModuleGate>
        <View />
      </HousingModuleGate>
    );
  }

  if (!occupantOk) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>
          Mouvement invalide : indique un animal ou une bande (pas les deux).
        </Text>
      </View>
    );
  }

  const barns = barnsQuery.data ?? [];
  const pens =
    barnDetailQuery.data?.pens?.filter((p) => p.id !== fromPenId) ?? [];

  const occupantFallback = hasAnimal
    ? `Animal ${animalId!.slice(0, 8)}…`
    : `Bande ${batchId!.slice(0, 8)}…`;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: scrollPad }]}>
        <Text style={styles.fromLine}>
          Depuis : {fromPenLabel ?? "Loge"} —{" "}
          {occupantSummary ?? occupantFallback}
        </Text>

        <Text style={styles.label}>Note (optionnel)</Text>
        <TextInput
          style={[styles.input, styles.noteInput]}
          value={note}
          onChangeText={setNote}
          placeholder="Motif, observations…"
          placeholderTextColor={producerColors.textMuted}
          multiline
        />

        {!selectedBarnId ? (
          <>
            <Text style={styles.sectionTitle}>Choisir un bâtiment</Text>
            {barnsQuery.isPending ? (
              <ActivityIndicator color={producerColors.olive} />
            ) : (
              barns.map((b) => (
                <TouchableOpacity
                  key={b.id}
                  style={styles.card}
                  onPress={() => setSelectedBarnId(b.id)}
                >
                  <Text style={styles.cardTitle}>{b.name}</Text>
                  <Text style={styles.cardMeta}>
                    {b._count.pens} loge{b._count.pens === 1 ? "" : "s"}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </>
        ) : (
          <>
            <TouchableOpacity
              style={styles.backBarn}
              onPress={() => setSelectedBarnId(null)}
            >
              <Text style={styles.backBarnText}>← Autre bâtiment</Text>
            </TouchableOpacity>
            <Text style={styles.sectionTitle}>Choisir une loge d’arrivée</Text>
            {barnDetailQuery.isPending ? (
              <ActivityIndicator color={producerColors.olive} />
            ) : pens.length === 0 ? (
              <Text style={styles.muted}>
                Aucune autre loge dans ce bâtiment. Choisis un autre bâtiment.
              </Text>
            ) : (
              pens.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={styles.card}
                  disabled={mutation.isPending}
                  onPress={() => confirmMove(p.id, p.name)}
                >
                  <Text style={styles.cardTitle}>{p.name}</Text>
                  <Text style={styles.cardMeta}>
                    Occupation : {resolvePenOccupancy(p)}
                    {p.capacity != null ? ` · Cap. ${p.capacity}` : ""}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: mobileColors.canvas },
  content: { padding: 16 },
  centered: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: mobileColors.canvas
  },
  error: { color: producerColors.accent, textAlign: "center" },
  hint: { fontSize: mobileFontSize.sm, color: mobileColors.textSecondary, marginBottom: 6 },
  fromLine: {
    fontSize: mobileFontSize.md,
    color: producerColors.olive,
    marginBottom: 16,
    fontWeight: "600"
  },
  label: {
    fontSize: mobileFontSize.sm,
    fontWeight: "700",
    color: producerColors.oliveInk,
    marginBottom: 8
  },
  input: {
    backgroundColor: mobileColors.background,
    borderRadius: mobileRadius.md,
    borderWidth: 1,
    borderColor: producerColors.oliveBorderWarm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: mobileFontSize.lg,
    color: mobileColors.textPrimary,
    marginBottom: 16
  },
  noteInput: { minHeight: 72, textAlignVertical: "top" },
  sectionTitle: {
    fontSize: mobileFontSize.lg,
    fontWeight: "700",
    color: mobileColors.textPrimary,
    marginBottom: 10
  },
  card: {
    backgroundColor: mobileColors.background,
    borderRadius: mobileRadius.md,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: producerColors.oliveBorderWarm
  },
  cardTitle: { fontSize: mobileFontSize.lg, fontWeight: "700", color: mobileColors.textPrimary },
  cardMeta: { fontSize: mobileFontSize.sm, color: mobileColors.textSecondary, marginTop: 6 },
  backBarn: { marginBottom: 12 },
  backBarnText: { fontSize: mobileFontSize.md, fontWeight: "700", color: producerColors.olive },
  muted: { fontSize: mobileFontSize.md, color: mobileColors.textSecondary }
});
