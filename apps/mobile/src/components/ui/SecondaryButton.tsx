import type { StyleProp, ViewStyle } from "react-native";
import { Button } from "../kit";

type Props = {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** @deprecated Utiliser `Button` de `components/kit` (variante `secondary`). */
export function SecondaryButton({ label, onPress, loading = false, disabled = false, style }: Props) {
  return (
    <Button
      variant="secondary"
      label={label}
      onPress={onPress}
      loading={loading}
      disabled={disabled}
      style={style}
    />
  );
}
