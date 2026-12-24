import { useTranslation } from "react-i18next";
import { RoleTabBar, type RoleTabItem } from "../RoleTabBar";
import { BUYER_NAV_BAR_HEIGHT } from "./buyerNavMetrics";
import type { BuyerMainTab } from "./types";

type Props = {
  activeTab: BuyerMainTab | null;
  onTabPress: (tab: BuyerMainTab) => void;
  onOpenExtended: () => void;
  visibleTabs?: BuyerMainTab[];
};

/** Ordre Sprint 1 : Accueil · Marché · Commandes · Messages. */
const TAB_ORDER: BuyerMainTab[] = ["home", "market", "orders", "messages"];

const TAB_META: Record<BuyerMainTab, Omit<RoleTabItem<BuyerMainTab>, "label" | "key">> = {
  home: { icon: "home", iconOutline: "home-outline" },
  market: { icon: "cart", iconOutline: "cart-outline" },
  messages: { icon: "chatbubbles", iconOutline: "chatbubbles-outline" },
  orders: { icon: "receipt", iconOutline: "receipt-outline" }
};

/** Barre d'onglets acheteur : la barre commune avec l'accent violet. */
export function BuyerTabBar({
  activeTab,
  onTabPress,
  onOpenExtended,
  visibleTabs = TAB_ORDER
}: Props) {
  const { t } = useTranslation();
  return (
    <RoleTabBar
      role="buyer"
      height={BUYER_NAV_BAR_HEIGHT}
      items={visibleTabs.map((tab) => ({
        key: tab,
        ...TAB_META[tab],
        label: t(`buyer.nav.${tab}`)
      }))}
      activeKey={activeTab}
      onPress={onTabPress}
      onOpenExtended={onOpenExtended}
    />
  );
}
