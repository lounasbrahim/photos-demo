/**
 * Layout lookup by product id (21×21 square + 21×27 portrait).
 */
import type { LayoutDescription } from "./types";
import { layoutByIdConst } from "./layouts21x21";
import { layoutById21x27 } from "./layouts21x27";
import { layoutByIdConst as softcoverLayoutByIdConst } from "./softcoverLayouts21x21";
import { layoutById21x27 as softcoverLayoutById21x27 } from "./softcoverLayouts21x27";

export { layoutByIdConst } from "./layouts21x21";

const PORTRAIT_21X27_IDS = new Set(["hardcover-21x27", "softcover-21x27"]);
const isSoftcover = (productId: string) => productId.startsWith("softcover-");

/** Returns the layout map for a given product id. */
export const layoutById = (productId: string): Record<string, LayoutDescription> =>
  PORTRAIT_21X27_IDS.has(productId)
    ? isSoftcover(productId)
      ? softcoverLayoutById21x27()
      : layoutById21x27()
    : isSoftcover(productId)
      ? softcoverLayoutByIdConst(productId)
      : layoutByIdConst(productId);
