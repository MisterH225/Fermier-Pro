import { StyleSheet, Text, View } from "react-native";
import { radius, semantic, spacing, typography } from "../../theme/tokens";
import type { KitTone } from "./types";

export type BadgeProps = {
  label: string;
  tone?: KitTone;
  /** Couleurs imposées (anciens appels `StatusBadge`) ; préférer `tone`. */
  backgroundColor?: string;
  color?: string;
};

const TONES: Record<KitTone, { bg: string; fg: string }> = {
  success: { bg: semantic.status.success.soft, fg: semantic.status.success.onSoft },
  warning: { bg: semantic.status.warning.soft, fg: semantic.status.warning.onSoft },
  danger: { bg: semantic.status.danger.soft, fg: semantic.status.danger.onSoft },
  info: { bg: semantic.status.info.soft, fg: semantic.status.info.onSoft },
  neutral: { bg: semantic.background, fg: semantic.textStrong }
};

/** Badge de statut : fond pastel, texte foncé, 24 px. Jamais de fond plein. */
export function Badge({ label, tone = "neutral", backgroundColor, color }: BadgeProps) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: backgroundColor ?? t.bg }]}>
      <Text numberOfLines={1} style={[styles.text, { color: color ?? t.fg }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minHeight: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center"
  },
  text: { ...typography.caption }
});
