import { StyleSheet, Text, View } from "react-native";
import { SmartChart } from "../charts";
import { mobileRadius, mobileSpacing } from "../../theme/mobileTheme";
import { kpiTones, semantic, typography, type KpiTone } from "../../theme/tokens";

/** Palettes pastel (réf. dashboard bien-être : orange, bleu, jaune, vert). */
export type FinanceKpiPastelVariant = "orange" | "blue" | "yellow" | "green";

/** Alias historiques — mappés vers les pastels ci-dessus. */
export type FinanceKpiVariant =
  | FinanceKpiPastelVariant
  | "dark"
  | "income"
  | "expense"
  | "margin";

/** Chaque variante prend un des tons harmonisés des tuiles chiffre clé (`kpiTones`). */
const TONE: Record<FinanceKpiPastelVariant, KpiTone> = {
  orange: "teal",
  blue: "sky",
  yellow: "gold",
  green: "green"
};

function resolvePastelVariant(variant: FinanceKpiVariant): FinanceKpiPastelVariant {
  switch (variant) {
    case "dark":
      return "orange";
    case "income":
      return "blue";
    case "expense":
      return "yellow";
    case "margin":
      return "green";
    default:
      return variant;
  }
}

const CARD_MIN_HEIGHT = 156;
const DELTA_SLOT_HEIGHT = 18;
const SPARK_SLOT_HEIGHT = 48;

function valueFontSize(value: string): number {
  const len = value.trim().length;
  if (len > 16) return 13;
  if (len > 12) return 15;
  return 17;
}

type Props = {
  title: string;
  value: string;
  deltaText?: string | null;
  sparklineValues?: number[];
  /** @deprecated Le mini-graphe prend le ton de la variante ; gardé pour les appels existants. */
  sparklineColor?: string;
  variant: FinanceKpiVariant;
};

export function FinanceKpiCard({
  title,
  value,
  deltaText,
  sparklineValues,
  variant
}: Props) {
  const tone = kpiTones[TONE[resolvePastelVariant(variant)]];
  const sparkH = 44;
  const lineCol = tone.mark;
  const showSpark = Boolean(sparklineValues && sparklineValues.length > 1);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: tone.surface, borderColor: tone.border, minHeight: CARD_MIN_HEIGHT }
      ]}
    >
      <Text
        style={styles.title}
        numberOfLines={2}
        ellipsizeMode="tail"
      >
        {title}
      </Text>
      <View style={styles.valueWrap}>
        <Text
          style={[
            styles.value,
            {
              color: tone.value,
              fontSize: valueFontSize(value)
            }
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.55}
          ellipsizeMode="tail"
        >
          {value}
        </Text>
      </View>
      <View style={styles.deltaSlot}>
        {deltaText ? (
          <Text
            style={styles.delta}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {deltaText}
          </Text>
        ) : null}
      </View>
      <View style={styles.sparkSlot}>
        {showSpark ? (
          <SmartChart
            compact
            height={sparkH}
            lines={[
              {
                key: "spark",
                label: "",
                color: lineCol,
                data: sparklineValues!.map((v, i) => ({
                  month: String(i),
                  value: v
                }))
              }
            ]}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    alignSelf: "stretch",
    minWidth: 0,
    maxWidth: "100%",
    width: "100%",
    flexShrink: 0,
    overflow: "hidden",
    borderRadius: mobileRadius.lg,
    padding: mobileSpacing.md,
    borderWidth: 1
  },
  title: {
    ...typography.label,
    color: semantic.textMuted,
    flexShrink: 1
  },
  valueWrap: {
    width: "100%",
    minWidth: 0,
    flexShrink: 1,
    marginTop: mobileSpacing.sm
  },
  value: {
    fontWeight: "700",
    letterSpacing: -0.3,
    flexShrink: 1
  },
  deltaSlot: {
    minHeight: DELTA_SLOT_HEIGHT,
    marginTop: mobileSpacing.xs,
    justifyContent: "center"
  },
  delta: {
    ...typography.caption,
    color: semantic.textMuted
  },
  sparkSlot: {
    minHeight: SPARK_SLOT_HEIGHT,
    marginTop: mobileSpacing.sm,
    justifyContent: "flex-end",
    alignItems: "flex-start",
    width: "100%",
    overflow: "hidden"
  }
});
