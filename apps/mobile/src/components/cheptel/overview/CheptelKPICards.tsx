import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import type { CheptelOverviewDto } from "../../../lib/api";
import { mobileColors, mobileSpacing, mobileTypography, mobileStatusSurfaces, mobileKpiPalette, mobileRadius, mobileFontSize } from "../../../theme/mobileTheme";
import { merchantColors } from "../../../theme/merchantTheme";
import { semantic } from "../../../theme/tokens";

type Props = {
  overview: CheptelOverviewDto | undefined;
};

type CardDef = {
  key: string;
  icon: string;
  bg: string;
  accent: string;
  labelKey: string;
  unitKey?: string;
  fullWidth?: boolean;
  value: (o: CheptelOverviewDto) => string;
  widget?: (o: CheptelOverviewDto) => React.ReactNode;
};

function miniDonut(
  slices: Array<{ value: number; color: string }>,
  accent: string
) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total <= 0) {
    return null;
  }
  const size = 60;
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = 26;
  const rInner = 20;
  let angle = 0;
  const paths = slices.map((slice, i) => {
    const sweep = (slice.value / total) * 360;
    const start = angle;
    const end = angle + sweep;
    angle = end;
    const sRad = ((start - 90) * Math.PI) / 180;
    const eRad = ((end - 90) * Math.PI) / 180;
    const xOs = cx + rOuter * Math.cos(sRad);
    const yOs = cy + rOuter * Math.sin(sRad);
    const xOe = cx + rOuter * Math.cos(eRad);
    const yOe = cy + rOuter * Math.sin(eRad);
    const xIe = cx + rInner * Math.cos(eRad);
    const yIe = cy + rInner * Math.sin(eRad);
    const xIs = cx + rInner * Math.cos(sRad);
    const yIs = cy + rInner * Math.sin(sRad);
    const large = sweep > 180 ? 1 : 0;
    const d = [
      `M ${xOs} ${yOs}`,
      `A ${rOuter} ${rOuter} 0 ${large} 1 ${xOe} ${yOe}`,
      `L ${xIe} ${yIe}`,
      `A ${rInner} ${rInner} 0 ${large} 0 ${xIs} ${yIs}`,
      "Z"
    ].join(" ");
    return <Path key={i} d={d} fill={slice.color || accent} />;
  });
  return (
    <Svg width={size} height={size}>
      {paths}
    </Svg>
  );
}

function miniBars(values: number[], color: string) {
  const max = Math.max(1, ...values);
  const h = 40;
  const w = 8;
  const gap = 4;
  return (
    <Svg width={values.length * (w + gap)} height={h}>
      {values.map((v, i) => {
        const barH = Math.max(4, (v / max) * h);
        return (
          <Rect
            key={i}
            x={i * (w + gap)}
            y={h - barH}
            width={w}
            height={barH}
            rx={2}
            fill={color}
          />
        );
      })}
    </Svg>
  );
}

export function CheptelKPICards({ overview }: Props) {
  const { t } = useTranslation();
  if (!overview?.kpis) {
    return null;
  }

  const cards: CardDef[] = [
    {
      key: "nursing",
      icon: "🍼",
      bg: merchantColors.roseSoftBg,
      accent: semantic.dataviz.pink.solid,
      labelKey: "cheptel.kpiNursing",
      unitKey: "health.diseases.unitSubjects",
      fullWidth: true,
      value: (o) => String(o.kpis.nursingCount ?? 0),
      widget: (o) =>
        miniDonut(
          [{ value: o.kpis.nursingCount ?? 0, color: semantic.dataviz.pink.solid }],
          semantic.dataviz.pink.solid
        )
    },
    {
      key: "total",
      icon: "🐷",
      bg: mobileStatusSurfaces.warningBg,
      accent: mobileKpiPalette.gestation.accent,
      labelKey: "cheptel.totalHeadcount",
      unitKey: "health.diseases.unitSubjects",
      value: (o) => String(o.kpis.totalHeadcount ?? "—"),
      widget: (o) =>
        miniDonut(
          (o.miniWidgets?.categoryDonut ?? []).map((s, i) => ({
            value: s.count,
            color: [mobileKpiPalette.gestation.accent, semantic.dataviz.teal.muted, semantic.dataviz.cyan.solid, semantic.dataviz.green.muted][i % 4]!
          })),
          mobileKpiPalette.gestation.accent
        )
    },
    {
      key: "breeding",
      icon: "🐽",
      bg: merchantColors.roseSoftBg,
      accent: semantic.dataviz.pink.solid,
      labelKey: "cheptel.kpiBreedingFemales",
      unitKey: "cheptel.kpiUnitSows",
      value: (o) => String(o.kpis.breedingFemalesCount ?? "—"),
      widget: (o) =>
        miniDonut(
          (o.miniWidgets?.breedingDonut ?? []).map((s) => ({
            value: s.count,
            color: s.label === "gestating" ? semantic.dataviz.pink.solid : semantic.dataviz.pink.muted
          })),
          semantic.dataviz.pink.solid
        )
    },
    {
      key: "fattening",
      icon: "📈",
      bg: mobileStatusSurfaces.positiveBg,
      accent: mobileStatusSurfaces.positiveText,
      labelKey: "cheptel.kpiFattening",
      unitKey: "health.diseases.unitSubjects",
      value: (o) => String(o.kpis.fatteningCount ?? "—"),
      widget: (o) => miniBars(o.miniWidgets?.fatteningTrend ?? [], mobileStatusSurfaces.positiveText)
    },
    {
      key: "starter",
      icon: "🐣",
      bg: mobileStatusSurfaces.infoBg,
      accent: mobileStatusSurfaces.infoText,
      labelKey: "cheptel.kpiStarter",
      unitKey: "health.diseases.unitSubjects",
      value: (o) => String(o.kpis.starterCount ?? "—"),
      widget: (o) => miniBars(o.miniWidgets?.starterTrend ?? [], mobileStatusSurfaces.infoText)
    },
    {
      key: "occupancy",
      icon: "🏠",
      bg: semantic.dataviz.violet.soft,
      accent: semantic.dataviz.violet.solid,
      labelKey: "cheptel.occupancy",
      value: (o) =>
        o.kpis.occupancyRate != null ? `${o.kpis.occupancyRate}%` : "—",
      widget: (o) =>
        miniDonut(
          (o.miniWidgets?.occupancyDonut ?? []).map((s) => ({
            value: s.count,
            color: s.label === "occupied" ? semantic.dataviz.violet.solid : semantic.dataviz.violet.muted
          })),
          semantic.dataviz.violet.solid
        )
    },
    {
      key: "sick",
      icon: "🤒",
      bg: mobileKpiPalette.dueMonth.bg,
      accent: mobileStatusSurfaces.warningText,
      labelKey: "cheptel.kpiSick",
      unitKey: "health.diseases.unitSubjects",
      value: (o) => String(o.kpis.sickAnimalsCount ?? 0),
      widget: (o) => {
        const n = o.kpis.sickAnimalsCount ?? 0;
        if (n <= 0) {
          return null;
        }
        return (
          <View style={[styles.alertBadge, { borderColor: mobileStatusSurfaces.warningText }]}>
            <Text style={[styles.alertText, { color: mobileStatusSurfaces.warningText }]}>!</Text>
          </View>
        );
      }
    }
  ];

  return (
    <View style={styles.grid}>
      {cards.map((card) => (
        <View
          key={card.key}
          style={[
            styles.card,
            card.fullWidth && styles.cardFullWidth,
            { backgroundColor: card.bg }
          ]}
        >
          <View style={styles.topRow}>
            <Text style={styles.icon}>{card.icon}</Text>
            <Text style={styles.label}>{t(card.labelKey)}</Text>
          </View>
          <View style={styles.bottomRow}>
            <View style={styles.valueCol}>
              <Text style={[styles.value, { color: card.accent }]}>
                {card.value(overview)}
              </Text>
              {card.unitKey ? (
                <Text style={styles.unit}>{t(card.unitKey)}</Text>
              ) : null}
            </View>
            <View style={styles.widgetCol}>{card.widget?.(overview)}</View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: mobileSpacing.sm
  },
  card: {
    width: "47%",
    flexGrow: 1,
    minWidth: "46%",
    borderRadius: mobileRadius.xl,
    padding: mobileSpacing.md,
    minHeight: 120,
    shadowColor: mobileColors.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2
  },
  cardFullWidth: {
    width: "100%",
    minWidth: "100%",
    flexGrow: 0
  },
  topRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  icon: { fontSize: mobileFontSize.lg },
  label: {
    ...mobileTypography.meta,
    fontWeight: "600",
    color: mobileColors.textSecondary,
    flex: 1
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: mobileSpacing.sm
  },
  valueCol: { flex: 1 },
  value: { fontSize: mobileFontSize.xl, fontWeight: "800" },
  unit: { ...mobileTypography.meta, color: mobileColors.textSecondary },
  widgetCol: { alignItems: "flex-end", justifyContent: "flex-end" },
  alertBadge: {
    width: 28,
    height: 28,
    borderRadius: mobileRadius.lg,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center"
  },
  alertText: { fontWeight: "800", fontSize: mobileFontSize.lg }
});
