import { forwardRef, useState } from "react";
import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { controlHeight, semantic, shapeRadius, spacing, typography } from "../../theme/tokens";
import { useKitAccent } from "./useKitAccent";

export type TextFieldProps = Omit<TextInputProps, "style"> & {
  label: string;
  /** Unité affichée dans le champ, à droite (« kg », « FCFA »). */
  suffix?: string;
  hint?: string;
  error?: string | null;
};

/** Champ texte : libellé au-dessus, 52 px, rayon 16, erreur sous le champ. */
export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  { label, suffix, hint, error, multiline, onFocus, onBlur, editable = true, ...rest },
  ref
) {
  const { accent } = useKitAccent();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? semantic.status.danger.solid : focused ? accent : semantic.border;

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.box,
          multiline && styles.boxMulti,
          { borderColor },
          !editable && styles.readOnly
        ]}
      >
        <TextInput
          ref={ref}
          {...rest}
          editable={editable}
          multiline={multiline}
          accessibilityLabel={label}
          placeholderTextColor={semantic.textDisabled}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, multiline && styles.inputMulti]}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { ...typography.label, color: semantic.text },
  box: {
    minHeight: controlHeight.md,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: shapeRadius.input,
    backgroundColor: semantic.surface,
    paddingHorizontal: spacing.md,
    gap: spacing.sm
  },
  boxMulti: { alignItems: "flex-start", paddingVertical: spacing.md },
  readOnly: { backgroundColor: semantic.surfaceMuted },
  input: { flex: 1, ...typography.body, color: semantic.text, paddingVertical: spacing.sm },
  inputMulti: { minHeight: 96, textAlignVertical: "top", paddingVertical: 0 },
  suffix: { ...typography.body, color: semantic.textMuted },
  hint: { ...typography.label, fontWeight: "400", color: semantic.textMuted },
  error: { ...typography.label, fontWeight: "400", color: semantic.status.danger.text }
});
