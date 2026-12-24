import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MerchantKind } from "../../lib/api";
import { merchantColors, merchantRadius } from "../../theme/merchantTheme";
import { mobileFontSize, mobileSpacing } from "../../theme/mobileTheme";
import { controlHeight, radius, semantic, spacing, typography } from "../../theme/tokens";

const MERCHANT_KINDS: MerchantKind[] = ["standard", "mill"];

type Props = {
  value: MerchantKind;
  onChange: (kind: MerchantKind) => void;
  saving?: boolean;
  testID?: string;
};

/** Chips standard / moulin — profil modal + Paramètres. */
export function MerchantKindSelector({
  value,
  onChange,
  saving = false,
  testID = "merchant-kind-selector"
}: Props) {
  const { t } = useTranslation();

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.chips}>
        {MERCHANT_KINDS.map((kind) => {
          const active = value === kind;
          return (
            <Pressable
              key={kind}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onChange(kind)}
              disabled={saving || active}
              testID={`${testID}-${kind}`}
            >
              <Text style={[styles.chipTx, active && styles.chipTxActive]}>
                {t(`merchant.profile.kind.${kind}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {saving ? (
        <ActivityIndicator size="small" color={merchantColors.primary} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: mobileSpacing.sm
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: mobileSpacing.sm
  },
  chip: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: semantic.border,
    backgroundColor: semantic.surface
  },
  chipActive: {
    backgroundColor: merchantColors.primaryLight,
    borderColor: merchantColors.primary
  },
  chipTx: {
    ...typography.label,
    color: semantic.text
  },
  chipTxActive: {
    color: merchantColors.primary
  }
});
