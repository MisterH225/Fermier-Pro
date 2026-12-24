import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { controlHeight, iconSize, radius, semantic, spacing, typography } from "../../theme/tokens";
import type { KitIconName } from "./types";
import { useKitAccent } from "./useKitAccent";

export type ListRowProps = {
  title: string;
  subtitle?: string;
  icon?: KitIconName;
  /** Valeur courte à droite (« 62 kg ») ou un `Badge`. */
  trailing?: string | ReactNode;
  onPress?: () => void;
  /** Chevron à droite quand la ligne ouvre un écran (défaut : si `onPress` et pas de `trailing`). */
  showChevron?: boolean;
  /** Séparateur sous la ligne (à couper sur la dernière ligne d'une carte). */
  divider?: boolean;
  testID?: string;
};

/** Ligne de liste : 64 px, tuile d'icône 40, titre, sous-titre, une valeur à droite. */
export function ListRow({
  title,
  subtitle,
  icon,
  trailing,
  onPress,
  showChevron,
  divider = true,
  testID
}: ListRowProps) {
  const { accent, accentSoft } = useKitAccent();
  const chevron = showChevron ?? (Boolean(onPress) && trailing == null);

  const content = (
    <>
      {icon ? (
        <View style={[styles.tile, { backgroundColor: accentSoft }]}>
          <Ionicons name={icon} size={iconSize.md} color={accent} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {typeof trailing === "string" ? <Text style={styles.value}>{trailing}</Text> : trailing}
      {chevron ? <Ionicons name="chevron-forward" size={iconSize.md} color={semantic.textDisabled} /> : null}
    </>
  );

  const rowStyle = [styles.row, divider && styles.divider];
  if (!onPress) {
    return (
      <View testID={testID} style={rowStyle}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={({ pressed }) => [...rowStyle, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: controlHeight.row,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: semantic.surface
  },
  divider: { borderBottomWidth: 1, borderBottomColor: semantic.border },
  pressed: { backgroundColor: semantic.surfaceMuted },
  tile: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center"
  },
  text: { flex: 1, minWidth: 0 },
  title: { ...typography.rowTitle, color: semantic.text },
  subtitle: { ...typography.label, fontWeight: "400", color: semantic.textMuted },
  value: { ...typography.rowTitle, fontWeight: "700", color: semantic.text, fontVariant: ["tabular-nums"] }
});
