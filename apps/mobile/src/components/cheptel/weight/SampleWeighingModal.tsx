import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { AppTextField } from "../../common/AppTextField";
import { AppDatePicker } from "../../common/AppDatePicker";
import { BaseModal } from "../../modals/BaseModal";
import { ModalSection } from "../../modals/ModalSection";
import { useModal } from "../../modals/useModal";
import { recordSampleWeighing, type DetectedBatchDto } from "../../../lib/api";
import { toIsoDateString } from "../../../lib/appDate";
import { getUserFacingError } from "../../../lib/userFacingError";
import {
  mobileColors,
  mobileRadius,
  mobileSpacing,
  mobileTypography
} from "../../../theme/mobileTheme";

const DEFAULT_ROWS = 3;
const MAX_ROWS = 10;

type Props = {
  visible: boolean;
  batch: DetectedBatchDto | null;
  farmId: string;
  accessToken: string;
  activeProfileId?: string | null;
  onClose: () => void;
  onSaved: () => void;
};

function parseKg(raw: string): number | null {
  const n = Number.parseFloat(raw.replace(",", ".").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Pesée échantillon : 3 à 5 porcs pesés, la moyenne est appliquée à toute la
 * bande et sert de point de départ au poids estimé.
 */
export function SampleWeighingModal({
  visible,
  batch,
  farmId,
  accessToken,
  activeProfileId,
  onClose,
  onSaved
}: Props) {
  const { t } = useTranslation();
  const { open } = useModal();
  const qc = useQueryClient();
  const [rows, setRows] = useState<string[]>(() => Array(DEFAULT_ROWS).fill(""));
  const [measuredAtIso, setMeasuredAtIso] = useState(() => toIsoDateString(new Date()));

  useEffect(() => {
    if (visible) {
      setRows(Array(DEFAULT_ROWS).fill(""));
      setMeasuredAtIso(toIsoDateString(new Date()));
    }
  }, [visible, batch?.id]);

  const weights = useMemo(
    () => rows.map(parseKg).filter((w): w is number => w != null),
    [rows]
  );
  const average = weights.length
    ? Math.round((weights.reduce((a, b) => a + b, 0) / weights.length) * 10) / 10
    : null;

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!batch || weights.length === 0) {
        throw new Error(t("cheptel.sampleWeighing.invalid"));
      }
      return recordSampleWeighing(
        accessToken,
        farmId,
        {
          animalIds: batch.animalIds,
          sampleWeightsKg: weights,
          measuredAt: measuredAtIso.trim() || undefined
        },
        activeProfileId
      );
    },
    onSuccess: (res) => {
      for (const root of [
        "detectedBatches",
        "farmAnimals",
        "farmCheptel",
        "cheptelGmq",
        "cheptelWeightSeries"
      ]) {
        void qc.invalidateQueries({ queryKey: [root, farmId] });
      }
      onSaved();
      onClose();
      open("success", {
        message: t("cheptel.sampleWeighing.saved", {
          weight: res.avgWeightKg,
          count: res.sampleSize,
          headcount: res.headcount
        }),
        autoDismissMs: 3200
      });
    },
    onError: (e: Error) => Alert.alert(t("common.error"), getUserFacingError(e, t))
  });

  return (
    <BaseModal
      visible={visible}
      onClose={onClose}
      title={t("cheptel.sampleWeighing.title")}
      footerPrimary={
        <Pressable
          style={[styles.primary, weights.length === 0 && styles.primaryOff]}
          testID="sample-weighing-save"
          onPress={() => saveMut.mutate()}
          disabled={saveMut.isPending || weights.length === 0}
        >
          {saveMut.isPending ? (
            <ActivityIndicator color={mobileColors.onAccent} />
          ) : (
            <>
              <Ionicons name="scale-outline" size={18} color={mobileColors.onAccent} />
              <Text style={styles.primaryTx}>{t("cheptel.sampleWeighing.save")}</Text>
            </>
          )}
        </Pressable>
      }
    >
      <ModalSection title={batch?.name ?? ""}>
        <Text style={styles.hint}>
          {t("cheptel.sampleWeighing.hint", { headcount: batch?.headcount ?? 0 })}
        </Text>
        {rows.map((value, i) => (
          <AppTextField
            key={`sample-${i}`}
            testID={`sample-weighing-input-${i}`}
            label={t("cheptel.sampleWeighing.pigLabel", { n: i + 1 })}
            value={value}
            onChangeText={(v) =>
              setRows((prev) => prev.map((r, j) => (j === i ? v : r)))
            }
            keyboardType="decimal-pad"
          />
        ))}
        {rows.length < MAX_ROWS ? (
          <Pressable
            style={styles.addRow}
            onPress={() => setRows((prev) => [...prev, ""])}
          >
            <Text style={styles.addRowTx}>＋ {t("cheptel.sampleWeighing.addPig")}</Text>
          </Pressable>
        ) : null}
        <AppDatePicker
          farmId={farmId}
          isoValue={measuredAtIso}
          onIsoChange={setMeasuredAtIso}
          label={t("cheptel.weight.measuredAt")}
          maxDate={new Date()}
        />
        <View style={styles.avgBox}>
          <Text style={styles.avgTx}>
            {average != null
              ? t("cheptel.sampleWeighing.average", {
                  weight: average,
                  count: weights.length
                })
              : t("cheptel.sampleWeighing.noWeights")}
          </Text>
        </View>
      </ModalSection>
    </BaseModal>
  );
}

const styles = StyleSheet.create({
  hint: { ...mobileTypography.meta, color: mobileColors.textSecondary },
  addRow: { paddingVertical: mobileSpacing.sm },
  addRowTx: { color: mobileColors.accent, fontWeight: "600" },
  avgBox: {
    marginTop: mobileSpacing.sm,
    padding: mobileSpacing.md,
    borderRadius: mobileRadius.md,
    backgroundColor: mobileColors.surfaceMuted
  },
  avgTx: { ...mobileTypography.body, fontWeight: "700" },
  primary: {
    backgroundColor: mobileColors.accent,
    borderRadius: mobileRadius.pill,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  primaryOff: { opacity: 0.5 },
  primaryTx: { color: mobileColors.onAccent, fontWeight: "700" }
});
