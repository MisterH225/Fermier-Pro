import { Button } from "../kit";

type PrimaryButtonProps = {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
};

/** @deprecated Utiliser `Button` de `components/kit` (variante `primary`). */
export function PrimaryButton({ label, onPress, loading = false, disabled = false }: PrimaryButtonProps) {
  return <Button label={label} onPress={onPress} loading={loading} disabled={disabled} />;
}
