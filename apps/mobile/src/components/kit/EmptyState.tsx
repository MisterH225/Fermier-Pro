import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { iconSize, semantic, shapeRadius, spacing, typography } from "../../theme/tokens";
import { Button } from "./Button";
import type { KitIconName } from "./types";
import { useKitAccent, type KitAccent } from "./useKitAccent";

export type EmptyStateProps = {
  icon: KitIconName;
  title: string;
  /** Ce que l'utilisateur peut faire, en une phrase. */
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Accent imposé (écrans qui reçoivent une palette de rôle en paramètre). */
  accent?: Partial<KitAccent>;
};

/** Jamais d'écran vide : on dit quoi faire et on propose le bouton. */
export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  accent: accentOverride
}: EmptyStateProps) {
  const { accent, accentSoft } = useKitAccent(accentOverride);
  return (
    <View style={styles.wrap}>
      <View style={[styles.tile, { backgroundColor: accentSoft }]}>
        <Ionicons name={icon} size={iconSize.xl} color={accent} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          fullWidth={false}
          accent={accentOverride}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
  tile: {
    width: 56,
    height: 56,
    borderRadius: shapeRadius.card,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs
  },
  title: { ...typography.section, color: semantic.text, textAlign: "center" },
  message: { ...typography.body, color: semantic.textMuted, textAlign: "center" },
  action: { alignSelf: "center", marginTop: spacing.sm }
});
