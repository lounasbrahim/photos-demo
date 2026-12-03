import { getInitialCropFromCroppedAreaPercentages } from "react-easy-crop";
import type { CropInfo, PhotoForRender } from "./types";

export type PhotoResolutionLevel = "ok" | "low" | "critical";

/**
 * Pixel dimensions actually available to fill a slot once a crop/zoom is
 * applied — the crop rect's width/height (percent of the original photo)
 * is how much of the source resolution is left in each axis, so a 50% crop
 * (2x zoom) halves the effective pixels feeding that slot even though the
 * original photo file is untouched. Defaults to the full photo when there's
 * no crop (or an unzoomed one, width/height 100).
 */
export const getEffectivePhotoDimensions = (
  photoWidth: number,
  photoHeight: number,
  cropInfo?: Pick<CropInfo, "width" | "height"> | null,
): { width: number; height: number } => ({
  width: photoWidth * ((cropInfo?.width ?? 100) / 100),
  height: photoHeight * ((cropInfo?.height ?? 100) / 100),
});

/**
 * Computes the effective print resolution of a photo in a given slot.
 * With object-fit:cover the constraining dimension determines the effective DPI.
 * - "critical": effective DPI < 100 — will be visibly blurry
 * - "low":      effective DPI < 150 — may appear soft at full print size
 * - "ok":       effective DPI >= 150
 */
export const getPhotoResolutionLevel = (
  photoWidth: number,
  photoHeight: number,
  slotWidthMm: number,
  slotHeightMm: number,
): PhotoResolutionLevel => {
  if (!photoWidth || !photoHeight) return "ok";
  const isBelowDpi = (dpi: number) => {
    const slotWpx = (slotWidthMm / 25.4) * dpi;
    const slotHpx = (slotHeightMm / 25.4) * dpi;
    return Math.max(slotWpx / photoWidth, slotHpx / photoHeight) > 1;
  };
  if (isBelowDpi(100)) return "critical";
  if (isBelowDpi(150)) return "low";
  return "ok";
};

/**
 * Compute a centre crop to fit a given aspect ratio.
 * Returns percentages 0–100 (same format as v1's cropPhoto utility).
 */
export const cropImage = (
  width: number,
  height: number,
  cropAspect: number,
): CropInfo => {
  const photoAspect = width / height;

  if (photoAspect < cropAspect) {
    const croppedHeight = width / cropAspect;
    return {
      top: ((height - croppedHeight) / 2 / height) * 100,
      left: 0,
      width: 100,
      height: (croppedHeight / height) * 100,
    };
  } else {
    const croppedWidth = cropAspect * height;
    return {
      top: 0,
      left: ((width - croppedWidth) / 2 / width) * 100,
      width: (croppedWidth / width) * 100,
      height: 100,
    };
  }
};

export const cropPhoto = (
  photo: Pick<PhotoForRender, "id" | "metadata">,
  cropAspect: number,
): CropInfo => {
  const { width, height } = photo.metadata;
  if (!width || !height) {
    throw new Error(`Photo "${photo.id}" has no dimensions`);
  }
  return cropImage(width, height, cropAspect);
};

/**
 * Reproduces BookEditorCropDialog's own live Cropper rendering
 * (`translate(x,y) rotate(deg) scale(zoom) scaleX(flip)` applied to the
 * full natural-size photo, viewed through a fixed-aspect-ratio "window")
 * with plain CSS percentages instead of react-easy-crop's own real-pixel
 * measurements — so every *other* place a saved crop gets drawn
 * (CroppedPhotoInBook, wherever it's rendered) can stay fully responsive
 * (no ResizeObserver/ref needed) while still correctly handling
 * `rotation`/`flipped`. Direct port of PrintUnit.utils.ts's own
 * computeRotatedCropTransform — duplicated rather than cross-imported
 * (PrintBook doesn't reach into PrintUnit's own folder, same call already
 * made for FilterCirclesIcon) — see that copy's doc comment for the full
 * derivation, condensed here:
 *
 * A plain background-image sized/positioned straight from the saved
 * rectangle (no rotation transform of its own) looks squashed for a
 * rotated crop: rotating a fixed-shape crop window necessarily swaps that
 * rectangle's own aspect ratio once it's re-expressed in the original
 * image's coordinate space, so pasting its pixels into a fixed, unswapped
 * container stretches them instead of actually looking rotated. This
 * reconstructs react-easy-crop's own `{crop, zoom}` state instead (via its
 * own exported `getInitialCropFromCroppedAreaPercentages`, the exact
 * inverse of the math it saves *with*) and replays its own transform
 * formula on a full natural-size <img>, which handles rotation correctly
 * by construction.
 *
 * The `mediaSize`/`cropSize` pair that function expects is normally *real
 * measured pixels* of whatever the crop dialog's own container happened to
 * be — but the whole system is provably scale-invariant (scaling mediaSize
 * by any factor k, holding cropSize fixed, leaves crop.x and the effective
 * rendered size mediaSize.width*zoom unchanged, since k cancels out of
 * every term), so any consistent choice works: this uses the photo's own
 * natural pixel dimensions for mediaSize and {cardRatio, 1} for cropSize,
 * and expresses every output as a ratio (not px) so it renders correctly
 * at any actual container size.
 */
export function computeRotatedCropTransform(
  cropInfo: CropInfo,
  naturalWidth: number,
  naturalHeight: number,
  cardRatio: number,
): {
  /** CSS width/height of the <img>, as a % of its positioned-absolute
   * container (itself expected to be aspect-ratio: cardRatio, position:
   * relative, overflow: hidden). */
  widthPercent: number;
  heightPercent: number;
  /** The second `translate()` in the transform chain — a % of the <img>
   * element's *own* box (CSS's own resolution rule for percentage
   * translate), not of the container. */
  shiftXPercent: number;
  shiftYPercent: number;
  zoom: number;
  rotation: number;
} {
  const rotation = cropInfo.rotation ?? 0;
  // Arbitrary but internally consistent — see the doc comment above for
  // why the absolute scale of either doesn't matter, only their ratio.
  const cropSize = { width: cardRatio, height: 1 };
  const mediaSize = { width: naturalWidth, height: naturalHeight, naturalWidth, naturalHeight };
  const { crop, zoom } = getInitialCropFromCroppedAreaPercentages(
    { x: cropInfo.left, y: cropInfo.top, width: cropInfo.width, height: cropInfo.height },
    mediaSize,
    rotation,
    cropSize,
    0.0001,
    1000000,
  );
  return {
    widthPercent: (mediaSize.width / cropSize.width) * 100,
    heightPercent: (mediaSize.height / cropSize.height) * 100,
    shiftXPercent: (crop.x / mediaSize.width) * 100,
    shiftYPercent: (crop.y / mediaSize.height) * 100,
    zoom,
    rotation,
  };
}
