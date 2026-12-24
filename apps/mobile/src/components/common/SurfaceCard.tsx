import type { ReactNode } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { spacing } from "../../theme/tokens";
import { Card } from "../kit";
import type { RolePalette } from "./rolePalette";

type Props = {
  children: ReactNode;
  /** Conservé pour compatibilité : la carte est la même pour tous les profils. */
  palette: RolePalette;
  onPress?: () => void;
  /** Défaut true. */
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** @deprecated Utiliser `Card` de `components/kit` (garde ici sa marge basse historique). */
export function SurfaceCard({ children, onPress, padded = true, style, testID }: Props) {
  return (
    <Card
      testID={testID}
      onPress={onPress}
      padding={padded ? "lg" : "none"}
      style={[styles.spacing, style]}
    >
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  spacing: { marginBottom: spacing.md }
});
