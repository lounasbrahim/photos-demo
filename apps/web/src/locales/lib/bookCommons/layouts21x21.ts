/**
 * Layout definitions for hardcover 21×21 cm books.
 * Ported directly from photos-commons hardcover21x21.layouts.ts.
 * All coordinates are in mm relative to the page canvas.
 */
import type { LayoutDescription } from "./types";

// Standard page canvas (product "2")
const W = 213;
const H = 216;

// Front/back cover canvas size (product "2" vs "4")
const coverWidth = (productId: string) => (productId === "4" ? 240 : 219);
const coverHeight = (productId: string) => (productId === "4" ? 262 : 223);

// Both cover variants use the same spine width — see product.ts's `spine.width`.
const SPINE_WIDTH = 7;

export const layoutByIdConst = (productId: string): Record<string, LayoutDescription> => ({
  empty: {},

  "1text1": {
    texts: [{ topCenter: 108, left: 31.5, width: 150, maxLines: 25, fontStyle: "md" }],
  },

  "1photo1": {
    photos: [{ top: 48, left: 16.5, width: 180, height: 120 }],
  },

  "1photo2": {
    photos: [{ top: 23, left: 21.5, width: 170, height: 170, mask: "circle" }],
  },

  "1photo3": {
    photos: [{
      top: 0, left: 0,
      width: productId === "4" ? 216 : W,
      height: productId === "4" ? 216 : H,
    }],
  },

  "1photo1text1": {
    photos: [{ top: 35.8, left: 16.5, width: 180, height: 120 }],
    texts: [{ topCenter: 170.8, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "1photo1text2": {
    photos: [{ top: 23, left: 31.5, width: 150, height: 150, mask: "circle" }],
    texts: [{ topCenter: 188, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "1photo4": {
    photos: [{ top: 33, left: 56.5, width: 100, height: 150 }],
  },

  "1photo4text1": {
    photos: [{ top: 23, left: 56.5, width: 100, height: 150 }],
    texts: [{ topCenter: 188, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "1photo5": {
    photos: [{ top: 38, left: 36.5, width: 140, height: 140 }],
  },

  "1photo5text1": {
    photos: [{ top: 33, left: 41.5, width: 130, height: 130 }],
    texts: [{ topCenter: 178, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "2photos1": {
    photos: [
      { top: 42, left: 16.5, width: 88, height: 132 },
      { top: 42, left: 108.5, width: 88, height: 132 },
    ],
  },

  "2photos2": {
    photos: [
      { top: 18, left: 40.5, width: 132, height: 88 },
      { top: 110, left: 40.5, width: 132, height: 88 },
    ],
  },

  "2photos1text1": {
    photos: [
      { top: 31.3, left: 16.5, width: 88, height: 132 },
      { top: 31.3, left: 108.5, width: 88, height: 132 },
    ],
    texts: [{ left: 16.5, topCenter: 178.3, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "2photos1text2": {
    photos: [
      { top: 16.2, left: 46.5, width: 120, height: 80 },
      { top: 100.2, left: 46.5, width: 120, height: 80 },
    ],
    texts: [{ topCenter: 195.2, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "2photos3": {
    photos: [
      { top: 42, left: 16.5, width: 100, height: 132 },
      { top: 42, left: 120.5, width: 76, height: 132 },
    ],
  },

  "2photos3text1": {
    photos: [
      { top: 31.3, left: 16.5, width: 100, height: 132 },
      { top: 31.3, left: 120.5, width: 76, height: 132 },
    ],
    texts: [{ left: 16.5, topCenter: 178.3, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "2photos4": {
    photos: [
      { top: 18, left: 40.5, width: 132, height: 100 },
      { top: 122, left: 40.5, width: 132, height: 76 },
    ],
  },

  "2photos4text1": {
    photos: [
      { top: 12, left: 40.5, width: 132, height: 80 },
      { top: 96, left: 40.5, width: 132, height: 60 },
    ],
    texts: [{ left: 16.5, topCenter: 171, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "3photos3": {
    photos: [
      { top: 76, left: 17, width: 57, height: 64 },
      { top: 76, left: 78, width: 57, height: 64 },
      { top: 76, left: 139, width: 57, height: 64 },
    ],
  },

  "3photos3text1": {
    photos: [
      { top: 50, left: 17, width: 57, height: 80 },
      { top: 50, left: 78, width: 57, height: 80 },
      { top: 50, left: 139, width: 57, height: 80 },
    ],
    texts: [{ left: 16.5, topCenter: 145, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "3photos5": {
    photos: [
      { top: 68, left: 17, width: 57, height: 80 },
      { top: 68, left: 78, width: 57, height: 80 },
      { top: 68, left: 139, width: 57, height: 80 },
    ],
  },

  "3photos3text2": {
    photos: [
      { top: 59, left: 17, width: 57, height: 64 },
      { top: 59, left: 78, width: 57, height: 64 },
      { top: 59, left: 139, width: 57, height: 64 },
    ],
    texts: [{ left: 16.5, topCenter: 138, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "3photos4": {
    photos: [
      { top: 8, left: 62.5, width: 88, height: 63 },
      { top: 76, left: 62.5, width: 88, height: 63 },
      { top: 144, left: 62.5, width: 88, height: 63 },
    ],
  },

  "3photos4text1": {
    photos: [
      { top: 8, left: 69.5, width: 74, height: 50 },
      { top: 63, left: 69.5, width: 74, height: 50 },
      { top: 118, left: 69.5, width: 74, height: 50 },
    ],
    texts: [{ topCenter: 183, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "3photos1": {
    photos: [
      { top: 18, left: 16.5, width: 88, height: 180 },
      { top: 18, left: 108.5, width: 88, height: 88 },
      { top: 110, left: 108.5, width: 88, height: 88 },
    ],
  },

  "3photos2": {
    photos: [
      { top: 110, left: 16.5, width: 180, height: 88 },
      { top: 18, left: 16.5, width: 88, height: 88 },
      { top: 18, left: 108.5, width: 88, height: 88 },
    ],
  },

  "3photos1text1": {
    photos: [
      { top: 18, left: 16.5, width: 88, height: 160 },
      { top: 18, left: 108.5, width: 88, height: 78 },
      { top: 100, left: 108.5, width: 88, height: 78 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "3photos1text2": {
    photos: [
      { top: 100, left: 16.5, width: 180, height: 78 },
      { top: 18, left: 16.5, width: 88, height: 78 },
      { top: 18, left: 108.5, width: 88, height: 78 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "4photos3": {
    photos: [
      { top: 42, left: 16.5, width: 57, height: 132 },
      { top: 42, left: 77.5, width: 57, height: 132 },
      { top: 42, left: 138.5, width: 57, height: 64 },
      { top: 110, left: 138.5, width: 57, height: 64 },
    ],
  },

  "4photos3text1": {
    photos: [
      { top: 31.3, left: 16.5, width: 57, height: 132 },
      { top: 31.3, left: 77.5, width: 57, height: 132 },
      { top: 31.3, left: 138.5, width: 57, height: 64 },
      { top: 99.3, left: 138.5, width: 57, height: 64 },
    ],
    texts: [{ topCenter: 178.3, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "4photos4": {
    photos: [
      { top: 23, left: 16.5, width: 100, height: 170 },
      { top: 23, left: 120.5, width: 76, height: 54 },
      { top: 81, left: 120.5, width: 76, height: 54 },
      { top: 139, left: 120.5, width: 76, height: 54 },
    ],
  },

  "4photos4text1": {
    photos: [
      { top: 16, left: 16.5, width: 100, height: 155 },
      { top: 16, left: 120.5, width: 76, height: 49 },
      { top: 69, left: 120.5, width: 76, height: 49 },
      { top: 122, left: 120.5, width: 76, height: 49 },
    ],
    texts: [{ topCenter: 186, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // ── 5-photo layouts ──────────────────────────────────────────────────────────

  // caooo1: 2+1+2 unequal alternating — top-left wide (100), top-right narrow (76), reversed at bottom
  "5photos1": {
    photos: [
      { top: 18, left: 16.5, width: 100, height: 45 },
      { top: 18, left: 120.5, width: 76, height: 45 },
      { top: 67, left: 16.5, width: 180, height: 82 },
      { top: 153, left: 16.5, width: 76, height: 45 },
      { top: 153, left: 96.5, width: 100, height: 45 },
    ],
  },

  // caooo6: 2+1+2 unequal alternating + text
  "5photos1text1": {
    photos: [
      { top: 18, left: 36.5, width: 78, height: 40 },
      { top: 18, left: 118.5, width: 58, height: 40 },
      { top: 62, left: 36.5, width: 140, height: 52 },
      { top: 118, left: 36.5, width: 58, height: 40 },
      { top: 118, left: 98.5, width: 78, height: 40 },
    ],
    texts: [{ topCenter: 173, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // caooo3: 1 large portrait left + 2 stacked right + 2 equal bottom
  "5photos2": {
    photos: [
      { top: 18, left: 16.5, width: 132, height: 88 },
      { top: 18, left: 152.5, width: 44, height: 42 },
      { top: 64, left: 152.5, width: 44, height: 42 },
      { top: 110, left: 16.5, width: 88, height: 88 },
      { top: 110, left: 108.5, width: 88, height: 88 },
    ],
  },

  // caooo2: 1 large portrait left (50%) + 1 landscape top-right (50%) + 2 small side-by-side right + 1 full-width bottom
  "5photos3": {
    photos: [
      { top: 18, left: 16.5, width: 88, height: 100 },
      { top: 18, left: 108.5, width: 88, height: 48 },
      { top: 70, left: 108.5, width: 42, height: 48 },
      { top: 70, left: 154.5, width: 42, height: 48 },
      { top: 122, left: 16.5, width: 180, height: 76 },
    ],
  },

  // caooo4: 4 equal photos in top strip + 1 large bottom
  "5photos4": {
    photos: [
      { top: 18, left: 16.5, width: 42, height: 44 },
      { top: 18, left: 62.5, width: 42, height: 44 },
      { top: 18, left: 108.5, width: 42, height: 44 },
      { top: 18, left: 154.5, width: 42, height: 44 },
      { top: 66, left: 16.5, width: 180, height: 132 },
    ],
  },

  // caooo7: 1 large top + 4 equal bottom strip + text
  "5photos4text1": {
    photos: [
      { top: 18, left: 36.5, width: 140, height: 100 },
      { top: 122, left: 36.5, width: 32, height: 44 },
      { top: 122, left: 72.5, width: 32, height: 44 },
      { top: 122, left: 108.5, width: 32, height: 44 },
      { top: 122, left: 144.5, width: 32, height: 44 },
    ],
    texts: [{ topCenter: 181, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // caooo5: 2+2+1 — two unequal rows (left wide 100, right narrow 76) + 1 full-width bottom
  "5photos5": {
    photos: [
      { top: 18, left: 42.5, width: 62, height: 44 },
      { top: 18, left: 108.5, width: 62, height: 44 },
      { top: 66, left: 42.5, width: 62, height: 44 },
      { top: 66, left: 108.5, width: 62, height: 44 },
      { top: 114, left: 42.5, width: 128, height: 84 },
    ],
  },

  // caoooi: 3 stacked left (100mm) + 2 stacked right (76mm) — game photo spans top 2 left slots
  "5photos6": {
    photos: [
      { top: 18, left: 16.5, width: 100, height: 57 },
      { top: 18, left: 120.5, width: 76, height: 88 },
      { top: 79, left: 16.5, width: 100, height: 57 },
      { top: 140, left: 16.5, width: 100, height: 58 },
      { top: 110, left: 120.5, width: 76, height: 88 },
    ],
  },

  // 3×2 grid of square photos, enlarged and vertically centered (17mm top/bottom margin)
  "6photos8": {
    photos: [
      { top: 17, left: 46.5, width: 58, height: 58 },
      { top: 17, left: 108.5, width: 58, height: 58 },
      { top: 79, left: 46.5, width: 58, height: 58 },
      { top: 79, left: 108.5, width: 58, height: 58 },
      { top: 141, left: 46.5, width: 58, height: 58 },
      { top: 141, left: 108.5, width: 58, height: 58 },
    ],
  },

  // masonry: 3 equal cols, center 50/50, sides portrait+square + text
  "6photos10text1": {
    photos: [
      { top: 18, left: 16.5, width: 57, height: 57 },
      { top: 79, left: 16.5, width: 57, height: 99 },
      { top: 18, left: 77.5, width: 58, height: 78 },
      { top: 100, left: 77.5, width: 58, height: 78 },
      { top: 18, left: 139.5, width: 57, height: 99 },
      { top: 121, left: 139.5, width: 57, height: 57 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // cap7: 3×2 grid of square photos, centered (36mm margin each side)
  "6photos1text1": {
    photos: [
      { top: 18, left: 52.5, width: 52, height: 52 },
      { top: 18, left: 108.5, width: 52, height: 52 },
      { top: 74, left: 52.5, width: 52, height: 52 },
      { top: 74, left: 108.5, width: 52, height: 52 },
      { top: 130, left: 52.5, width: 52, height: 52 },
      { top: 130, left: 108.5, width: 52, height: 52 },
    ],
    texts: [{ topCenter: 197, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // cap1: 3×2 equal grid
  "6photos1": {
    photos: [
      { top: 20, left: 16.5, width: 88, height: 56 },
      { top: 20, left: 108.5, width: 88, height: 56 },
      { top: 80, left: 16.5, width: 88, height: 56 },
      { top: 80, left: 108.5, width: 88, height: 56 },
      { top: 140, left: 16.5, width: 88, height: 56 },
      { top: 140, left: 108.5, width: 88, height: 56 },
    ],
  },

  // cap8: 2×3 grid of portrait photos, centered (17mm margin each side)
  "6photos2text1": {
    photos: [
      { top: 18, left: 33.5, width: 46, height: 76 },
      { top: 18, left: 83.5, width: 46, height: 76 },
      { top: 18, left: 133.5, width: 46, height: 76 },
      { top: 98, left: 33.5, width: 46, height: 76 },
      { top: 98, left: 83.5, width: 46, height: 76 },
      { top: 98, left: 133.5, width: 46, height: 76 },
    ],
    texts: [{ topCenter: 189, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // cap2: 2×3 equal grid
  "6photos2": {
    photos: [
      { top: 18, left: 16.5, width: 57, height: 88 },
      { top: 18, left: 77.5, width: 57, height: 88 },
      { top: 18, left: 138.5, width: 58, height: 88 },
      { top: 110, left: 16.5, width: 57, height: 88 },
      { top: 110, left: 77.5, width: 57, height: 88 },
      { top: 110, left: 138.5, width: 58, height: 88 },
    ],
  },

  // cap3: 1 large portrait left + 2 stacked right + 3 equal bottom
  "6photos3": {
    photos: [
      { top: 18, left: 16.5, width: 100, height: 104 },
      { top: 18, left: 120.5, width: 76, height: 50 },
      { top: 72, left: 120.5, width: 76, height: 50 },
      { top: 126, left: 16.5, width: 57, height: 72 },
      { top: 126, left: 77.5, width: 57, height: 72 },
      { top: 126, left: 138.5, width: 58, height: 72 },
    ],
  },

  // cap4: 2 small stacked left + 1 large right + 3 equal bottom
  "6photos4": {
    photos: [
      { top: 18, left: 16.5, width: 60, height: 56 },
      { top: 18, left: 80.5, width: 116, height: 116 },
      { top: 78, left: 16.5, width: 60, height: 56 },
      { top: 138, left: 16.5, width: 57, height: 60 },
      { top: 138, left: 77.5, width: 57, height: 60 },
      { top: 138, left: 138.5, width: 58, height: 60 },
    ],
  },

  // cap5: 1 large portrait left + 2 stacked right + 2 unequal bottom
  "6photos5": {
    photos: [
      { top: 18, left: 16.5, width: 100, height: 104 },
      { top: 18, left: 120.5, width: 76, height: 50 },
      { top: 72, left: 120.5, width: 76, height: 50 },
      { top: 126, left: 16.5, width: 60, height: 72 },
      { top: 126, left: 80.5, width: 116, height: 72 },
    ],
  },

  // cap3: mirrored — top [big left + 2 stacked right] / bottom [2 stacked left + big right]
  "6photos7": {
    photos: [
      { top: 18, left: 16.5, width: 120, height: 88 },
      { top: 18, left: 140.5, width: 56, height: 42 },
      { top: 64, left: 140.5, width: 56, height: 42 },
      { top: 110, left: 16.5, width: 56, height: 42 },
      { top: 156, left: 16.5, width: 56, height: 42 },
      { top: 110, left: 76.5, width: 120, height: 88 },
    ],
  },

  // cap6: [2 small + 1 large] / [1 large + 2 small] + text (mirrored rows, full width)
  "6photos6text1": {
    photos: [
      { top: 32, left: 16.5, width: 42, height: 42 },
      { top: 32, left: 62.5, width: 42, height: 42 },
      { top: 78, left: 16.5, width: 88, height: 88 },
      { top: 32, left: 108.5, width: 88, height: 88 },
      { top: 124, left: 108.5, width: 42, height: 42 },
      { top: 124, left: 154.5, width: 42, height: 42 },
    ],
    texts: [{ topCenter: 181, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // ── 7-photo layouts ──────────────────────────────────────────────────────────

  // cap1: top[1 large left + 2 stacked right] / bottom[2 side-by-side + 2 stacked right]
  "7photos1": {
    photos: [
      { top: 18, left: 16.5, width: 128, height: 88 },
      { top: 18, left: 148.5, width: 48, height: 42 },
      { top: 64, left: 148.5, width: 48, height: 42 },
      { top: 110, left: 16.5, width: 62, height: 88 },
      { top: 110, left: 82.5, width: 62, height: 88 },
      { top: 110, left: 148.5, width: 48, height: 42 },
      { top: 156, left: 148.5, width: 48, height: 42 },
    ],
  },

  "7photos1text1": {
    photos: [
      { top: 18, left: 21.5, width: 128, height: 78 },
      { top: 18, left: 153.5, width: 38, height: 37 },
      { top: 59, left: 153.5, width: 38, height: 37 },
      { top: 100, left: 21.5, width: 62, height: 78 },
      { top: 100, left: 87.5, width: 62, height: 78 },
      { top: 100, left: 153.5, width: 38, height: 37 },
      { top: 141, left: 153.5, width: 38, height: 37 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // cap2: 3 small top + 1 full-width middle + 3 small bottom
  "7photos2": {
    photos: [
      { top: 18, left: 16.5, width: 57, height: 42 },
      { top: 18, left: 77.5, width: 57, height: 42 },
      { top: 18, left: 138.5, width: 58, height: 42 },
      { top: 64, left: 16.5, width: 180, height: 88 },
      { top: 156, left: 16.5, width: 57, height: 42 },
      { top: 156, left: 77.5, width: 57, height: 42 },
      { top: 156, left: 138.5, width: 58, height: 42 },
    ],
  },

  // cap3: 3 stacked left (narrow col) / 1 large top-right + 3 small bottom-right
  "7photos3": {
    photos: [
      { top: 18, left: 16.5, width: 60, height: 57 },
      { top: 79, left: 16.5, width: 60, height: 57 },
      { top: 140, left: 16.5, width: 60, height: 58 },
      { top: 18, left: 80.5, width: 116, height: 116 },
      { top: 138, left: 80.5, width: 36, height: 60 },
      { top: 138, left: 120.5, width: 36, height: 60 },
      { top: 138, left: 160.5, width: 36, height: 60 },
    ],
  },

  // cap4: top row [2 portrait + 1 landscape wide] / bottom row [4 equal portraits]
  "7photos4": {
    photos: [
      { top: 18, left: 16.5, width: 56, height: 88 },
      { top: 110, left: 16.5, width: 56, height: 88 },
      { top: 18, left: 76.5, width: 56, height: 88 },
      { top: 110, left: 76.5, width: 56, height: 88 },
      { top: 18, left: 136.5, width: 60, height: 57 },
      { top: 79, left: 136.5, width: 60, height: 57 },
      { top: 140, left: 136.5, width: 60, height: 57 },
    ],
  },

  // cap5: 3 + 1 full-width + 3 + text (same structure as 7photos2 with text)
  "7photos5text1": {
    photos: [
      { top: 18, left: 33.5, width: 46, height: 38 },
      { top: 18, left: 83.5, width: 46, height: 38 },
      { top: 18, left: 133.5, width: 46, height: 38 },
      { top: 60, left: 33.5, width: 146, height: 76 },
      { top: 140, left: 33.5, width: 46, height: 38 },
      { top: 140, left: 83.5, width: 46, height: 38 },
      { top: 140, left: 133.5, width: 46, height: 38 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // cap6: top[1 large left + 2 stacked right] / bottom[2 side-by-side + 2 stacked right] + text
  "7photos6text1": {
    photos: [
      { top: 18, left: 33.5, width: 98, height: 84 },
      { top: 18, left: 135.5, width: 44, height: 40 },
      { top: 62, left: 135.5, width: 44, height: 40 },
      { top: 106, left: 33.5, width: 47, height: 72 },
      { top: 106, left: 84.5, width: 47, height: 72 },
      { top: 106, left: 135.5, width: 44, height: 34 },
      { top: 144, left: 135.5, width: 44, height: 34 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "7photos6": {
    photos: [
      { top: 18, left: 16.5, width: 116, height: 88 },
      { top: 18, left: 136.5, width: 60, height: 42 },
      { top: 64, left: 136.5, width: 60, height: 42 },
      { top: 110, left: 16.5, width: 56, height: 88 },
      { top: 110, left: 76.5, width: 56, height: 88 },
      { top: 110, left: 136.5, width: 60, height: 42 },
      { top: 156, left: 136.5, width: 60, height: 42 },
    ],
  },

  // 8 photos
  "8photos1": {
    photos: [
      { top: 18, left: 16.5, width: 88, height: 42 },
      { top: 18, left: 108.5, width: 88, height: 42 },
      { top: 64, left: 16.5, width: 88, height: 42 },
      { top: 64, left: 108.5, width: 88, height: 42 },
      { top: 110, left: 16.5, width: 88, height: 42 },
      { top: 110, left: 108.5, width: 88, height: 42 },
      { top: 156, left: 16.5, width: 88, height: 42 },
      { top: 156, left: 108.5, width: 88, height: 42 },
    ],
  },

  "8photos2": {
    photos: [
      { top: 18, left: 16.5, width: 40, height: 27 },
      { top: 49, left: 16.5, width: 40, height: 27 },
      { top: 80, left: 16.5, width: 40, height: 26 },
      { top: 18, left: 60.5, width: 136, height: 88 },
      { top: 110, left: 16.5, width: 136, height: 88 },
      { top: 110, left: 156.5, width: 40, height: 27 },
      { top: 141, left: 156.5, width: 40, height: 27 },
      { top: 172, left: 156.5, width: 40, height: 26 },
    ],
  },

  "8photos3": {
    photos: [
      { top: 18, left: 16.5, width: 42, height: 42 },
      { top: 18, left: 62.5, width: 42, height: 42 },
      { top: 64, left: 16.5, width: 88, height: 42 },
      { top: 18, left: 108.5, width: 88, height: 88 },
      { top: 110, left: 16.5, width: 88, height: 88 },
      { top: 110, left: 108.5, width: 88, height: 42 },
      { top: 156, left: 108.5, width: 42, height: 42 },
      { top: 156, left: 154.5, width: 42, height: 42 },
    ],
  },

  "8photos4": {
    photos: [
      { top: 18, left: 16.5, width: 57, height: 57 },
      { top: 79, left: 16.5, width: 57, height: 57 },
      { top: 140, left: 16.5, width: 57, height: 58 },
      { top: 18, left: 77.5, width: 58, height: 88 },
      { top: 110, left: 77.5, width: 58, height: 88 },
      { top: 18, left: 139.5, width: 57, height: 57 },
      { top: 79, left: 139.5, width: 57, height: 57 },
      { top: 140, left: 139.5, width: 57, height: 58 },
    ],
  },

  "8photos5text1": {
    photos: [
      { top: 18, left: 34.5, width: 70, height: 37 },
      { top: 18, left: 108.5, width: 70, height: 37 },
      { top: 59, left: 34.5, width: 70, height: 37 },
      { top: 59, left: 108.5, width: 70, height: 37 },
      { top: 100, left: 34.5, width: 70, height: 37 },
      { top: 100, left: 108.5, width: 70, height: 37 },
      { top: 141, left: 34.5, width: 70, height: 37 },
      { top: 141, left: 108.5, width: 70, height: 37 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "8photos6text1": {
    photos: [
      { top: 18, left: 16.5, width: 57, height: 50 },
      { top: 72, left: 16.5, width: 57, height: 50 },
      { top: 126, left: 16.5, width: 57, height: 52 },
      { top: 18, left: 77.5, width: 58, height: 78 },
      { top: 100, left: 77.5, width: 58, height: 78 },
      { top: 18, left: 139.5, width: 57, height: 50 },
      { top: 72, left: 139.5, width: 57, height: 50 },
      { top: 126, left: 139.5, width: 57, height: 52 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  // 9 photos
  "9photos1": {
    photos: [
      { top: 18, left: 16.5, width: 57, height: 57 },
      { top: 18, left: 77.5, width: 57, height: 57 },
      { top: 18, left: 138.5, width: 58, height: 57 },
      { top: 79, left: 16.5, width: 57, height: 57 },
      { top: 79, left: 77.5, width: 57, height: 57 },
      { top: 79, left: 138.5, width: 58, height: 57 },
      { top: 140, left: 16.5, width: 57, height: 58 },
      { top: 140, left: 77.5, width: 57, height: 58 },
      { top: 140, left: 138.5, width: 58, height: 58 },
    ],
  },

  "9photos1text1": {
    photos: [
      { top: 18, left: 24.5, width: 52, height: 52 },
      { top: 18, left: 80.5, width: 52, height: 52 },
      { top: 18, left: 136.5, width: 52, height: 52 },
      { top: 74, left: 24.5, width: 52, height: 52 },
      { top: 74, left: 80.5, width: 52, height: 52 },
      { top: 74, left: 136.5, width: 52, height: 52 },
      { top: 130, left: 24.5, width: 52, height: 52 },
      { top: 130, left: 80.5, width: 52, height: 52 },
      { top: 130, left: 136.5, width: 52, height: 52 },
    ],
    texts: [{ topCenter: 197, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "4photos1": {
    photos: [
      { top: 18, left: 16.5, width: 88, height: 88 },
      { top: 18, left: 108.5, width: 88, height: 88 },
      { top: 110, left: 16.5, width: 88, height: 88 },
      { top: 110, left: 108.5, width: 88, height: 88 },
    ],
  },

  "4photos2": {
    photos: [
      { top: 18, left: 16.5, width: 120, height: 88 },
      { top: 18, left: 140.5, width: 56, height: 88 },
      { top: 110, left: 16.5, width: 56, height: 88 },
      { top: 110, left: 76.5, width: 120, height: 88 },
    ],
  },

  "4photos1text1": {
    photos: [
      { top: 18, left: 16.5, width: 88, height: 78 },
      { top: 18, left: 108.5, width: 88, height: 78 },
      { top: 100, left: 16.5, width: 88, height: 78 },
      { top: 100, left: 108.5, width: 88, height: 78 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

  "4photos1text2": {
    photos: [
      { top: 18, left: 16.5, width: 120, height: 78 },
      { top: 18, left: 140.5, width: 56, height: 78 },
      { top: 100, left: 16.5, width: 56, height: 78 },
      { top: 100, left: 76.5, width: 120, height: 78 },
    ],
    texts: [{ topCenter: 193, left: 16.5, width: 180, maxLines: 2, fontStyle: "md" }],
  },

});
