import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import type { CheptelOverviewDto } from "../../../lib/api";
import { mobileStatusSurfaces, mobileKpiPalette } from "../../../theme/mobileTheme";
import { iconSize, semantic } from "../../../theme/tokens";
import { CheptelStyleKpiCard, cheptelKpiGridStyles } from "./CheptelStyleKpiCard";

type Props = {
  overview: CheptelOverviewDto | undefined;
};

type CardDef = {
  key: string;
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
      accent: mobileStatusSurfaces.positiveText,
      labelKey: "cheptel.kpiFattening",
      unitKey: "health.diseases.unitSubjects",
      value: (o) => String(o.kpis.fatteningCount ?? "—"),
      widget: (o) => miniBars(o.miniWidgets?.fatteningTrend ?? [], mobileStatusSurfaces.positiveText)
    },
    {
      key: "starter",
      accent: mobileStatusSurfaces.infoText,
      labelKey: "cheptel.kpiStarter",
      unitKey: "health.diseases.unitSubjects",
      value: (o) => String(o.kpis.starterCount ?? "—"),
      widget: (o) => miniBars(o.miniWidgets?.starterTrend ?? [], mobileStatusSurfaces.infoText)
    },
    {
      key: "occupancy",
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
          <Ionicons
            name="alert-circle"
            size={iconSize.lg}
            color={mobileStatusSurfaces.warningText}
            accessibilityLabel="!"
          />
        );
      }
    }
  ];

  return (
    <View style={cheptelKpiGridStyles.grid}>
      {cards.map((card) => (
        <View
          key={card.key}
          style={card.fullWidth ? styles.full : cheptelKpiGridStyles.half}
        >
          <CheptelStyleKpiCard
            accent={card.accent}
            label={t(card.labelKey)}
            value={card.value(overview)}
            unit={card.unitKey ? t(card.unitKey) : undefined}
            widget={card.widget?.(overview)}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  full: {
    width: "100%"
  }
});
