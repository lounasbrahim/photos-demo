import type { LayoutDescription } from "./types";
import { layoutByIdConst as hardcoverLayoutByIdConst } from "./layouts21x21";

export const layoutByIdConst = (productId: string): Record<string, LayoutDescription> =>
  hardcoverLayoutByIdConst(productId);
