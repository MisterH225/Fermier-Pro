import { Ionicons } from "@expo/vector-icons";
import { semantic } from "../../theme/tokens";

type IonIcon = keyof typeof Ionicons.glyphMap;

export type CategoryVisual = {
  bg: string;
  accent: string;
  icon: IonIcon;
  useEmoji?: boolean;
};

const PASTEL_CYCLE: Omit<CategoryVisual, "icon">[] = [
  { bg: semantic.dataviz.red.soft, accent: semantic.status.danger.vivid },
  { bg: semantic.dataviz.blue.soft, accent: semantic.status.info.vivid },
  { bg: semantic.dataviz.green.soft, accent: semantic.dataviz.green.solid },
  { bg: semantic.dataviz.violet.soft, accent: semantic.dataviz.violet.solid },
  { bg: semantic.dataviz.yellow.soft, accent: semantic.status.warning.vivid },
  { bg: semantic.dataviz.orange.soft, accent: semantic.dataviz.orange.solid },
  { bg: semantic.dataviz.blue.soft, accent: semantic.dataviz.cyan.solid },
  { bg: semantic.dataviz.pink.soft, accent: semantic.dataviz.pink.solid }
];

const KEY_VISUALS: Record<string, CategoryVisual> = {
  feed: { bg: semantic.dataviz.green.soft, accent: semantic.dataviz.green.solid, icon: "leaf-outline" },
  health: { bg: semantic.dataviz.red.soft, accent: semantic.dataviz.red.solid, icon: "medical-outline" },
  equipment: { bg: semantic.dataviz.blue.soft, accent: semantic.dataviz.blue.solid, icon: "construct-outline" },
  labor: { bg: semantic.dataviz.violet.soft, accent: semantic.dataviz.violet.solid, icon: "people-outline" },
  infrastructure: { bg: semantic.dataviz.indigo.soft, accent: semantic.dataviz.indigo.solid, icon: "business-outline" },
  transport: { bg: semantic.dataviz.yellow.soft, accent: semantic.dataviz.yellow.solid, icon: "car-outline" },
  other_purchases: { bg: semantic.dataviz.orange.soft, accent: semantic.dataviz.orange.solid, icon: "cube-outline" },
  animal_sales: { bg: semantic.dataviz.pink.soft, accent: semantic.dataviz.pink.solid, icon: "paw-outline" },
  product_sales: { bg: semantic.dataviz.red.soft, accent: semantic.status.danger.text, icon: "restaurant-outline" },
  subsidies: { bg: semantic.dataviz.blue.soft, accent: semantic.status.info.text, icon: "hand-left-outline" },
  other_income: { bg: semantic.dataviz.green.soft, accent: semantic.status.success.solid, icon: "wallet-outline" },
  uncategorized: { bg: semantic.dataviz.slate.soft, accent: semantic.dataviz.slate.solid, icon: "document-text-outline" }
};

const EMOJI_RE =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function isEmojiIcon(icon: string | null | undefined): boolean {
  if (!icon?.trim()) {
    return false;
  }
  return EMOJI_RE.test(icon.trim());
}

export function getFinanceCategoryVisual(
  key: string,
  index: number,
  iconField?: string | null
): CategoryVisual {
  const mapped = KEY_VISUALS[key];
  if (mapped) {
    if (iconField && isEmojiIcon(iconField)) {
      return { ...mapped, useEmoji: true };
    }
    return mapped;
  }
  const cycle = PASTEL_CYCLE[index % PASTEL_CYCLE.length];
  if (iconField && isEmojiIcon(iconField)) {
    return {
      ...cycle,
      icon: "ellipse-outline",
      useEmoji: true
    };
  }
  return {
    ...cycle,
    icon: "pricetag-outline"
  };
}
