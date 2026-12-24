import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  controlHeight,
  iconSize,
  radius,
  semantic,
  shapeRadius,
  spacing,
  typography
} from "../../theme/tokens";
import { useKitAccent } from "./useKitAccent";

export type SelectOption<T extends string> = { value: T; label: string; hint?: string };

export type SelectFieldProps<T extends string> = {
  label: string;
  options: readonly SelectOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  placeholder?: string;
  error?: string | null;
  disabled?: boolean;
  testID?: string;
};

/**
 * Liste déroulante : un champ qui ouvre une feuille en bas de l'écran.
 * À préférer aux murs de puces dès qu'il y a plus de 5 choix (mois, ferme, catégorie).
 */
export function SelectField<T extends string>({
  label,
  options,
  value,
  onChange,
  placeholder = "Choisir",
  error,
  disabled = false,
  testID
}: SelectFieldProps<T>) {
  const { accent, accentSoft } = useKitAccent();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value) ?? null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        testID={testID}
        disabled={disabled}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${current?.label ?? placeholder}`}
        accessibilityState={{ disabled, expanded: open }}
        style={({ pressed }) => [
          styles.box,
          { borderColor: error ? semantic.status.danger.solid : semantic.border },
          pressed && styles.pressed,
          disabled && styles.disabled
        ]}
      >
        <Text numberOfLines={1} style={[styles.value, !current && styles.placeholder]}>
          {current?.label ?? placeholder}
        </Text>
        <Ionicons name="chevron-down" size={iconSize.md} color={semantic.textMuted} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)} accessibilityLabel="Fermer" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={styles.grab} />
          <Text style={styles.sheetTitle}>{label}</Text>
          <FlatList
            data={options as SelectOption<T>[]}
            keyExtractor={(o) => o.value}
            renderItem={({ item }) => {
              const selected = item.value === value;
              return (
                <Pressable
                  onPress={() => {
                    onChange(item.value);
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.option,
                    selected && { backgroundColor: accentSoft },
                    pressed && !selected && styles.pressed
                  ]}
                >
                  <View style={styles.optionText}>
                    <Text style={styles.optionLabel}>{item.label}</Text>
                    {item.hint ? <Text style={styles.optionHint}>{item.hint}</Text> : null}
                  </View>
                  {selected ? <Ionicons name="checkmark" size={iconSize.md} color={accent} /> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { ...typography.label, color: semantic.text },
  box: {
    minHeight: controlHeight.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1.5,
    borderRadius: shapeRadius.input,
    backgroundColor: semantic.surface,
    paddingHorizontal: spacing.md
  },
  value: { flex: 1, ...typography.body, color: semantic.text },
  placeholder: { color: semantic.textDisabled },
  pressed: { backgroundColor: semantic.surfaceMuted },
  disabled: { opacity: 0.45 },
  error: { ...typography.label, fontWeight: "400", color: semantic.status.danger.text },
  scrim: { flex: 1, backgroundColor: semantic.overlay },
  sheet: {
    maxHeight: "70%",
    backgroundColor: semantic.surface,
    borderTopLeftRadius: shapeRadius.sheet,
    borderTopRightRadius: shapeRadius.sheet,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm
  },
  grab: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: semantic.borderStrong
  },
  sheetTitle: { ...typography.section, color: semantic.text, paddingVertical: spacing.sm },
  option: {
    minHeight: controlHeight.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md
  },
  optionText: { flex: 1, paddingVertical: spacing.sm },
  optionLabel: { ...typography.body, color: semantic.text },
  optionHint: { ...typography.label, fontWeight: "400", color: semantic.textMuted }
});
