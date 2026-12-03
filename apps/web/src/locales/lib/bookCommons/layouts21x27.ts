import {
  PORTRAIT_21X27_SCALE,
  scaleLayoutsToPortrait,
} from "@photos/shared";
import type { BookLayoutDescription } from "@photos/shared";
import type { LayoutDescription } from "./types";
import { layoutByIdConst as layoutById21x21 } from "./layouts21x21";

const sourceLayouts = layoutById21x21("hardcover-21x21");

export const layoutById21x27 = (): Record<string, LayoutDescription> => {
  return scaleLayoutsToPortrait(
    sourceLayouts as Record<string, BookLayoutDescription>,
    PORTRAIT_21X27_SCALE,
  ) as Record<string, LayoutDescription>;
};
