import type { BookLayoutDescription } from "@photos/shared";
import { PORTRAIT_21X27_SCALE, scaleLayoutsToPortrait } from "@photos/shared";
import type { LayoutDescription } from "./types";
import { layoutByIdConst as softcoverLayoutById21x21 } from "./softcoverLayouts21x21";
import { softcover21x21, softcover21x27 } from "./product";

const sourceLayouts = softcoverLayoutById21x21("softcover-21x21");

// Softcover's own portrait scale config: page geometry is identical to
// hardcover's (interior pages are the same page block regardless of
// binding — see layouts21x27.ts), but the cover dimensions are softcover's
// own — already recentred (via softcoverLayouts21x21.ts) for its narrower,
// spine-less panel, not hardcover's casewrap geometry.
const SOFTCOVER_PORTRAIT_SCALE = {
  page: PORTRAIT_21X27_SCALE.page,
  cover: {
    width: softcover21x27.front!.size.width,
    height: softcover21x27.front!.size.height,
    sourceHeight: softcover21x21.front!.size.height,
  },
};

export const layoutById21x27 = (): Record<string, LayoutDescription> =>
  scaleLayoutsToPortrait(
    sourceLayouts as unknown as Record<string, BookLayoutDescription>,
    SOFTCOVER_PORTRAIT_SCALE,
  ) as Record<string, LayoutDescription>;
