import { StyleSheet, Text, View } from "react-native";
import { kpiTones, radius, semantic, spacing, typography, type KpiTone } from "../../../theme/tokens";

export type CheptelStyleKpiCardProps = {
  /** @deprecated Plus affiché (émojis retirés) ; gardé pour les appels existants. */
  icon?: string;
  /** @deprecated Les tuiles sont blanches ; gardé pour les appels existants. */
  bg?: string;
  /** Ton harmonisé de la tuile (fond, valeur, repère). Vert par défaut. */
  tone?: KpiTone;
  /** @deprecated Remplacé par `tone` ; gardé pour les appels existants. */
  accent?: string;
  label: string;
  value: string;
  unit?: string;
  widget?: React.ReactNode;
  /** Occupe toute la largeur de la grille. */
  fullWidth?: boolean;
};

/**
 * Chiffre clé des modules (cheptel, gestation, santé, finance, rentabilité) :
 * même forme partout — fond teinté d'un des six tons harmonisés (`kpiTones`),
 * libellé, valeur dans le ton, mini-graphe à droite.
 */
export function CheptelStyleKpiCard({
  tone = "green",
  label,
  value,
  unit,
  widget,
  fullWidth
}: CheptelStyleKpiCardProps) {
  const c = kpiTones[tone];
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.border },
        fullWidth && styles.cardFullWidth
      ]}
      accessible
      accessibilityLabel={`${label} : ${value}${unit ? ` ${unit}` : ""}`}
    >
      <View style={styles.topRow}>
        <View style={[styles.dot, { backgroundColor: c.mark }]} />
        <Text style={styles.label} numberOfLines={2}>
          {label}
        </Text>
      </View>
      <View style={styles.bottomRow}>
        <View style={styles.valueCol}>
          <Text
            style={[styles.value, { color: c.value }]}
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
    borderRadius: radius.lg,
    borderWidth: 1,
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
    fontVariant: ["tabular-nums"]
  },
  unit: { ...typography.caption, color: semantic.textMuted },
  widgetCol: { alignItems: "flex-end", justifyContent: "flex-end" }
});
