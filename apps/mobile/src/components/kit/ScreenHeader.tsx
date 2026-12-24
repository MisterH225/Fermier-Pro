import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { semantic, spacing, typography } from "../../theme/tokens";
import { IconButton } from "./IconButton";

export type ScreenHeaderProps = {
  title: string;
  /**
   * `root` : écran d'onglet, titre 22 à gauche.
   * `detail` : écran ouvert depuis un autre, retour à gauche, titre 17 centré.
   */
  variant?: "root" | "detail";
  onBack?: () => void;
  /** Un ou deux `IconButton` à droite. */
  actions?: ReactNode;
  /** Contenu sous le titre (sélecteur de ferme, recherche). */
  children?: ReactNode;
  /** Ajoute la marge de l'encoche (si l'écran n'a pas d'en-tête de navigation). */
  safeTop?: boolean;
};

/** En-tête d'écran unique : blanc, filet en bas, boutons icône 44. */
export function ScreenHeader({
  title,
  variant = "root",
  onBack,
  actions,
  children,
  safeTop = false
}: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const detail = variant === "detail";
  return (
    <View style={[styles.wrap, safeTop && { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.row}>
        {detail ? (
          onBack ? (
            <IconButton icon="chevron-back" label="Retour" onPress={onBack} />
          ) : (
            <View style={styles.side} />
          )
        ) : null}
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[detail ? styles.titleDetail : styles.titleRoot]}
        >
          {title}
        </Text>
        <View style={[styles.actions, detail && styles.side]}>{actions}</View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: semantic.surface,
    borderBottomWidth: 1,
    borderBottomColor: semantic.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.md
  },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 },
  side: { minWidth: 44 },
  titleRoot: { flex: 1, ...typography.screenTitle, color: semantic.text },
  titleDetail: { flex: 1, ...typography.section, color: semantic.text, textAlign: "center" },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: spacing.sm }
});
