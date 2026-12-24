import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { semantic, spacing, typography } from "../../theme/tokens";
import { Card } from "./Card";

export type KpiTileProps = {
  label: string;
  /** Valeur déjà formatée (« 214 », « 1,25 M FCFA » via `formatMoneyCompact`). */
  value: string;
  /** Tendance ou statut : un `Badge`, une jauge… */
  footer?: ReactNode;
  onPress?: () => void;
};

/** Chiffre clé : libellé, valeur, tendance. Le graphique va en dessous, pas à la place. */
export function KpiTile({ label, value, footer, onPress }: KpiTileProps) {
  return (
    <Card padding="md" onPress={onPress} accessibilityLabel={`${label} : ${value}`} style={styles.tile}>
      <Text numberOfLines={1} style={styles.label}>
        {label}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.value}>
        {value}
      </Text>
      {footer}
    </Card>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, gap: spacing.xs },
  label: { ...typography.label, color: semantic.textMuted },
  value: { ...typography.screenTitle, color: semantic.text, fontVariant: ["tabular-nums"] }
});
