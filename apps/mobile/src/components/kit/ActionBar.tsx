import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { semantic, spacing, typography } from "../../theme/tokens";

export type ActionBarProps = {
  /** Un `Button` principal, éventuellement un second en dessous. */
  children: ReactNode;
  /** Une phrase courte au-dessus du bouton (« Brouillon : invisible tant que… »). */
  note?: string;
};

/** Barre d'action fixe en bas d'écran : l'action principale toujours au même endroit. */
export function ActionBar({ children, note }: ActionBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: semantic.surface,
    borderTopWidth: 1,
    borderTopColor: semantic.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm
  },
  note: { ...typography.label, fontWeight: "400", color: semantic.textMuted, textAlign: "center" }
});
