import { useTranslation } from "react-i18next";
import { RoleTabBar, type RoleTabItem } from "../RoleTabBar";
import { VET_NAV_BAR_HEIGHT } from "./vetNavMetrics";
import type { VetMainTab } from "./types";

type VetTabBarProps = {
  activeTab: VetMainTab | null;
  onTabPress: (tab: VetMainTab) => void;
  onOpenExtended: () => void;
};

const TABS: Omit<RoleTabItem<VetMainTab>, "label">[] = [
  { key: "home", icon: "home", iconOutline: "home-outline" },
  { key: "agenda", icon: "calendar", iconOutline: "calendar-outline" },
  { key: "farms", icon: "business", iconOutline: "business-outline" },
  { key: "messages", icon: "chatbubbles", iconOutline: "chatbubbles-outline" }
];

/** Barre d'onglets vétérinaire : la barre commune avec l'accent bleu. */
export function VetTabBar({ activeTab, onTabPress, onOpenExtended }: VetTabBarProps) {
  const { t } = useTranslation();
  return (
    <RoleTabBar
      role="veterinarian"
      height={VET_NAV_BAR_HEIGHT}
      items={TABS.map((tab) => ({ ...tab, label: t(`vet.nav.${tab.key}`) }))}
      activeKey={activeTab}
      onPress={onTabPress}
      onOpenExtended={onOpenExtended}
    />
  );
}
