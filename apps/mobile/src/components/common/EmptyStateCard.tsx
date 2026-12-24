import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Card, EmptyState } from "../kit";
import { producerPalette, type RolePalette } from "./rolePalette";

type IconName = ComponentProps<typeof Ionicons>["name"];

type Props = {
  onConfigure?: () => void;
  title?: string;
  subtitle?: string;
  icon?: IconName;
  palette?: RolePalette;
};

/** @deprecated Utiliser `EmptyState` de `components/kit` (dans une `Card` si besoin). */
export function EmptyStateCard({
  onConfigure,
  title,
  subtitle,
  icon = "folder-open-outline",
  palette = producerPalette
}: Props) {
  const { t } = useTranslation();
  const message =
    subtitle === undefined && !title ? t("onboarding.emptyState.subtitle") : subtitle || undefined;
  return (
    <Card padding="none">
      <EmptyState
        icon={icon}
        title={title ?? t("onboarding.emptyState.title")}
        message={message}
        actionLabel={onConfigure ? t("onboarding.emptyState.cta") : undefined}
        onAction={onConfigure}
        accent={{
          accent: palette.primary,
          accentSoft: palette.primaryLight,
          accentStrong: palette.primaryDark,
          onAccent: palette.onPrimary
        }}
      />
    </Card>
  );
}
