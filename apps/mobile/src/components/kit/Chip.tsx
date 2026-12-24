import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { radius, semantic, spacing, typography } from "../../theme/tokens";
import { useKitAccent } from "./useKitAccent";

export type ChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** Appui long (menu d'actions sur l'élément filtré). */
  onLongPress?: () => void;
  testID?: string;
};

/** Puce de filtre : 40 px, pilule ; sélectionnée = accent plein. */
export function Chip({ label, selected = false, onPress, onLongPress, testID }: ChipProps) {
  const { accent, onAccent } = useKitAccent();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={onLongPress ? 500 : undefined}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        selected && { backgroundColor: accent, borderColor: accent },
        pressed && !selected && styles.pressed
      ]}
    >
      <Text numberOfLines={1} style={[styles.text, { color: selected ? onAccent : semantic.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export type ChipOption<T extends string> = { value: T; label: string };

export type ChipGroupProps<T extends string> = {
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Libellé lu par le lecteur d'écran. */
  label: string;
};

/**
 * Groupe de puces à choix unique (2 à 5 choix).
 * Au-delà de 5 choix, utiliser `SelectField`.
 */
export function ChipGroup<T extends string>({ options, value, onChange, label }: ChipGroupProps<T>) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={label}
      contentContainerStyle={styles.row}
    >
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: semantic.border,
    backgroundColor: semantic.surface,
    alignItems: "center",
    justifyContent: "center"
  },
  pressed: { backgroundColor: semantic.surfaceMuted },
  text: { ...typography.label },
  row: { gap: spacing.sm }
});
