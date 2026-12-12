import { StyleSheet, Text, View } from "react-native";
import type { ProfileType } from "@fermier/types";
import { mobileTypography, mobileKpiPalette, mobileRadius, mobileFontSize } from "../../theme/mobileTheme";
import { buyerColors } from "../../theme/buyerTheme";
import { semantic } from "../../theme/tokens";

const BADGE_META: Record<
  ProfileType,
  { emoji: string; label: string; color: string }
> = {
  producer: { emoji: "🌾", label: "Éleveur", color: semantic.dataviz.green.solid },
  veterinarian: { emoji: "🩺", label: "Vétérinaire", color: semantic.status.info.vivid },
  technician: { emoji: "🔧", label: "Technicien", color: buyerColors.primary },
  buyer: { emoji: "🛒", label: "Acheteur", color: mobileKpiPalette.gestation.accent },
  merchant: { emoji: "🏪", label: "Commerçant", color: semantic.status.warning.text }
};

type Props = {
  profileType: ProfileType;
  anonymous?: boolean;
};

export function ProfileBadge({ profileType, anonymous }: Props) {
  if (anonymous) {
    return null;
  }
  const meta = BADGE_META[profileType];
  if (!meta) {
    return null;
  }
  return (
    <View style={[styles.badge, { borderColor: meta.color }]}>
      <Text style={[styles.text, { color: meta.color }]}>
        {meta.emoji} {meta.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderRadius: mobileRadius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: "flex-start"
  },
  text: {
    ...mobileTypography.meta,
    fontSize: mobileFontSize.xs,
    fontWeight: "600"
  }
});
