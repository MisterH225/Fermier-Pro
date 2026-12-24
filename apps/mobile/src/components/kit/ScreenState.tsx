import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { spacing } from "../../theme/tokens";
import { Note } from "./Note";
import { SkeletonList } from "./Skeleton";

export type ScreenLoadingProps = {
  /** Nombre de lignes du squelette (4 par défaut). */
  rows?: number;
  testID?: string;
};

/**
 * Chargement d'un écran ou d'un onglet entier : squelette de liste à la
 * place de la roue centrée. La roue reste réservée aux boutons.
 */
export function ScreenLoading({ rows = 4, testID }: ScreenLoadingProps) {
  const { t } = useTranslation();
  return (
    <View
      style={styles.loading}
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.loading")}
    >
      <SkeletonList rows={rows} />
    </View>
  );
}

export type ScreenErrorProps = {
  /** Message lisible (déjà traduit). */
  message: string;
  title?: string;
  /** Affiche « Réessayer » dans le message. */
  onRetry?: () => void;
  testID?: string;
};

/**
 * Erreur de chargement d'un écran entier : message d'erreur du kit,
 * avec « Réessayer » quand la donnée peut être rechargée.
 */
export function ScreenError({ message, title, onRetry, testID }: ScreenErrorProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.error} testID={testID}>
      <Note
        tone="danger"
        title={title}
        actionLabel={onRetry ? t("common.retry") : undefined}
        onAction={onRetry}
      >
        {message}
      </Note>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    padding: spacing.lg
  },
  error: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.lg
  }
});
