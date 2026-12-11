import { Ionicons } from "@expo/vector-icons";
import type { CheptelPenRowDto, PenCategoryKey, PenUsageTag } from "../../../lib/api";
import { semantic } from "../../../theme/tokens";

type IonIcon = keyof typeof Ionicons.glyphMap;

/** Clé visuelle affichée (5 phases + états spéciaux). */
export type PenVisualKey =
  | "maternity"
  | "starter"
  | "growth"
  | "fattening"
  | "boar"
  | "quarantine"
  | "mixed"
  | "empty";

export type PenVisual = {
  key: PenVisualKey;
  bg: string;
  border: string;
  accent: string;
  iconBg: string;
  icon: IonIcon;
};

/** Poids moyen (kg) au-delà duquel une loge démarrage passe visuellement en croissance. */
const GROWTH_WEIGHT_KG = 25;
/** Âge moyen (sem.) au-delà duquel une loge démarrage passe visuellement en croissance. */
const GROWTH_AGE_WEEKS = 10;

const PEN_VISUALS: Record<PenVisualKey, PenVisual> = {
  maternity: {
    key: "maternity",
    bg: semantic.dataviz.pink.soft,
    border: semantic.dataviz.pink.muted,
    accent: semantic.dataviz.pink.solid,
    iconBg: semantic.dataviz.pink.soft,
    icon: "heart-outline"
  },
  starter: {
    key: "starter",
    bg: semantic.status.info.subtle,
    border: semantic.dataviz.blue.muted,
    accent: semantic.dataviz.blue.solid,
    iconBg: semantic.dataviz.blue.soft,
    icon: "egg-outline"
  },
  growth: {
    key: "growth",
    bg: semantic.dataviz.violet.soft,
    border: semantic.dataviz.violet.muted,
    accent: semantic.dataviz.violet.solid,
    iconBg: semantic.dataviz.violet.soft,
    icon: "trending-up-outline"
  },
  fattening: {
    key: "fattening",
    bg: semantic.status.success.subtle,
    border: semantic.dataviz.green.muted,
    accent: semantic.dataviz.green.solid,
    iconBg: semantic.dataviz.green.soft,
    icon: "nutrition-outline"
  },
  boar: {
    key: "boar",
    bg: semantic.status.warning.subtle,
    border: semantic.dataviz.orange.muted,
    accent: semantic.dataviz.orange.solid,
    iconBg: semantic.dataviz.orange.soft,
    icon: "male-outline"
  },
  quarantine: {
    key: "quarantine",
    bg: semantic.status.danger.subtle,
    border: semantic.dataviz.red.muted,
    accent: semantic.dataviz.red.solid,
    iconBg: semantic.dataviz.red.soft,
    icon: "shield-outline"
  },
  mixed: {
    key: "mixed",
    bg: semantic.status.warning.subtle,
    border: semantic.dataviz.yellow.muted,
    accent: semantic.status.warning.vivid,
    iconBg: semantic.dataviz.yellow.soft,
    icon: "grid-outline"
  },
  empty: {
    key: "empty",
    bg: semantic.surfaceMuted,
    border: semantic.border,
    accent: semantic.dataviz.slate.solid,
    iconBg: semantic.dataviz.slate.soft,
    icon: "cube-outline"
  }
};

export function resolvePenUsageTag(
  pen: Pick<CheptelPenRowDto, "usageTag" | "category" | "batchTypeTag">
): PenUsageTag {
  if (pen.usageTag && pen.usageTag !== "mixed") {
    return pen.usageTag;
  }
  if (pen.batchTypeTag === "fattening") {
    return "fattening";
  }
  if (pen.batchTypeTag === "sous_mere") {
    return "nursing";
  }
  if (pen.batchTypeTag === "starter") {
    return "starter";
  }
  return (
    pen.usageTag ??
    (pen.category === "maternity"
      ? "sows"
      : pen.category === "starter" ||
          pen.category === "fattening" ||
          pen.category === "empty"
        ? pen.category
        : "mixed")
  );
}

function isGrowthPhase(pen: Pick<CheptelPenRowDto, "averageWeightKg" | "ageData">): boolean {
  const kg = pen.averageWeightKg;
  if (kg != null && kg >= GROWTH_WEIGHT_KG) {
    return true;
  }
  const weeks = pen.ageData?.displayAgeWeeks;
  return weeks != null && weeks >= GROWTH_AGE_WEEKS;
}

export function resolvePenVisualKey(
  pen: Pick<
    CheptelPenRowDto,
    | "usageTag"
    | "category"
    | "occupancy"
    | "averageWeightKg"
    | "ageData"
    | "categoryForced"
    | "batchTypeTag"
  >
): PenVisualKey {
  if (pen.occupancy === 0 || pen.category === "empty") {
    if (pen.category && pen.category !== "empty") {
      return categoryToVisualKey(pen.category);
    }
    return "empty";
  }

  if (pen.category === "quarantine") {
    return "quarantine";
  }

  const usage = resolvePenUsageTag(pen);

  if (usage === "sows" || usage === "nursing" || pen.category === "maternity") {
    return "maternity";
  }
  if (usage === "boar" || usage === "boars") {
    return "boar";
  }
  if (usage === "fattening" || pen.category === "fattening") {
    return "fattening";
  }
  if (usage === "starter" || pen.category === "starter") {
    return isGrowthPhase(pen) ? "growth" : "starter";
  }
  if (usage === "mixed" || pen.category === "mixed") {
    return "mixed";
  }
  return "mixed";
}

function categoryToVisualKey(category: PenCategoryKey): PenVisualKey {
  switch (category) {
    case "maternity":
      return "maternity";
    case "starter":
      return "starter";
    case "fattening":
      return "fattening";
    case "quarantine":
      return "quarantine";
    case "mixed":
      return "mixed";
    default:
      return "empty";
  }
}

export function getPenVisualForCategory(category: PenCategoryKey): PenVisual {
  return getPenVisual(categoryToVisualKey(category));
}

export function getPenVisual(key: PenVisualKey): PenVisual {
  return PEN_VISUALS[key];
}

export function getPenVisualForPen(
  pen: Pick<
    CheptelPenRowDto,
    | "usageTag"
    | "category"
    | "occupancy"
    | "averageWeightKg"
    | "ageData"
    | "categoryForced"
    | "batchTypeTag"
  >
): PenVisual {
  return getPenVisual(resolvePenVisualKey(pen));
}

/** Clé i18n `cheptel.pens.visual.*` */
export function penVisualI18nKey(key: PenVisualKey): string {
  return key === "boar" ? "boar" : key;
}
