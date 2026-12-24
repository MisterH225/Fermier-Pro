import { Badge } from "../kit";

type Props = {
  label: string;
  backgroundColor: string;
  color: string;
};

/** @deprecated Utiliser `Badge` de `components/kit` avec un `tone`. */
export function StatusBadge({ label, backgroundColor, color }: Props) {
  return <Badge label={label} backgroundColor={backgroundColor} color={color} />;
}
