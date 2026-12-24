import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { semantic, shapeRadius, spacing } from "../../theme/tokens";

export type CardProps = {
  children: ReactNode;
  /** `none` pour une liste de lignes collées aux bords de la carte. */
  padding?: "none" | "md" | "lg";
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** Carte unique : blanche, rayon 16, bordure fine, sans ombre. */
export function Card({ children, padding = "lg", onPress, accessibilityLabel, style, testID }: CardProps) {
  const body = [styles.card, padStyles[padding], style];
  if (!onPress) {
    return (
      <View testID={testID} style={body}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [...body, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: semantic.surface,
    borderRadius: shapeRadius.card,
    borderWidth: 1,
    borderColor: semantic.border,
    overflow: "hidden"
  },
  pressed: { backgroundColor: semantic.surfaceMuted }
});

const padStyles = StyleSheet.create({
  none: { padding: 0 },
  md: { padding: spacing.md },
  lg: { padding: spacing.lg }
});
