import type { ReactNode } from "react";
import { Card as KitCard } from "../kit";

type CardProps = {
  children: ReactNode;
  onPress?: () => void;
  padded?: boolean;
};

/** @deprecated Utiliser `Card` de `components/kit`. */
export function Card({ children, onPress, padded = true }: CardProps) {
  return (
    <KitCard padding={padded ? "lg" : "none"} onPress={onPress}>
      {children}
    </KitCard>
  );
}
