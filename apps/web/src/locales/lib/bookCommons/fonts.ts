export type CoverFont = {
  id: string;
  label: string;
  css: string;
  supportsBold?: boolean;
  supportsItalic?: boolean;
};

/** Curated Google Fonts available for the cover title. */
export const COVER_FONTS: readonly CoverFont[] = [
  { id: "poppins", label: "Poppins", css: "'Poppins', sans-serif", supportsBold: true, supportsItalic: true },
  { id: "playfair", label: "Playfair Display", css: "'Playfair Display', serif", supportsBold: true, supportsItalic: true },
  { id: "lora", label: "Lora", css: "'Lora', serif", supportsBold: true, supportsItalic: true },
  { id: "caveat", label: "Caveat", css: "'Caveat', cursive", supportsBold: true },
  { id: "montserrat", label: "Montserrat", css: "'Montserrat', sans-serif", supportsBold: true, supportsItalic: true },
  { id: "cormorant", label: "Cormorant Garamond", css: "'Cormorant Garamond', serif", supportsBold: true, supportsItalic: true },
  { id: "merriweather", label: "Merriweather", css: "'Merriweather', serif", supportsBold: true, supportsItalic: true },
  { id: "quicksand", label: "Quicksand", css: "'Quicksand', sans-serif", supportsBold: true },
  { id: "abril", label: "Abril Fatface", css: "'Abril Fatface', serif" },
  { id: "dancing-script", label: "Dancing Script", css: "'Dancing Script', cursive", supportsBold: true },
  { id: "great-vibes", label: "Great Vibes", css: "'Great Vibes', cursive" },
  { id: "pacifico", label: "Pacifico", css: "'Pacifico', cursive" },
  { id: "open-sans", label: "Open Sans", css: "'Open Sans', sans-serif", supportsBold: true, supportsItalic: true },
  { id: "poiret-one", label: "Poiret One", css: "'Poiret One', sans-serif" },
  { id: "six-caps", label: "Six Caps", css: "'Six Caps', sans-serif" },
  { id: "cutive-mono", label: "Cutive Mono", css: "'Cutive Mono', sans-serif" },
  { id: "fredoka-one", label: "Fredoka One", css: "'Fredoka One', sans-serif" },
  { id: "alfa-slab-one", label: "Alfa Slab One", css: "'Alfa Slab One', sans-serif" },
  { id: "aclonica", label: "Aclonica", css: "'Aclonica', sans-serif" },
  { id: "righteous", label: "Righteous", css: "'Righteous', sans-serif" },
  { id: "audiowide", label: "Audiowide", css: "'Audiowide', sans-serif" },
  { id: "black-ops-one", label: "Black Ops One", css: "'Black Ops One', sans-serif" },
  { id: "berkshire-swash", label: "Berkshire Swash", css: "'Berkshire Swash', sans-serif" },
  { id: "chewy", label: "Chewy", css: "'Chewy', sans-serif" },
  { id: "allura", label: "Allura", css: "'Allura', cursive" },
  { id: "kaushan-script", label: "Kaushan Script", css: "'Kaushan Script', cursive" },
  { id: "niconne", label: "Niconne", css: "'Niconne', sans-serif" },
  { id: "tangerine", label: "Tangerine", css: "'Tangerine', cursive" },
  { id: "shadows-into-light", label: "Shadows Into Light", css: "'Shadows Into Light', sans-serif" },
  { id: "knewave", label: "Knewave", css: "'Knewave', sans-serif" },
  { id: "mystery-quest", label: "Mystery Quest", css: "'Mystery Quest', sans-serif" },
  { id: "kranky", label: "Kranky", css: "'Kranky', sans-serif" },
  { id: "vast-shadow", label: "Vast Shadow", css: "'Vast Shadow', sans-serif" },
  { id: "frederickathe-great", label: "Frederickathe Great", css: "'Frederickathe Great', sans-serif" },
  { id: "akronim", label: "Akronim", css: "'Akronim', sans-serif" },
  { id: "bangers", label: "Bangers", css: "'Bangers', sans-serif" },
  { id: "sigmar-one", label: "Sigmar One", css: "'Sigmar One', sans-serif" },
  { id: "caesar-dressing", label: "Caesar Dressing", css: "'Caesar Dressing', sans-serif" },
  { id: "codystar", label: "Codystar", css: "'Codystar', sans-serif" },
  { id: "faster-one", label: "Faster One", css: "'Faster One', sans-serif" },
  { id: "frijole", label: "Frijole", css: "'Frijole', sans-serif" },
  { id: "monoton", label: "Monoton", css: "'Monoton', sans-serif" },
  { id: "ribeye-marrow", label: "Ribeye Marrow", css: "'Ribeye Marrow', sans-serif" },
  { id: "ewert", label: "Ewert", css: "'Ewert', sans-serif" },
  { id: "creepster", label: "Creepster", css: "'Creepster', sans-serif" },
  { id: "special-elite", label: "Special Elite", css: "'Special Elite', serif" },
  { id: "unifraktur-cook", label: "Unifraktur Cook", css: "'Unifraktur Cook', serif", supportsBold: true },
  { id: "rock-salt", label: "Rock Salt", css: "'Rock Salt', cursive" },
  { id: "staatliches", label: "Staatliches", css: "'Staatliches', sans-serif" },
  { id: "damion", label: "Damion", css: "'Damion', cursive" },
  { id: "modak", label: "Modak", css: "'Modak', sans-serif" },
  // Local family (not Google Fonts) — @font-face declared in global.css.
  { id: "cassandre-rm-titling", label: "Cassandre RM Titling", css: "'Cassandre RM Titling', serif" },
  { id: "cassandre-rm-medium", label: "Cassandre RM Medium", css: "'Cassandre RM Medium', serif" },
] as const;

export type CoverFontId = (typeof COVER_FONTS)[number]["id"];

/** Resolve a stored fontFamily id to its CSS font-family value, falling back to the default. */
export const resolveCoverFontCss = (fontFamily: string | null | undefined): string | undefined =>
  COVER_FONTS.find((f) => f.id === fontFamily)?.css;

/**
 * Per-layout default font — a render-time fallback only, never persisted.
 * Same rule as DEFAULT_COVER_LAYOUT_COLORS: an explicit Text > Police/Taille
 * pick always wins; with none, this layout's own default applies. Mirrors
 * packages/book-renderer/src/products/fonts.ts so the printed PDF matches.
 */
export const DEFAULT_COVER_LAYOUT_FONT: Record<string, { fontFamily: CoverFontId; fontSize?: string; fontWeight?: string; fontStyle?: "italic" }> = {
  // Text-only back-cover block (up to 20 lines) — a readable serif for
  // dedications/stories, not a display font.
  cover1text1: { fontFamily: "lora", fontSize: "md" },
  // Big single-statement centered title — the flagship romantic script.
  coverTitle: { fontFamily: "great-vibes", fontSize: "1.375" },
  cover1photo1text1: { fontFamily: "poiret-one", fontSize: "lg" },
  cover1photo1text2: { fontFamily: "quicksand", fontSize: "lg" },
  // A different flowing script from coverTitle's Great Vibes, so the two
  // romantic layouts don't look identical.
  cover1photo1textHeart: { fontFamily: "dancing-script", fontSize: "lg" },
  // Italic suits a gallery/museum-plaque caption under a framed photo.
  coverFramedPhoto: { fontFamily: "cormorant", fontSize: "1.5", fontStyle: "italic" },
  coverTitleTop: { fontFamily: "abril" },
  coverPhotoCaption: { fontFamily: "abril" },
  // Mirror-image poster layouts — same bold graphic sans on both so the pair
  // reads as one family.
  coverPhotoBandRight: { fontFamily: "righteous", fontSize: "md" },
  coverPhotoBandLeft: { fontFamily: "righteous", fontSize: "md" },
  // Sibling polaroid layouts share Montserrat for consistency; polaroid3's
  // distinct "caption in the mat" style gets its own playful script.
  coverPolaroid1: { fontFamily: "montserrat", fontSize: "md" },
  coverPolaroid2: { fontFamily: "montserrat", fontSize: "md" },
  coverPolaroid3: { fontFamily: "damion" },
  coverPhotoRounded: { fontFamily: "staatliches", fontSize: "md" },
  coverTitlePhotoRounded: { fontFamily: "staatliches", fontSize: "md" },
  // "3" (not a preset) = pxToTextScale(48) — the main cream-margin title's
  // own default size (Spreads.tsx's coverTextScale), matching the Font
  // tab's own px/scale convention so its Custom size slider shows "48".
  // fontFamily here is the MAIN text's default only — the secondary/spine
  // lines default to Cassandre RM Medium instead, fixed independently of
  // this (see Spreads.tsx's coverSecondaryFontFamily).
  coverPolaroid4: { fontFamily: "cassandre-rm-titling", fontSize: "3" },
};

/** Relative text-size presets, applied as a scale factor on top of the layout's base font size. */
export const TEXT_SIZES = [
  { id: "sm", label: "S", scale: 0.75 },
  { id: "md", label: "M", scale: 1 },
  { id: "lg", label: "L", scale: 1.3 },
  { id: "xl", label: "XL", scale: 1.6 },
] as const;

export type TextSizeId = (typeof TEXT_SIZES)[number]["id"];

/** Reference font size (px) representing a scale factor of 1 — used to expose the size slider in px. */
export const BASE_TEXT_SIZE_PX = 16;

/** Min/max/step bounds (in px) for the custom text-size slider. */
export const CUSTOM_TEXT_SIZE_PX_MIN = 8;
export const CUSTOM_TEXT_SIZE_PX_MAX = 48;
export const CUSTOM_TEXT_SIZE_PX_STEP = 1;

/** Convert a px font size to its scale factor (stored as the page's fontSize). */
export const pxToTextScale = (px: number): number => px / BASE_TEXT_SIZE_PX;

/** Convert a scale factor back to its px equivalent for display. */
export const textScaleToPx = (scale: number): number => Math.round(scale * BASE_TEXT_SIZE_PX);

/**
 * Resolve a stored fontSize value to its scale factor.
 * Accepts either a preset id (e.g. "lg") or a custom numeric scale stored as
 * a string (e.g. "1.45"), falling back to 1 (medium/default).
 */
export const resolveTextSizeScale = (fontSize: string | null | undefined): number => {
  const preset = TEXT_SIZES.find((s) => s.id === fontSize);
  if (preset) return preset.scale;
  const numeric = fontSize ? Number(fontSize) : NaN;
  return Number.isFinite(numeric) ? numeric : 1;
};

/** Curated colour palette for text and background colour pickers. */
export const TEXT_COLORS = [
  "#141414", "#313131", "#FFFFFF", "#FCF6ED",
  "#7FB496", "#9FD8B4", "#B7D3EC", "#F7C9D2",
  "#FBE3A0", "#F6B0A2", "#B6E6C8", "#ECE2CE",
] as const;

/** Bold "flat colours" palette for cover backgrounds — all within CMYK gamut. */
export const FLAT_BACKGROUND_COLORS = [
  "#98B8D0", "#283858", "#1C305B", "#84A880",
  "#388078", "#F5E0DC", "#C88888", "#A05868",
  "#B4A8D0", "#501830", "#C07858", "#904038",
  "#F0D060",
] as const;

/** Default background colour for the "coverPhotoCenterText" title overlay. */
export const DEFAULT_TEXT_OVERLAY_COLOR = "rgba(255, 255, 255, 0.8)";

/** Bounds (in cqw units) for the title overlay's padding slider ("coverPhotoCenterText" layout). */
export const TEXT_OVERLAY_PADDING_MIN = 0;
export const TEXT_OVERLAY_PADDING_MAX = 6;
export const TEXT_OVERLAY_PADDING_STEP = 0.2;
export const DEFAULT_TEXT_OVERLAY_PADDING = 1.6;

/** Resolve a stored overlay padding value (cqw) to a number, falling back to the default. */
export const resolveTextOverlayPadding = (value: string | null | undefined): number => {
  const numeric = value ? Number(value) : NaN;
  return Number.isFinite(numeric) ? numeric : DEFAULT_TEXT_OVERLAY_PADDING;
};

/** Bounds (percent) for the title overlay's opacity slider ("coverPhotoCenterText" layout). */
export const TEXT_OVERLAY_OPACITY_MIN = 0;
export const TEXT_OVERLAY_OPACITY_MAX = 100;
export const TEXT_OVERLAY_OPACITY_STEP = 5;
export const DEFAULT_TEXT_OVERLAY_OPACITY = 80;

/** Resolve a stored overlay opacity value (0-100) to a number, falling back to the default. */
export const resolveTextOverlayOpacity = (value: string | null | undefined): number => {
  const numeric = value ? Number(value) : NaN;
  return Number.isFinite(numeric) ? numeric : DEFAULT_TEXT_OVERLAY_OPACITY;
};

/**
 * Bounds (percent of the cover/page width) for the overlay box's width
 * slider. 100 means the box spans the full width of the cover (no space left
 * on either side); values below that make the box narrower, staying centred
 * on the text's horizontal centre. When unset, the box matches the text's
 * own width (the `fallback` passed to `resolveTextOverlayWidth`).
 */
export const TEXT_OVERLAY_WIDTH_MIN = 10;
export const TEXT_OVERLAY_WIDTH_MAX = 100;
export const TEXT_OVERLAY_WIDTH_STEP = 5;

/** Resolve a stored overlay width value (percent of the cover width) to a number, falling back to `fallback` (typically the text's own width) when unset. */
export const resolveTextOverlayWidth = (value: string | null | undefined, fallback: number): number => {
  const numeric = value ? Number(value) : NaN;
  return Number.isFinite(numeric) ? numeric : fallback;
};

const hexToRgb = (hex: string): [number, number, number] | null => {
  const match = hex.replace("#", "").match(/^([0-9a-f]{6})$/i);
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** CSS `text-shadow` applied to page text when the user enables the "Shadow" toggle. */
export const TEXT_SHADOW_CSS = "0 2px 6px rgba(0, 0, 0, 0.35)";

/** Lightens a hex colour by blending it toward white (amount in [0, 1]). Falls back to translucent white if `color` isn't a plain hex string. */
export const lightenColor = (color: string, amount = 0.3): string => {
  const rgb = hexToRgb(color);
  if (!rgb) return "rgba(255, 255, 255, 0.5)";
  const [r, g, b] = rgb.map((c) => Math.round(c + (255 - c) * amount));
  return `rgb(${r}, ${g}, ${b})`;
};

/** Resolve the title overlay's background colour, applying the opacity slider to the chosen colour (or white by default). */
export const resolveTextOverlayBackground = (
  color: string | null | undefined,
  opacity: string | null | undefined,
): string => {
  if (color === "transparent") return "transparent";
  const alpha = resolveTextOverlayOpacity(opacity) / 100;
  const rgb = color ? hexToRgb(color) : [255, 255, 255];
  if (!rgb) return color as string;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
};
