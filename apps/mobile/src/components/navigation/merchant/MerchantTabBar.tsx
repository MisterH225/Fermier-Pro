import { useTranslation } from "react-i18next";
import { RoleTabBar, type RoleTabItem } from "../RoleTabBar";
import { MERCHANT_NAV_BAR_HEIGHT } from "./merchantNavMetrics";
import type { MerchantMainTab } from "./types";

type Props = {
  activeTab: MerchantMainTab | null;
  onTabPress: (tab: MerchantMainTab) => void;
};

const TABS: Omit<RoleTabItem<MerchantMainTab>, "label" | "testID">[] = [
  { key: "home", icon: "home", iconOutline: "home-outline" },
  { key: "shops", icon: "business", iconOutline: "business-outline" },
  { key: "products", icon: "cube", iconOutline: "cube-outline" },
  { key: "marketplace", icon: "storefront", iconOutline: "storefront-outline" },
  { key: "orders", icon: "receipt", iconOutline: "receipt-outline" }
];

/** Barre d'onglets commerçant : la barre commune avec l'accent terracotta, sans bouton « Menu ». */
export function MerchantTabBar({ activeTab, onTabPress }: Props) {
  const { t } = useTranslation();
  return (
    <RoleTabBar
      role="merchant"
      height={MERCHANT_NAV_BAR_HEIGHT}
      items={TABS.map((tab) => ({
        ...tab,
        label: t(`merchant.nav.${tab.key}`),
        testID: `merchant-tab-${tab.key}`
      }))}
      activeKey={activeTab}
      onPress={onTabPress}
    />
  );
}
