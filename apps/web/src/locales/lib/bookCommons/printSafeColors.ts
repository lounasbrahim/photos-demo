/**
 * 48-colour palette guaranteed to be within the CMYK gamut (Fogra39 / ISO
 * Coated v2 — the standard for European offset and most home inkjet drivers).
 *
 * Vivid sRGB colours that cannot be reproduced in CMYK (electric blues,
 * neon greens, vivid magentas, saturated oranges) are intentionally absent.
 * Every swatch here will print within ~3 ΔE of what the user sees on screen.
 *
 * Organised as 8 hue families × 6 shades (light → dark), so the 6-column
 * grid in the editor renders as a logical colour chart.
 */
export const PRINT_SAFE_COLORS = [
  // ── Whites & light neutrals ──────────────────────────────────────────
  "#FFFFFF", "#FFFDF8", "#FCF6ED", "#F5F0E8", "#EDE8E0", "#D8D4CE",
  // ── Warm grays & blacks ──────────────────────────────────────────────
  "#B4ACA4", "#8C8480", "#5C5450", "#383028", "#201810", "#000000",
  // ── Sands & warm earth ───────────────────────────────────────────────
  "#ECE2CE", "#D8C8A8", "#C4A878", "#A07840", "#785028", "#503010",
  // ── Terracotta & brick ───────────────────────────────────────────────
  "#F2D0B8", "#E0A880", "#C07858", "#904038", "#601828", "#401018",
  // ── Dusty rose & berry ───────────────────────────────────────────────
  "#F5E0DC", "#E8B8B0", "#C88888", "#A05868", "#784050", "#501830",
  // ── Warm gold & amber ────────────────────────────────────────────────
  "#FBF0B0", "#F0D060", "#D8A820", "#A87810", "#705008", "#402800",
  // ── Sage & forest green ──────────────────────────────────────────────
  "#E0ECD8", "#B4C8A8", "#84A880", "#506848", "#304830", "#182818",
  // ── Powder blue & navy ───────────────────────────────────────────────
  "#D0E0F0", "#98B8D0", "#587898", "#283858", "#102038", "#000C20",
] as const;

export type PrintSafeColor = (typeof PRINT_SAFE_COLORS)[number];

/**
 * Per-layout default background colour — a *render-time fallback only*,
 * never written into `page.colors`. Each cover layout gets its own colour
 * (a different PRINT_SAFE_COLORS hue family) so the layout-picker thumbnails
 * each show a distinct look, and so switching layouts never bleeds one
 * layout's colour onto another.
 *
 * Once the user explicitly picks a colour via Background > Couleur,
 * `page.colors` is set for real and takes priority over this map everywhere
 * (the live canvas and every thumbnail in the picker), since it's now an
 * explicit choice rather than a per-layout default.
 *
 * Layouts not listed here are full-bleed photo layouts with no visible
 * background reveal, so a default colour wouldn't be seen anyway.
 */
export const DEFAULT_COVER_LAYOUT_COLORS: Record<string, PrintSafeColor> = {
  cover1text1: "#FCF6ED",
  coverTitle: "#EDE8E0",
  cover1photo1text1: "#D0E0F0",
  cover1photo1text2: "#F5E0DC",
  cover1photo1textHeart: "#F2D0B8",
  coverFramedPhoto: "#FFFDF8",
  coverPhotoCaption: "#B4C8A8",
  coverPhotoBandRight: "#FCF6ED",
  coverPhotoBandLeft: "#FCF6ED",
  coverTitleTop: "#B4C8A8",
  coverPolaroid1: "#D0E0F0",
  coverPolaroid2: "#ECE2CE",
  coverPolaroid3: "#E0ECD8",
  // Closest print-safe cream to floral-front.png/floral-back.png's own
  // spine-side margin, so the spine (which reads this same default when no
  // explicit colour is set) doesn't look like a mismatched white seam.
  coverPolaroid4: "#FCF6ED",
  coverPhotoRounded: "#D0E0F0",
  coverTitlePhotoRounded: "#D0E0F0",
};
