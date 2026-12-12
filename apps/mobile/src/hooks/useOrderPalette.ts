/**
 * @deprecated Adaptateur — utiliser `useRolePalette` (palette de rôle unique).
 */
import type { OrderPalette } from "../components/orders/orderTheme";
import { useRolePalette } from "./useRolePalette";

/** @deprecated Utiliser `useRolePalette()`. */
export function useOrderPalette(): OrderPalette {
  return useRolePalette();
}
