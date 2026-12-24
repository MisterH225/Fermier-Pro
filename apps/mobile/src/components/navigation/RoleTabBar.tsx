import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  controlHeight,
  elevation,
  iconSize,
  radius,
  roleAccents,
  semantic,
  spacing,
  typography,
  type RoleKey
} from "../../theme/tokens";

type IconName = keyof typeof Ionicons.glyphMap;

export type RoleTabItem<K extends string> = {
  key: K;
  /** Icône pleine (onglet actif). */
  icon: IconName;
  /** Icône contour (onglet inactif). */
  iconOutline: IconName;
  label: string;
  testID?: string;
  badgeCount?: number;
};

type RoleTabBarProps<K extends string> = {
  /** Profil dont l'accent colore l'onglet actif et le bouton « Menu ». */
  role: RoleKey;
  items: RoleTabItem<K>[];
  activeKey: K | null;
  onPress: (key: K) => void;
  /** Bouton rond « Menu » à droite ; absent si non fourni. */
  onOpenExtended?: () => void;
  /** Hauteur de la barre (64 par défaut, identique pour tous les profils). */
  height?: number;
};

/**
 * Barre d'onglets unique, partagée par les 5 profils.
 * Même forme partout : pilule blanche, icône au-dessus du libellé,
 * onglet actif dans l'accent du profil. Seul l'accent change.
 */
export function RoleTabBar<K extends string>({
  role,
  items,
  activeKey,
  onPress,
  onOpenExtended,
  height = controlHeight.row
}: RoleTabBarProps<K>) {
  const { t } = useTranslation();
  const accent = roleAccents[role];

  return (
    <View style={styles.row} pointerEvents="box-none">
      <View accessibilityRole="tablist" style={[styles.pill, { height }]}>
        {items.map((item) => {
          const active = activeKey === item.key;
          const color = active ? accent.accent : semantic.textMuted;
          return (
            <Pressable
              key={item.key}
              testID={item.testID}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
              onPress={() => onPress(item.key)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              <View>
                <Ionicons
                  name={active ? item.icon : item.iconOutline}
                  size={iconSize.lg}
                  color={color}
                />
                {item.badgeCount && item.badgeCount > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {item.badgeCount > 99 ? "99+" : String(item.badgeCount)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[styles.label, { color }, active && styles.labelActive]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {onOpenExtended ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("navigation.extended.openA11y")}
          onPress={onOpenExtended}
          style={({ pressed }) => [
            styles.menu,
            {
              width: height,
              height,
              backgroundColor: accent.accent
            },
            pressed && styles.pressed
          ]}
        >
          <Ionicons name="add" size={iconSize.lg} color={accent.onAccent} />
          <Text style={[styles.label, { color: accent.onAccent }]} numberOfLines={1}>
            {t("navigation.extended.menuShort")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  pill: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: semantic.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: semantic.border,
    ...elevation.lg
  },
  item: {
    flex: 1,
    minWidth: 0,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs
  },
  pressed: {
    opacity: 0.85
  },
  label: {
    ...typography.caption,
    textAlign: "center"
  },
  labelActive: {
    fontWeight: "700"
  },
  menu: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radius.pill,
    ...elevation.lg
  },
  badge: {
    position: "absolute",
    top: -spacing.xs,
    right: -spacing.sm,
    minWidth: iconSize.sm,
    height: iconSize.sm,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xs,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: semantic.status.danger.solid
  },
  badgeText: {
    ...typography.caption,
    color: semantic.surface
  }
});
