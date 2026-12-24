import { StyleSheet, View, type DimensionValue } from "react-native";
import { controlHeight, radius, semantic, spacing } from "../../theme/tokens";
import { Card } from "./Card";

export type SkeletonProps = {
  width?: DimensionValue;
  height?: number;
  rounded?: "sm" | "md" | "pill";
};

/** Bloc gris à la place d'un contenu qui charge. La roue reste dans les boutons. */
export function Skeleton({ width = "100%", height = 12, rounded = "sm" }: SkeletonProps) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.block, { width, height, borderRadius: radius[rounded] }]}
    />
  );
}

/** Squelette d'une liste de lignes (`ListRow`) dans une carte. */
export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <Card padding="none" accessibilityLabel="Chargement">
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={[styles.row, i < rows - 1 && styles.divider]}>
          <Skeleton width={40} height={40} rounded="md" />
          <View style={styles.text}>
            <Skeleton width={i % 2 ? "50%" : "60%"} />
            <Skeleton width="35%" height={10} />
          </View>
          <Skeleton width={44} height={14} />
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: semantic.border },
  row: {
    minHeight: controlHeight.row,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md
  },
  divider: { borderBottomWidth: 1, borderBottomColor: semantic.border },
  text: { flex: 1, gap: spacing.sm }
});
