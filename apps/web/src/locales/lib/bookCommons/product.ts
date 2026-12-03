import type { LayoutDescription, Product } from "./types";

// ─── Hardcover 21×21 cm — product "2" (EU) ───────────────────────────────────

export const hardcover21x21: Product = Object.freeze({
  id: "2",
  type: "BOOK",
  cost: 1,
  formatLabel: "21×21 cm",
  spine: { width: 7, height: 223 },
  minPages: 24,
  maxPages: 128,
  front: {
    size: { width: 219, height: 223 },
    printable: true,
    background: "#fff",
    possibleLayouts: [
      "cover1photo1text1", "cover1photo1text2", "cover1photo1textHeart",
      "cover1photo1",
      "coverFramedPhoto", "coverTitleTop", "coverPhotoCaption", "coverPhotoFrame",
      "coverPolaroid1", "coverPolaroid2", "coverPolaroid3", "coverPolaroid4", "coverPhotoRounded", "coverTitlePhotoRounded",
      "coverPhotoBandRight", "coverPhotoBandLeft",
      "coverPhotoCentered",
      "coverTitle", "coverEmpty",
    ],
    defaultLayout: "cover1photo1text1",
  },
  back: {
    size: { width: 219, height: 223 },
    printable: true,
    background: "#fff",
    possibleLayouts: [
      "emptyCover", "cover1text1", "cover1photo1",
      "coverFramedPhoto", "coverTitleTop", "coverPhotoCaption", "coverPhotoFrame",
      "coverPhotoBandRight", "coverPhotoBandLeft",
      "coverPhotoCentered",
      "coverPolaroid1", "coverPolaroid2", "coverPolaroid3", "coverPolaroid4Back",
      "coverPhotoRounded", "coverTitlePhotoRounded",
    ],
    defaultLayout: "emptyCover",
  },
  pages: {
    size: { width: 213, height: 216 },
    possibleLayouts: [
      "1text1", "empty",
      "1photo1text1", "1photo1", "1photo1text2", "1photo2", "1photo3",
      "1photo4", "1photo4text1", "1photo5", "1photo5text1",
      "2photos1text1", "2photos1","2photos1text2",  "2photos2",
      "2photos3text1", "2photos3",
      "2photos4text1", "2photos4",
      "3photos1text1", "3photos1text2", "3photos1", "3photos2",
      "3photos3text1", "3photos5", "3photos3text2", "3photos3",
      "3photos4text1", "3photos4",
      "4photos1text1","4photos1", "4photos1text2", "4photos2",
      "4photos3text1", "4photos3",
      "4photos4text1", "4photos4",
      "5photos1text1", "5photos1",
      "5photos2",
      "5photos3",
      "5photos4text1", "5photos4",
      "5photos5",
      "5photos6",
      "6photos1text1", "6photos8", "6photos1",
      "6photos2text1", "6photos2",
      "6photos3",
      "6photos4",
      "6photos5",
      "6photos6text1",
      "6photos7",
      "6photos10text1",
      "7photos1",
      "7photos1text1",
      "7photos2",
      "7photos3",
      "7photos4",
      "7photos5text1",
      "7photos6text1",
      "7photos6",
      "8photos1",
      "8photos2",
      "8photos3",
      "8photos4",
      "8photos5text1",
      "8photos6text1",
      "9photos1",
      "9photos1text1",
    ],
    defaultLayout: "1photo3",
  },
  offsets: { before: 1, after: 1 },
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
});

// Default page template
export const hardcover21x21template = {
  frontCover: "cover1photo1text1",
  backCover: "emptyCover",
  pages: Array(24).fill("1photo3") as string[],
};

// ─── Hardcover 21×27 cm portrait ─────────────────────────────────────────────

export const hardcover21x27: Product = Object.freeze({
  id: "hardcover-21x27",
  type: "BOOK",
  cost: 1,
  formatLabel: "21×27 cm",
  spine: { width: 7, height: 277 },
  minPages: 24,
  maxPages: 128,
  front: {
    size: { width: 219, height: 277 },
    printable: true,
    background: "#fff",
    possibleLayouts: hardcover21x21.front!.possibleLayouts,
    defaultLayout: "cover1photo1text1",
  },
  back: {
    size: { width: 219, height: 277 },
    printable: true,
    background: "#fff",
    possibleLayouts: hardcover21x21.back!.possibleLayouts,
    defaultLayout: "emptyCover",
  },
  pages: {
    size: { width: 213, height: 270 },
    possibleLayouts: hardcover21x21.pages!.possibleLayouts,
    defaultLayout: "1photo3",
  },
  offsets: { before: 1, after: 1 },
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
});

export const hardcover21x27template = {
  frontCover: "cover1photo1text1",
  backCover: "emptyCover",
  pages: Array(24).fill("1photo3") as string[],
};

// Dos-carré-collé (perfect-bound) spine width for softcover books.
//
// TODO(fuji-caliper): CALIPER_MM_PER_LEAF is a rough photo-paper estimate,
// NOT Fuji's official figure for the Crystal Archive stock used in softcover
// printing. Replace it as soon as Fuji provides the real caliper, and do not
// use this placeholder to submit production print files — mirrors
// packages/book-renderer/src/products/softcoverSpine.ts.
const SOFTCOVER_CALIPER_MM_PER_LEAF = 0.15;
const softcoverSpineWidthMm = (pageCount: number): number =>
  Math.round(SOFTCOVER_CALIPER_MM_PER_LEAF * (pageCount / 2));

// ─── Softcover 21×21 cm — flexible cover ─────────────────────────────────────

export const softcover21x21: Product = Object.freeze({
  id: "softcover-21x21",
  type: "BOOK",
  cost: 1,
  formatLabel: "21×21 cm",
  // Dos-carré-collé spine — see softcoverSpineWidthMm above.
  spine: { width: softcoverSpineWidthMm(24), height: 226 },
  minPages: 24,
  maxPages: 128,
  // Fuji perfect-bound (dos carré collé) spec: 5mm bleed around the
  // 213x216 page block, not hardcover's casewrap-overhang convention —
  // see the matching comment in packages/book-renderer/products/softcover21x21.ts.
  // Margins below (10mm) already exceed the 5-7mm safety zone the spec
  // calls for. No folded-in flaps (rabats) for this product yet.
  front: {
    size: { width: 218, height: 226 },
    printable: true,
    background: "#fff",
    possibleLayouts: hardcover21x21.front!.possibleLayouts,
    defaultLayout: "cover1photo1text1",
  },
  back: {
    size: { width: 218, height: 226 },
    printable: true,
    background: "#fff",
    possibleLayouts: hardcover21x21.back!.possibleLayouts,
    defaultLayout: "emptyCover",
  },
  pages: {
    size: { width: 213, height: 216 },
    possibleLayouts: hardcover21x21.pages!.possibleLayouts,
    defaultLayout: "1photo3",
  },
  offsets: { before: 1, after: 1 },
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
});

export const softcover21x21template = {
  frontCover: "cover1photo1text1",
  backCover: "emptyCover",
  pages: Array(24).fill("1photo3") as string[],
};

// ─── Softcover 21×27 cm portrait — flexible cover ────────────────────────────

export const softcover21x27: Product = Object.freeze({
  id: "softcover-21x27",
  type: "BOOK",
  cost: 1,
  formatLabel: "21×27 cm",
  // Dos-carré-collé spine — see softcoverSpineWidthMm above.
  spine: { width: softcoverSpineWidthMm(24), height: 280 },
  minPages: 24,
  maxPages: 128,
  // Fuji perfect-bound (dos carré collé) spec: 5mm bleed around the
  // 213x270 page block, not hardcover's casewrap-overhang convention —
  // see the matching comment in packages/book-renderer/products/softcover21x27.ts.
  // Margins below (10mm) already exceed the 5-7mm safety zone the spec
  // calls for. No folded-in flaps (rabats) for this product yet.
  front: {
    size: { width: 218, height: 280 },
    printable: true,
    background: "#fff",
    possibleLayouts: hardcover21x21.front!.possibleLayouts,
    defaultLayout: "cover1photo1text1",
  },
  back: {
    size: { width: 218, height: 280 },
    printable: true,
    background: "#fff",
    possibleLayouts: hardcover21x21.back!.possibleLayouts,
    defaultLayout: "emptyCover",
  },
  pages: {
    size: { width: 213, height: 270 },
    possibleLayouts: hardcover21x21.pages!.possibleLayouts,
    defaultLayout: "1photo3",
  },
  offsets: { before: 1, after: 1 },
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
});

export const softcover21x27template = {
  frontCover: "cover1photo1text1",
  backCover: "emptyCover",
  pages: Array(24).fill("1photo3") as string[],
};

// ─── Prodigi variant — product "4" (US) ──────────────────────────────────────

export const hardcover21x21Prodigi: Product = Object.freeze({
  id: "4",
  type: "BOOK",
  cost: 1,
  spine: { width: 7, height: 262 },
  minPages: 24,
  maxPages: 128,
  front: {
    size: { width: 240, height: 262 },
    printable: true,
    background: "#fff",
    possibleLayouts: [
      "cover1photo1text1", "cover1photo1text2", "cover1photo1textHeart",
      "cover1photo1",
      "coverFramedPhoto", "coverTitleTop", "coverPhotoCaption", "coverPhotoFrame",
      "coverPhotoBandRight", "coverPhotoBandLeft",
      "coverPhotoCentered",
      "coverPolaroid1", "coverPolaroid2", "coverPolaroid3", "coverPolaroid4",
      "coverPhotoRounded", "coverTitlePhotoRounded", "coverTitle", "coverEmpty",
    ],
    defaultLayout: "cover1photo1text1",
  },
  back: {
    size: { width: 240, height: 262 },
    printable: true,
    background: "#fff",
    possibleLayouts: [
      "emptyCover", "cover1text1", "cover1photo1",
      "coverFramedPhoto", "coverTitleTop", "coverPhotoCaption", "coverPhotoFrame",
      "coverPhotoBandRight", "coverPhotoBandLeft",
      "coverPhotoCentered",
      "coverPolaroid1", "coverPolaroid2", "coverPolaroid3", "coverPolaroid4Back",
      "coverPhotoRounded", "coverTitlePhotoRounded",
    ],
    defaultLayout: "emptyCover",
  },
  pages: {
    size: { width: 216, height: 216 },
    possibleLayouts: [
      "1text1", "empty",
      "1photo1text1", "1photo1text2", "1photo1", "1photo2", "1photo3",
      "2photos1text1", "2photos1text2", "2photos1", "2photos2",
      "2photos3text1", "2photos3",
      "2photos4text1", "2photos4",
      "3photos1text1", "3photos1text2", "3photos1", "3photos2",
      "3photos3text1", "3photos5", "3photos3text2", "3photos3",
      "3photos4text1", "3photos4",
      "4photos1text1", "4photos1text2", "4photos1", "4photos2",
      "4photos3text1", "4photos3",
      "4photos4text1", "4photos4",
      "5photos1text1", "5photos1",
      "5photos2",
      "5photos3",
      "5photos4text1", "5photos4",
      "5photos5",
      "5photos6",
      "6photos1text1", "6photos8", "6photos1",
      "6photos2text1", "6photos2",
      "6photos3",
      "6photos4",
      "6photos5",
      "6photos6text1",
      "6photos7",
      "6photos10text1",
      "7photos1",
      "7photos1text1",
      "7photos2",
      "7photos3",
      "7photos4",
      "7photos5text1",
      "7photos6text1",
      "7photos6",
      "8photos1",
      "8photos2",
      "8photos3",
      "8photos4",
      "8photos5text1",
      "8photos6text1",
      "9photos1",
      "9photos1text1",
    ],
    defaultLayout: "1photo3",
  },
  offsets: { before: 1, after: 1 },
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
});

// ─── Product lookup ───────────────────────────────────────────────────────────

export const productById: Record<string, Product> = {
  "2": hardcover21x21,
  "4": hardcover21x21Prodigi,
  "hardcover-21x21": hardcover21x21,
  "hardcover-21x27": hardcover21x27,
  "softcover-21x21": softcover21x21,
  "softcover-21x27": softcover21x27,
};
