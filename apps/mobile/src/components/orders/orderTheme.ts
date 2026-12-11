/**
 * @deprecated Adaptateur — la palette commande est fusionnée dans la palette
 * de rôle unique (`components/common/rolePalette.ts`). Conservé pour les
 * imports existants.
 */
import {
  buyerPalette,
  merchantPalette,
  paletteForProfileType,
  producerPalette,
  technicianPalette,
  vetPalette,
  warningRolePalette,
  type RolePalette
} from "../common/rolePalette";

/** @deprecated Utiliser `RolePalette`. */
export type OrderPalette = RolePalette;

/** @deprecated Utiliser `producerPalette` (hub transversal « Mes commandes »). */
export const ordersPalette: OrderPalette = producerPalette;
/** @deprecated Utiliser `buyerPalette`. */
export const buyerOrderPalette: OrderPalette = buyerPalette;
/** @deprecated Utiliser `merchantPalette`. */
export const merchantOrderPalette: OrderPalette = merchantPalette;
/** @deprecated Utiliser `vetPalette`. */
export const vetOrderPalette: OrderPalette = vetPalette;
/** @deprecated Utiliser `technicianPalette`. */
export const technicianOrderPalette: OrderPalette = technicianPalette;

/** @deprecated Utiliser `warningRolePalette(base)`. */
export const warningOrderPalette = warningRolePalette;

/** @deprecated préférer warningRolePalette(base) */
export const merchantWarningOrderPalette: OrderPalette = warningRolePalette(merchantPalette);

/** @deprecated Utiliser `paletteForProfileType`. */
export const orderPaletteForProfileType = paletteForProfileType;
