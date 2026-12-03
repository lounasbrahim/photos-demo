import { getInitialCropFromCroppedAreaPercentages } from "react-easy-crop";
import { PREFIX, PHOTO_MIN_LONG, PHOTO_MIN_SHORT, POLAROID_PAD_BOTTOM } from "./PrintUnit.const";

/** Storage key namespaced by order/album id. */
export const printUnitKey = (uniqueId: string, key: string) =>
  `${PREFIX}.${uniqueId}.${key}`;

/** Target print resolution — derived from the app's existing 10×15 minimums
 * (800px / 100mm and 1200px / 150mm both work out to ~203 DPI), so every
 * other format's minimum scales from the same quality bar instead of a
 * separately-chosen number. */
const MIN_DPI = 203;
const MM_PER_INCH = 25.4;

/** Minimum (short, long) side in pixels for a sharp print at widthMm ×
 * heightMm — e.g. a 20×30 enlargement needs far more pixels than a 10×15
 * for the same DPI, so this can't be a single fixed threshold. */
export const minPixelsForPrint = (widthMm: number, heightMm: number) => {
  const short = Math.round((Math.min(widthMm, heightMm) / MM_PER_INCH) * MIN_DPI);
  const long = Math.round((Math.max(widthMm, heightMm) / MM_PER_INCH) * MIN_DPI);
  return { short, long };
};

/** Returns true if the photo has sufficient resolution to print sharp at
 * the given minimum (short, long) side thresholds — defaults to the
 * 10×15 minimums for callers that don't yet know which product is active. */
export const isPhotoPrintable = (
  photo: { width?: number | null; height?: number | null },
  minShort: number = PHOTO_MIN_SHORT,
  minLong: number = PHOTO_MIN_LONG,
) => {
  if (!photo.width || !photo.height) return false;
  const short = Math.min(photo.width, photo.height);
  const long = Math.max(photo.width, photo.height);
  return short >= minShort && long >= minLong;
};

export type PrintCropInfo = {
  top: number;
  left: number;
  width: number;
  height: number;
  /** Degrees, set from PrintUnitCropDialog's own rotate-left/rotate-right
   * buttons (±90 per press) — never set by calcDefaultCrop below (the
   * automatic centre-crop has no rotation concept), so undefined and 0
   * both mean "not rotated". */
  rotation?: number;
  /** Horizontal mirror, set from PrintUnitCropDialog's own flip button —
   * never set by calcDefaultCrop below, so undefined and false both mean
   * "not flipped". */
  flipped?: boolean;
  /** react-easy-crop's own zoom factor at save time, set from
   * PrintUnitCropDialog's zoom buttons/slider — never set by
   * calcDefaultCrop below, so undefined means "not zoomed" (1). Purely a
   * dialog-UI concern: the actual saved crop rectangle (top/left/width/
   * height) is what every *other* renderer (PrintItemCard,
   * PrintFrameVisual) draws from, so this is only read back by
   * PrintUnitCropDialog itself, to reopen at the same zoom level instead
   * of resetting to 1 (MIN_ZOOM) — which used to visibly mismatch the
   * restored crop rectangle until the user touched the zoom control
   * again. */
  zoom?: number;
};

/**
 * Centre-crop a photo (naturalWidth × naturalHeight) to `target`, the
 * actual crop *window*'s ratio — already oriented for this specific photo
 * and already adjusted for whatever border/mat/caption band the item's
 * layoutType applies (computeCropWindowRatio), not the product's raw
 * portrait-convention ratio. This used to take that raw ratio and invert
 * it internally for a landscape photo — before this had a single caller
 * (PrintUnitEditorPage.tsx's handleSubmit, the automatic fallback crop for
 * a photo the user never opened the crop dialog for), passing the plain
 * `isSquare ? 1 : aspectRatio` there silently baked every *never-manually-
 * cropped* bordered/polaroid print's default crop rectangle to the wrong
 * window shape: confirmed live, a photo added straight to a thick-border
 * or polaroid layout and never touched in the crop dialog printed a
 * visibly different crop than the web preview showed, purely because this
 * one fallback path was still computing its target against the un-
 * adjusted ratio while every actual renderer (PrintItemCard,
 * PrintFrameVisual, the crop dialog itself, and the server's own
 * printGeometry.ts) had already moved to the adjusted one.
 */
export function calcDefaultCrop(
  naturalWidth: number,
  naturalHeight: number,
  target: number,
): PrintCropInfo {
  const photoAspect = naturalWidth / naturalHeight;

  if (photoAspect < target) {
    const cropHeight = naturalWidth / target;
    return {
      top: ((naturalHeight - cropHeight) / 2 / naturalHeight) * 100,
      left: 0,
      width: 100,
      height: (cropHeight / naturalHeight) * 100,
    };
  }
  const cropWidth = target * naturalHeight;
  return {
    top: 0,
    left: ((naturalWidth - cropWidth) / 2 / naturalWidth) * 100,
    width: (cropWidth / naturalWidth) * 100,
    height: 100,
  };
}

/**
 * The actual photo *window*'s ratio once a border/mat eats inward from the
 * declared format's own fixed footprint — PrintItemCard/PrintFrameVisual
 * (PrintUnitEditorPage.tsx) and the server's computePrintGeometry
 * (apps/server/src/render/printGeometry.ts) each compute this same value
 * inline; this is the copy PrintUnitCropDialog's own `printRatio` prop
 * needs too, since react-easy-crop's `initialCroppedAreaPercentages` is
 * only meaningful relative to the *exact* crop window shape that was
 * active when it was saved. Passing the plain, un-adjusted product ratio
 * there instead (as this used to) meant a saved crop got interpreted
 * against a *different* window shape in the dialog than everywhere else
 * it's drawn — confirmed live: a bordered/polaroid crop opened in the
 * dialog framed a visibly different region of the photo than the actual
 * card (and the server's own MinIO render) showed for that same saved
 * crop, even though dialog edits still round-tripped correctly among
 * themselves (only the *initial* framing was wrong, since a fresh Apply
 * re-saves croppedAreaPercentages relative to the dialog's own window).
 *
 * `widthMm`/`heightMm` — the product's own declared physical size, portrait
 * convention (same as usePrintUnitProduct). `isSquare`/`naturalWidth`/
 * `naturalHeight` — the same orientation inputs PrintItemCard's own
 * isPhotoLandscape uses. `borderWidthMm` — 0 is fine for a layout type
 * that ignores it (hasBorder/isPolaroid both check layoutType first).
 */
export function computeCropWindowRatio(
  layoutType: string,
  widthMm: number,
  heightMm: number,
  isSquare: boolean,
  naturalWidth: number,
  naturalHeight: number,
  borderWidthMm: number,
): number {
  const isPhotoLandscape = naturalWidth > naturalHeight;
  const photoRatio = isSquare ? 1 : isPhotoLandscape ? 1 / (widthMm / heightMm) : widthMm / heightMm;
  const orientedWidthMm = isSquare ? widthMm : isPhotoLandscape ? heightMm : widthMm;
  const orientedHeightMm = isSquare ? heightMm : isPhotoLandscape ? widthMm : heightMm;

  const hasBorder =
    layoutType === "photo_border" ||
    layoutType === "photo_color_border" ||
    layoutType === "photo_half_color_border";
  const isPolaroid = layoutType === "polaroid" || layoutType === "polaroid_border";

  if (hasBorder) {
    const padMm = Math.max(2, borderWidthMm);
    return (orientedWidthMm - 2 * padMm) / (orientedHeightMm - 2 * padMm);
  }
  if (isPolaroid) {
    const padSideMm = layoutType === "polaroid_border" ? Math.max(2, borderWidthMm) : 0;
    return (
      (orientedWidthMm - 2 * padSideMm) / ((1 - POLAROID_PAD_BOTTOM / 100) * orientedHeightMm - padSideMm)
    );
  }
  return photoRatio;
}

/**
 * Reproduces PrintUnitCropDialog's own live Cropper rendering
 * (`translate(x,y) rotate(deg) scale(zoom) scaleX(flip)` applied to the
 * full natural-size photo, viewed through a fixed-aspect-ratio "window")
 * with plain CSS percentages instead of react-easy-crop's own real-pixel
 * measurements — so every *other* place a saved crop gets drawn
 * (PrintItemCard, PrintFrameVisual, PrintUnitFilterDialog's own preview)
 * can stay fully responsive (no ResizeObserver/ref needed) while still
 * correctly handling `rotation`.
 *
 * A previous version of this (unrotateCropRect) tried to pre-slice the
 * saved rectangle back into the original image's coordinate space and
 * render it with plain background-size/position, no rotation transform at
 * all — for 90°/270° that rectangle's own aspect ratio comes out swapped
 * (rotating a fixed-shape crop window necessarily does that), so pasting
 * its pixels straight into a fixed, unswapped-aspect-ratio container
 * squashed/stretched them instead of actually looking rotated. There's no
 * way to fix that without an actual visual rotation somewhere — so this
 * reconstructs react-easy-crop's own `{crop, zoom}` state instead (via its
 * own exported `getInitialCropFromCroppedAreaPercentages`, the exact
 * inverse of the math it saves *with*) and replays its own transform
 * formula on a full natural-size <img>, which handles rotation correctly
 * by construction — the image really does rotate, nothing gets stretched.
 *
 * The one wrinkle: that function's `crop`/`zoom` output is calibrated
 * against a `mediaSize`/`cropSize` pair — normally *real measured pixels*
 * of whatever the crop dialog's own container happened to be — but the
 * whole system is provably scale-invariant (verified by hand: scaling
 * mediaSize by any factor k, holding cropSize fixed, leaves crop.x and
 * the effective rendered size mediaSize.width*zoom unchanged, since the k
 * cancels out of every term). That means *any* consistent choice works —
 * this uses the photo's own natural pixel dimensions for mediaSize and
 * {cardRatio, 1} for cropSize (cardRatio: same orientation-aware
 * print-format ratio PrintItemCard/PrintFrameVisual already compute) —
 * and every output gets expressed as a plain ratio (not px), so the
 * result renders correctly at any actual container size.
 */
export function computeRotatedCropTransform(
  cropInfo: PrintCropInfo,
  naturalWidth: number,
  naturalHeight: number,
  cardRatio: number,
): {
  /** CSS width/height of the <img>, as a % of its positioned-absolute
   * container (itself expected to be aspect-ratio: cardRatio, position:
   * relative, overflow: hidden — see the render sites for the exact
   * markup this pairs with). */
  widthPercent: number;
  heightPercent: number;
  /** The second `translate()` in the transform chain below — a % of the
   * <img> element's *own* box (CSS's own resolution rule for percentage
   * translate), not of the container; deliberately pre-converted to that
   * so the caller can drop it straight into a transform string. */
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
