import { useTranslation } from "react-i18next";
import { RoleTabBar, type RoleTabItem } from "./RoleTabBar";
import { PRODUCER_NAV_BAR_HEIGHT } from "./producerNavMetrics";
import type { ProducerMainTab } from "./types";

type MainTabBarProps = {
  tabs: ProducerMainTab[];
  activeTab: ProducerMainTab | null;
  onTabPress: (tab: ProducerMainTab) => void;
  onOpenExtended: () => void;
  financeEnabled: boolean;
};

const TAB_ORDER: ProducerMainTab[] = ["home", "cheptel", "health", "marketplace", "finance"];

const TAB_META: Record<
  ProducerMainTab,
  Omit<RoleTabItem<ProducerMainTab>, "key" | "label" | "testID"> & { labelKey: string }
> = {
  home: { icon: "home", iconOutline: "home-outline", labelKey: "navigation.main.home" },
  cheptel: { icon: "paw", iconOutline: "paw-outline", labelKey: "navigation.main.cheptel" },
  health: { icon: "medkit", iconOutline: "medkit-outline", labelKey: "navigation.main.health" },
  marketplace: {
    icon: "storefront",
    iconOutline: "storefront-outline",
    labelKey: "navigation.main.marketplace"
  },
  finance: { icon: "wallet", iconOutline: "wallet-outline", labelKey: "navigation.main.finance" }
};

/** Barre d'onglets producteur : la barre commune avec l'accent vert. */
export function MainTabBar({
  tabs,
  activeTab,
  onTabPress,
  onOpenExtended,
  financeEnabled
}: MainTabBarProps) {
  const { t } = useTranslation();
  const items = TAB_ORDER.filter(
    (tab) => tabs.includes(tab) && !(tab === "finance" && !financeEnabled)
  ).map((tab) => {
    const { labelKey, ...icons } = TAB_META[tab];
    return { key: tab, ...icons, label: t(labelKey), testID: `main-tab-${tab}` };
  });
  return (
    <RoleTabBar
      role="producer"
      height={PRODUCER_NAV_BAR_HEIGHT}
      items={items}
      activeKey={activeTab}
      onPress={onTabPress}
      onOpenExtended={onOpenExtended}
    />
  );
}
