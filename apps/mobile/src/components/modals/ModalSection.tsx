import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { mobileColors, mobileRadius, mobileShadows, mobileSpacing, mobileTypography, mobileFontSize } from "../../theme/mobileTheme";
import { semantic, typography } from "../../theme/tokens";

type Props = {
  /** Titre de section (17, gras, comme ScreenSection). */
  title?: string;
  /** Contenu sans carte (ex. grille de boutons déjà stylés). */
  plain?: boolean;
  /** Carte sans padding interne. */
  flush?: boolean;
  headerRight?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  cardStyle?: StyleProp<ViewStyle>;
};

/**
 * Section pour BaseModal : même logique visuelle que ScreenSection
 * (titre hors carte, contenu dans une carte blanche sur fond canvas).
 */
export function ModalSection({
  title,
  plain = false,
  flush = false,
  headerRight,
  children,
  style,
  cardStyle
}: Props) {
  return (
    <View style={[styles.wrap, style]}>
      {title ? (
        <View style={styles.titleRow}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {headerRight}
        </View>
      ) : null}
      {plain ? (
        <View style={cardStyle}>{children}</View>
      ) : (
        <View style={[styles.card, flush && styles.cardFlush, cardStyle]}>
          {children}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: mobileSpacing.sm
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: mobileSpacing.sm
  },
  title: {
    ...typography.section,
    color: semantic.text,
    flex: 1
  },
  card: {
    backgroundColor: mobileColors.background,
    borderRadius: mobileRadius.lg,
    padding: mobileSpacing.md,
    borderWidth: 1,
    borderColor: semantic.border,
    gap: mobileSpacing.sm
  },
  cardFlush: {
    padding: 0,
    overflow: "hidden",
    gap: 0
  }
});
