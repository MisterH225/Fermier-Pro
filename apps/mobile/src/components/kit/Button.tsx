import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { controlHeight, iconSize, radius, semantic, spacing, typography } from "../../theme/tokens";
import type { KitIconName } from "./types";
import { useKitAccent, type KitAccent } from "./useKitAccent";

export type ButtonVariant = "primary" | "secondary" | "danger" | "text";

export type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: KitIconName;
  loading?: boolean;
  disabled?: boolean;
  /** Pleine largeur dans une colonne (défaut) ; `false` pour un bouton ajusté au texte. */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityHint?: string;
  /** Accent imposé (écrans qui reçoivent une palette de rôle en paramètre). */
  accent?: Partial<KitAccent>;
};

/**
 * Bouton unique de l'app : 4 variantes, 52 px, forme pilule.
 * Un seul `primary` par écran ; le chargement s'affiche dans le bouton.
 */
export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  fullWidth = true,
  style,
  testID,
  accessibilityHint,
  accent: accentOverride
}: ButtonProps) {
  const { accent, accentStrong, onAccent } = useKitAccent(accentOverride);
  const inactive = disabled || loading;

  const fg =
    variant === "primary"
      ? onAccent
      : variant === "danger"
        ? semantic.status.danger.text
        : variant === "text"
          ? accentStrong
          : accent;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        variant === "text" ? styles.text : styles.solid,
        fullWidth && variant !== "text" ? styles.full : styles.hug,
        variant === "primary" && { backgroundColor: pressed ? accentStrong : accent },
        variant === "secondary" && [styles.outline, { borderColor: accent }],
        variant === "danger" && [styles.outline, { borderColor: semantic.status.danger.border }],
        (variant === "secondary" || variant === "danger") && pressed && styles.pressedSoft,
        variant === "text" && pressed && styles.pressedText,
        inactive && styles.inactive,
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.content}>
          {icon ? <Ionicons name={icon} size={iconSize.md} color={fg} /> : null}
          <Text
            numberOfLines={1}
            style={[variant === "text" ? styles.labelText : styles.label, { color: fg }]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl
  },
  solid: { minHeight: controlHeight.md },
  text: { minHeight: controlHeight.sm, paddingHorizontal: spacing.md },
  full: {},
  hug: { alignSelf: "flex-start" },
  outline: { backgroundColor: semantic.surface, borderWidth: 1.5 },
  pressedSoft: { backgroundColor: semantic.surfaceMuted },
  pressedText: { opacity: 0.7 },
  inactive: { opacity: 0.45 },
  content: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  label: { ...typography.section },
  labelText: { ...typography.rowTitle }
});
