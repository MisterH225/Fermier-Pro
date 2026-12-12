import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";
import { useSession } from "../../context/SessionContext";
import { useAppDatePreferences } from "../../hooks/useAppDatePreferences";
import {
  contestCreditDefault,
  fetchMyCreditDefaults,
  fetchSellerCreditDefaults,
  liftCreditDefault,
  type CreditDefaultDto
} from "../../lib/api";
import { formatMarketMoney } from "../../lib/formatMoney";
import { getUserFacingError } from "../../lib/userFacingError";
import {
  mobileColors,
  mobileRadius,
  mobileSpacing,
  mobileStatusSurfaces,
  mobileTypography
} from "../../theme/mobileTheme";
import { useModal } from "../modals/useModal";
import { PrimaryButton } from "../ui/PrimaryButton";
import { SecondaryButton } from "../ui/SecondaryButton";

const CONTEST_MIN = 10;

export const CREDIT_DEFAULTS_QUERY_KEYS = {
  mine: "myCreditDefaults",
  seller: "sellerCreditDefaults"
} as const;

/**
 * Recours après un impayé crédit :
 * - acheteur : achats suspendus, liste des impayés, contestation (une fois) ;
 * - vendeur : impayés signalés, « J'ai finalement reçu le solde » (levée).
 */
export function CreditDefaultsSection() {
  const { t } = useTranslation();
  const { accessToken, activeProfileId } = useSession();
  const queryClient = useQueryClient();
  const { open } = useModal();
  const { formatDate } = useAppDatePreferences();
  const [contestingId, setContestingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const mineQ = useQuery({
    queryKey: [CREDIT_DEFAULTS_QUERY_KEYS.mine, activeProfileId],
    queryFn: () => fetchMyCreditDefaults(accessToken!, activeProfileId),
    enabled: Boolean(accessToken)
  });
  const sellerQ = useQuery({
    queryKey: [CREDIT_DEFAULTS_QUERY_KEYS.seller, activeProfileId],
    queryFn: () => fetchSellerCreditDefaults(accessToken!, activeProfileId),
    enabled: Boolean(accessToken)
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: [CREDIT_DEFAULTS_QUERY_KEYS.mine] });
    void queryClient.invalidateQueries({ queryKey: [CREDIT_DEFAULTS_QUERY_KEYS.seller] });
    void queryClient.invalidateQueries({ queryKey: ["myCreditScore"] });
  };

  const contestMut = useMutation({
    mutationFn: (input: { id: string; reason: string }) =>
      contestCreditDefault(accessToken!, input.id, input.reason, activeProfileId),
    onSuccess: () => {
      setContestingId(null);
      setReason("");
      invalidate();
      open("success", {
        message: t("marketScreen.credit.defaults.contestSuccess"),
        autoDismissMs: 2500
      });
    },
    onError: (e: Error) => Alert.alert(t("common.error"), getUserFacingError(e, t))
  });

  const liftMut = useMutation({
    mutationFn: (id: string) => liftCreditDefault(accessToken!, id, activeProfileId),
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["creditPending"] });
      open("success", {
        message: t("marketScreen.credit.defaults.liftSuccess"),
        autoDismissMs: 2500
      });
    },
    onError: (e: Error) => Alert.alert(t("common.error"), getUserFacingError(e, t))
  });

  const askLift = (row: CreditDefaultDto) =>
    Alert.alert(
      t("marketScreen.credit.defaults.liftConfirmTitle"),
      t("marketScreen.credit.defaults.liftConfirmBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("marketScreen.credit.defaults.liftConfirmAction"),
          onPress: () => liftMut.mutate(row.id)
        }
      ]
    );

  const submitContest = (id: string) => {
    const text = reason.trim();
    if (text.length < CONTEST_MIN) {
      Alert.alert(t("common.error"), t("marketScreen.credit.defaults.contestTooShort"));
      return;
    }
    contestMut.mutate({ id, reason: text });
  };

  const mine = mineQ.data;
  const buyerItems = mine?.items ?? [];
  const sellerItems = (sellerQ.data ?? []).filter((r) => r.isActive);

  if (buyerItems.length === 0 && sellerItems.length === 0) {
    return null;
  }

  const dateOf = (iso: string | null) => (iso ? formatDate(new Date(iso)) : "");

  const header = (row: CreditDefaultDto) => (
    <>
      <Text style={styles.rowTitle}>
        {t("marketScreen.credit.defaults.amount", {
          amount: formatMarketMoney(row.balanceAmount, row.currency),
          title: row.listingTitle
        })}
      </Text>
      <Text style={styles.meta}>
        {t(`marketScreen.credit.defaults.status.${row.status}`)}
        {row.declaredAt
          ? ` · ${t("marketScreen.credit.defaults.declaredOn", { date: dateOf(row.declaredAt) })}`
          : ""}
      </Text>
      {row.reviewNotes ? (
        <Text style={styles.meta}>
          {t("marketScreen.credit.defaults.reviewNotes", { notes: row.reviewNotes })}
        </Text>
      ) : null}
    </>
  );

  return (
    <View style={styles.wrap}>
      {mine?.suspended ? (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>
            {t("marketScreen.credit.defaults.suspendedTitle")}
          </Text>
          <Text style={styles.bannerBody}>
            {t("marketScreen.credit.defaults.suspendedBody")}
          </Text>
        </View>
      ) : null}

      {buyerItems.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>
            {t("marketScreen.credit.defaults.buyerTitle")}
          </Text>
          {buyerItems.map((row) => (
            <View key={row.id} style={styles.card}>
              {header(row)}
              {row.contestReason ? (
                <Text style={styles.meta}>
                  {t("marketScreen.credit.defaults.yourReason", {
                    reason: row.contestReason
                  })}
                </Text>
              ) : null}
              {row.canContest && row.contestDeadline ? (
                <Text style={styles.meta}>
                  {t("marketScreen.credit.defaults.contestUntil", {
                    date: dateOf(row.contestDeadline)
                  })}
                </Text>
              ) : null}
              {row.canContest && contestingId !== row.id ? (
                <SecondaryButton
                  label={t("marketScreen.credit.defaults.contest")}
                  onPress={() => {
                    setContestingId(row.id);
                    setReason("");
                  }}
                />
              ) : null}
              {row.canContest && contestingId === row.id ? (
                <View style={styles.form}>
                  <Text style={styles.formTitle}>
                    {t("marketScreen.credit.defaults.contestTitle")}
                  </Text>
                  <TextInput
                    style={[styles.input, styles.textarea]}
                    value={reason}
                    onChangeText={setReason}
                    multiline
                    maxLength={2000}
                    placeholder={t("marketScreen.credit.defaults.contestPlaceholder")}
                    placeholderTextColor={mobileColors.textSecondary}
                  />
                  <Text style={styles.meta}>
                    {t("marketScreen.credit.defaults.contestHint")}
                  </Text>
                  <PrimaryButton
                    label={t("marketScreen.credit.defaults.contestSubmit")}
                    onPress={() => submitContest(row.id)}
                    loading={contestMut.isPending}
                  />
                  <SecondaryButton
                    label={t("common.cancel")}
                    onPress={() => setContestingId(null)}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </>
      ) : null}

      {sellerItems.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>
            {t("marketScreen.credit.defaults.sellerTitle")}
          </Text>
          {sellerItems.map((row) => (
            <View key={row.id} style={styles.card}>
              {header(row)}
              {row.contestReason ? (
                <Text style={styles.meta}>
                  {t("marketScreen.credit.defaults.buyerReason", {
                    reason: row.contestReason
                  })}
                </Text>
              ) : null}
              <PrimaryButton
                label={t("marketScreen.credit.defaults.lift")}
                onPress={() => askLift(row)}
                loading={liftMut.isPending && liftMut.variables === row.id}
              />
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: mobileSpacing.md },
  banner: {
    backgroundColor: mobileStatusSurfaces.errorBg,
    borderRadius: mobileRadius.md,
    padding: mobileSpacing.md,
    gap: mobileSpacing.xs
  },
  bannerTitle: { ...mobileTypography.body, fontWeight: "700", color: mobileColors.error },
  bannerBody: { ...mobileTypography.meta, color: mobileColors.textPrimary },
  sectionTitle: { ...mobileTypography.cardTitle, color: mobileColors.textPrimary },
  card: {
    backgroundColor: mobileColors.background,
    borderRadius: mobileRadius.lg,
    borderWidth: 1,
    borderColor: mobileColors.border,
    padding: mobileSpacing.md,
    gap: mobileSpacing.sm
  },
  rowTitle: { ...mobileTypography.body, fontWeight: "600", color: mobileColors.textPrimary },
  meta: { ...mobileTypography.meta, color: mobileColors.textSecondary },
  form: { gap: mobileSpacing.sm },
  formTitle: { ...mobileTypography.body, fontWeight: "600", color: mobileColors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: mobileColors.border,
    borderRadius: mobileRadius.md,
    padding: mobileSpacing.sm,
    color: mobileColors.textPrimary
  },
  textarea: { minHeight: 90, textAlignVertical: "top" }
});
