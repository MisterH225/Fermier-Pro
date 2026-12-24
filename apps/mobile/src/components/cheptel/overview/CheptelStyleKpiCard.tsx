import { StyleSheet, Text, View } from "react-native";
import { radius, semantic, spacing, typography } from "../../../theme/tokens";

export type CheptelStyleKpiCardProps = {
  /** @deprecated Plus affiché (émojis retirés) ; gardé pour les appels existants. */
  icon?: string;
  /** @deprecated Les tuiles sont blanches ; gardé pour les appels existants. */
  bg?: string;
  /** Couleur du repère à côté du libellé (et du mini-graphe passé en `widget`). */
  accent: string;
  label: string;
  value: string;
  unit?: string;
  widget?: React.ReactNode;
  /** Occupe toute la largeur de la grille. */
  fullWidth?: boolean;
};

/**
 * Chiffre clé des modules (cheptel, gestation, santé, finance, rentabilité) :
 * même forme que `KpiTile` du kit — carte blanche, libellé, valeur, mini-graphe à droite.
 */
export function CheptelStyleKpiCard({
  accent,
  label,
  value,
  unit,
  widget,
  fullWidth
}: CheptelStyleKpiCardProps) {
  return (
    <View
      style={[styles.card, fullWidth && styles.cardFullWidth]}
      accessible
      accessibilityLabel={`${label} : ${value}${unit ? ` ${unit}` : ""}`}
    >
      <View style={styles.topRow}>
        <View style={[styles.dot, { backgroundColor: accent }]} />
        <Text style={styles.label} numberOfLines={2}>
          {label}
        </Text>
      </View>
      <View style={styles.bottomRow}>
        <View style={styles.valueCol}>
          <Text
            style={styles.value}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {value}
          </Text>
          {unit ? <Text style={styles.unit}>{unit}</Text> : null}
        </View>
        {widget ? <View style={styles.widgetCol}>{widget}</View> : null}
      </View>
    </View>
  );
}

export const cheptelKpiGridStyles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  half: {
    width: "47%",
    flexGrow: 1,
    minWidth: "46%"
  }
});

const styles = StyleSheet.create({
  card: {
    flexGrow: 1,
    backgroundColor: semantic.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: semantic.border,
    padding: spacing.md,
    gap: spacing.sm
  },
  cardFullWidth: {
    width: "100%"
  },
  topRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dot: { width: spacing.sm, height: spacing.sm, borderRadius: radius.pill },
  label: {
    ...typography.label,
    color: semantic.textMuted,
    flex: 1
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  valueCol: { flex: 1, minWidth: 0 },
  value: {
    ...typography.screenTitle,
    color: semantic.text,
    fontVariant: ["tabular-nums"]
  },
  unit: { ...typography.caption, color: semantic.textMuted },
  widgetCol: { alignItems: "flex-end", justifyContent: "flex-end" }
});
