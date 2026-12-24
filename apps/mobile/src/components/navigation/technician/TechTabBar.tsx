import { useTranslation } from "react-i18next";
import { RoleTabBar, type RoleTabItem } from "../RoleTabBar";
import { TECH_NAV_BAR_HEIGHT } from "./techNavMetrics";
import type { TechMainTab } from "./types";

type Props = {
  activeTab: TechMainTab | null;
  onTabPress: (tab: TechMainTab) => void;
  onOpenExtended: () => void;
};

const TABS: Omit<RoleTabItem<TechMainTab>, "label">[] = [
  { key: "home", icon: "home", iconOutline: "home-outline" },
  { key: "tasks", icon: "checkbox", iconOutline: "checkbox-outline" },
  { key: "vaccinations", icon: "medkit", iconOutline: "medkit-outline" },
  { key: "weighings", icon: "scale", iconOutline: "scale-outline" },
  { key: "feedStock", icon: "nutrition", iconOutline: "nutrition-outline" }
];

/** Barre d'onglets technicien : la barre commune avec l'accent orange. */
export function TechTabBar({ activeTab, onTabPress, onOpenExtended }: Props) {
  const { t } = useTranslation();
  return (
    <RoleTabBar
      role="technician"
      height={TECH_NAV_BAR_HEIGHT}
      items={TABS.map((tab) => ({ ...tab, label: t(`tech.nav.${tab.key}`) }))}
      activeKey={activeTab}
      onPress={onTabPress}
      onOpenExtended={onOpenExtended}
    />
  );
}
