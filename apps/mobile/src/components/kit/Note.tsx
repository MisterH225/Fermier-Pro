import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { iconSize, semantic, shapeRadius, spacing, typography } from "../../theme/tokens";
import type { KitIconName } from "./types";

export type NoteTone = "info" | "success" | "warning" | "danger";

export type NoteProps = {
  tone?: NoteTone;
  title?: string;
  children?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
};

const ICONS: Record<NoteTone, KitIconName> = {
  info: "information-circle-outline",
  success: "checkmark-circle-outline",
  warning: "warning-outline",
  danger: "alert-circle-outline"
};

/**
 * Bandeau dans l'écran (information, réussite, avertissement, erreur).
 * Remplace la fenêtre système « Erreur » : l'erreur reste visible avec « Réessayer ».
 */
export function Note({ tone = "info", title, children, actionLabel, onAction }: NoteProps) {
  const s = semantic.status[tone];
  return (
    <View
      accessibilityRole={tone === "danger" ? "alert" : undefined}
      style={[styles.note, { backgroundColor: s.soft }]}
    >
      <Ionicons name={ICONS[tone]} size={iconSize.md} color={s.solid} />
      <View style={styles.body}>
        {title ? <Text style={[styles.title, { color: s.onSoft }]}>{title}</Text> : null}
        {typeof children === "string" ? (
          <Text style={[styles.text, { color: s.onSoft }]}>{children}</Text>
        ) : (
          children
        )}
        {actionLabel && onAction ? (
          <Pressable onPress={onAction} accessibilityRole="button" hitSlop={spacing.sm}>
            <Text style={[styles.action, { color: s.onSoft }]}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    borderRadius: shapeRadius.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md
  },
  body: { flex: 1, gap: spacing.xs },
  title: { ...typography.rowTitle },
  text: { ...typography.body },
  action: { ...typography.rowTitle, textDecorationLine: "underline" }
});
