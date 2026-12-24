import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { controlHeight, iconSize, radius, semantic, spacing } from "../../theme/tokens";
import type { KitIconName } from "./types";

export type IconButtonProps = {
  icon: KitIconName;
  /** Obligatoire : lu par le lecteur d'écran. */
  label: string;
  onPress?: () => void;
  /** Pastille de compteur (notifications). */
  badgeCount?: number;
  disabled?: boolean;
  testID?: string;
};

/** Bouton icône rond 44 px (en-têtes). */
export function IconButton({ icon, label, onPress, badgeCount, disabled, testID }: IconButtonProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={spacing.xs}
      style={({ pressed }) => [styles.btn, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Ionicons name={icon} size={iconSize.lg} color={semantic.text} />
      {badgeCount && badgeCount > 0 ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: controlHeight.sm,
    height: controlHeight.sm,
    borderRadius: radius.pill,
    backgroundColor: semantic.background,
    alignItems: "center",
    justifyContent: "center"
  },
  pressed: { backgroundColor: semantic.border },
  disabled: { opacity: 0.45 },
  dot: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    width: spacing.sm,
    height: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: semantic.status.danger.vivid,
    borderWidth: 1.5,
    borderColor: semantic.background
  }
});
