import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, AnimatePresence } from "framer-motion";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";
import {
  Check,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  CircleCheckBig,
  CircleAlert,
  TriangleAlert,
} from "lucide-react";
import { classNames } from "@hubside/ui";
import { trpc } from "@/locales/lib/trpc";
import { SectionLoader } from "@/components/atoms";
import type { PrintCropInfo } from "../PrintUnit.utils";
import { FilterCirclesIcon } from "./FilterCirclesIcon";

import styles from "./PrintUnitCropDialog.module.css";

// Slide-in for the photo itself when walking prev/next — direction 0
// (dialog opening fresh, not a prev/next switch) skips the animation
// entirely (initial={false} below) rather than resolving to a no-op
// transition, since there's no whole-dialog animation to keep in lockstep
// with anymore (only .cropArea's own image slides — see the .tsx below).
// x only (no scale): Cropper measures its own container's
// getBoundingClientRect on mount, and a scale transform still mid-
// animation at that point would hand it a shrunk rect (same class of bug
// as the zoom-restore issue elsewhere in this component); a translateX
// doesn't change the measured width/height, only position, so it's safe.
const PHOTO_SLIDE_TRANSITION = { type: "spring", damping: 30, stiffness: 320, mass: 0.8 } as const;

const ZOOM_STEP = 0.05;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

// Quality meter thresholds, expressed as a ratio against minPixels (itself
// "pixels needed for a sharp print at MIN_DPI=203" — see PrintUnit.utils.ts)
// rather than a second absolute DPI number, so this stays in lockstep with
// whatever MIN_DPI is defined as there without duplicating it. ratio 1.0 is
// exactly that floor (below it is PrintItemCard's own isQualityDegraded
// warning territory — every curated photo still prints regardless, low-
// resolution ones just start already below this floor instead of being
// excluded); OPTIMAL_RATIO corresponds to 300 DPI, the standard "no
// visible pixelation" print benchmark; BAR_FLOOR_RATIO is where the bar
// reads 0% (~half the minimum), for however far under the floor a photo
// (original or heavily-zoomed crop) ends up.
const OPTIMAL_DPI = 300;
const MIN_DPI = 203;
const OPTIMAL_RATIO = OPTIMAL_DPI / MIN_DPI;
const BAR_FLOOR_RATIO = 0.5;

type Props = {
  photoId: string;
  /** The actual crop *window*'s ratio — already oriented for this specific
   * photo (landscape vs portrait) AND already shrunk for whatever border/
   * mat the item's layoutType applies, via PrintUnit.utils.ts's own
   * computeCropWindowRatio. Not the plain product ratio (that's
   * calcDefaultCrop's own convention, used only for the very first
   * automatic crop, before a border/layout choice exists yet to adjust
   * for) — passing that here instead used to frame a visibly different
   * region of the photo in this dialog than the actual saved crop shows
   * everywhere else it's drawn (the grid card, the mobile zoom preview,
   * and the server's own MinIO render), since react-easy-crop's saved
   * croppedAreaPercentages only mean what they meant relative to the
   * *exact* window shape active when Apply was last pressed. */
  printRatio: number;
  naturalWidth: number;
  naturalHeight: number;
  /** Minimum (short, long) side in pixels for a sharp print at this
   * product's own dimensions, at PrintUnit.utils.ts's MIN_DPI (203) — the
   * exact same floor isPhotoPrintable checks (PrintUnitEditorPage's own
   * quality-warning badge, not a hard exclusion), reused here as the
   * Acceptable/Dégradée boundary for the live quality meter below (see
   * qualityInfo). */
  minPixels: { short: number; long: number };
  initialCropInfo: PrintCropInfo | null;
  /** null hides the button — there's nothing in that direction (same
   * "no button at either end" convention as AlbumPhotoViewerPage's own
   * prevPhoto/nextPhoto), rather than a disabled one. */
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  /** Which way onPrev/onNext last walked the grid — 0 when this mount
   * isn't a prev/next switch (a fresh open), which the slide transition
   * reads as "no movement" (see DIALOG_VARIANTS). */
  direction: 1 | -1 | 0;
  /** Opens PrintUnitFilterDialog for the same photo and closes this one —
   * not stacked on top (used to leave both mounted so closing filter
   * landed back here, but that left the Cropper unresponsive once
   * revealed again). Closing the filter dialog lands on the main grid. */
  onOpenFilter: () => void;
  /** Removes this print item entirely (same action as the qty pill's own
   * trash icon at quantity 1) and closes the dialog — for dropping a photo
   * without leaving the crop dialog to find its card first. */
  onDelete: () => void;
  onSave: (cropInfo: PrintCropInfo) => void;
  onCancel: () => void;
  /** Guest mode's pre-resolved signed URL (parent's own guestPhotoUrlsById,
   * sourced from orders.getSharedSignedUrl) — replaces this dialog's own
   * protectedProcedure photos.getSignedUrl query, which a guest session
   * could never call. */
  photoUrl?: string;
};

/**
 * Manual crop fine-tuning for a single print — reintroduced after the
 * unified editor's own automatic centre-crop, at the same aspect ratio
 * that default already used. Same recipe (react-easy-crop, pointer-
 * capture-free zoom buttons) as the old PrintUnitCheckPage's own dialog,
 * just reached from a print card's hover overlay instead of a dedicated
 * step.
 */
export const PrintUnitCropDialog = ({
  photoId,
  printRatio,
  naturalWidth,
  naturalHeight,
  minPixels,
  initialCropInfo,
  onPrev,
  onNext,
  direction,
  onOpenFilter,
  onDelete,
  onSave,
  onCancel,
  photoUrl,
}: Props) => {
  const { t } = useTranslation(["common", "print"]);
  const { data: fetchedData } = trpc.photos.getSignedUrl.useQuery(
    { photoId, size: "large" },
    { enabled: !photoUrl },
  );
  const data = photoUrl ? { url: photoUrl } : fetchedData;
  // Same breakpoint the subtitle's own desktop-only media query already
  // uses — on mobile the quality meter moves off bottomControls entirely
  // (which has no room for it there) and becomes just an icon, right on
  // the crop area itself, expanding to the full strip on tap.
  const isMobile = useMedia("(max-width: 1023px)");
  const [showQualityDetails, setShowQualityDetails] = useState(false);

  // No isLandscape swap here — printRatio (computeCropWindowRatio) is
  // already oriented for this exact photo, unlike calcDefaultCrop's own
  // raw product ratio (see this prop's own doc comment above).
  const aspect = printRatio;

  const [crop, setCrop] = useState({ x: 0, y: 0 });
  // Restored from the saved crop, not hardcoded to MIN_ZOOM — reopening
  // used to always reset the zoom control back to 1 regardless of what it
  // was saved at, visibly mismatching the crop rectangle react-easy-crop
  // *does* correctly restore (via initialCroppedAreaPercentages below)
  // until the user touched zoom again themselves.
  const [zoom, setZoom] = useState(initialCropInfo?.zoom ?? 1);
  // react-easy-crop's own mount-time restore (from
  // initialCroppedAreaPercentages below) reports its *own* back-computed
  // zoom for that rectangle via onZoomChange right after mount — and its
  // math doesn't always round-trip exactly (confirmed live: saving at
  // zoom 4 for a 25%-wide crop, e.g., its own restore recomputes 3, not
  // 4 — off by one full zoom-in step for reasons internal to the
  // library), silently overwriting the zoom this component just restored
  // above with a slightly-off value milliseconds later. Re-asserting the
  // *saved* zoom one tick after mount — deliberately after, not instead
  // of, accepting that first onZoomChange call, so it still wins the
  // "last write" over it — trusts what was actually confirmed at Apply
  // time (this dialog's own +/-/slider, and the library's own zoom prop,
  // were the same single value then) over the library's own imprecise
  // reverse-engineering of it from the saved rectangle alone.
  const savedZoomRef = useRef(initialCropInfo?.zoom);
  useEffect(() => {
    const savedZoom = savedZoomRef.current;
    if (savedZoom === undefined) return;
    const id = setTimeout(() => setZoom(savedZoom), 0);
    return () => clearTimeout(id);
  }, []);
  // Quarter turns, via the two rotate buttons — Cropper's own native
  // rotation prop (not a `transform` override, unlike the mirror trick
  // flip would have needed), so its crop-area math already accounts for
  // it correctly.
  const [rotation, setRotation] = useState(initialCropInfo?.rotation ?? 0);
  const rotateBy = (deltaDeg: number) => setRotation((r) => (r + deltaDeg + 360) % 360);
  // Horizontal mirror — Cropper's `rotation` prop still drives its own
  // crop-area math (it reads that directly, not the rendered transform),
  // so overriding `transform` just for the visual render is safe here:
  // this reproduces its own default (translate/rotate/scale) with a
  // scaleX tacked on, rather than replacing rotation-awareness entirely.
  const [flipped, setFlipped] = useState(initialCropInfo?.flipped ?? false);

  const initialCroppedAreaPercentages = useMemo<Area | undefined>(() => {
    if (!initialCropInfo) return undefined;
    return {
      x: initialCropInfo.left,
      y: initialCropInfo.top,
      width: initialCropInfo.width,
      height: initialCropInfo.height,
    };
  }, []);

  // react-easy-crop's onCropComplete fires with TWO different-unit shapes
  // (percentages, then pixels) — only percentages is kept. It's what
  // actually gets saved (calcDefaultCrop's own automatic crop already uses
  // that same 0-100 convention, and initialCroppedAreaPercentages below
  // expects it back in that form to restore correctly) — saving the pixel
  // value instead used to silently produce a nonsensical restore, a bug
  // fixed separately from this. The *pixels* argument is deliberately
  // never used, quality meter included (see qualityInfo below) — it's
  // measured off the loaded "large" signed-URL image's own resolution,
  // not the true original, so a display copy resized smaller than the
  // source under-reports quality for a photo that would actually print
  // fine at its real resolution.
  const [croppedAreaPercentages, setCroppedAreaPercentages] = useState<Area | null>(null);
  const handleCropComplete = useCallback((percentages: Area) => {
    setCroppedAreaPercentages(percentages);
  }, []);

  // Live print-quality meter — react-easy-crop already re-emits
  // onCropComplete on every zoom/rotation change, not just on drag
  // release, so this recomputes on its own as the user zooms in past what
  // the source photo can actually support at this crop size. Pixel size
  // is derived from the percentage crop against naturalWidth/Height (the
  // *true* original resolution, passed in as props — see this component's
  // own doc comment on croppedAreaPercentages above for why not react-
  // easy-crop's own croppedAreaPixels) rather than pixels react-easy-crop
  // itself would report.
  const qualityInfo = useMemo(() => {
    if (!croppedAreaPercentages) return null;
    const croppedWidthPx = naturalWidth * (croppedAreaPercentages.width / 100);
    const croppedHeightPx = naturalHeight * (croppedAreaPercentages.height / 100);
    const shortPx = Math.min(croppedWidthPx, croppedHeightPx);
    const ratio = shortPx / minPixels.short;
    const tier: "optimal" | "acceptable" | "degraded" =
      ratio >= OPTIMAL_RATIO ? "optimal" : ratio >= 1 ? "acceptable" : "degraded";
    const fillPercent = Math.round(
      Math.min(100, Math.max(0, ((ratio - BAR_FLOOR_RATIO) / (OPTIMAL_RATIO - BAR_FLOOR_RATIO)) * 100)),
    );
    return { tier, fillPercent };
  }, [croppedAreaPercentages, naturalWidth, naturalHeight, minPixels]);

  // subtitle only actually renders on desktop (see .qualityStripSubtitle's
  // own media query) — the strip stays compact on mobile.
  const qualityCopy: Record<"optimal" | "acceptable" | "degraded", { title: string; subtitle: string }> = {
    optimal: {
      title: t("print:crop.quality_optimal_title", "Qualité à l'impression : Optimale"),
      subtitle: t("print:crop.quality_optimal_subtitle", "Imprimez en toute sécurité"),
    },
    acceptable: {
      title: t("print:crop.quality_acceptable_title", "Qualité à l'impression : Acceptable"),
      subtitle: t("print:crop.quality_acceptable_subtitle", "La qualité peut encore être améliorée"),
    },
    degraded: {
      title: t("print:crop.quality_degraded_title", "Qualité à l'impression : Dégradée"),
      subtitle: t("print:crop.quality_degraded_subtitle", "Le rendu peut être flou ou pixellisé"),
    },
  };

  const QualityIcon = { optimal: CircleCheckBig, acceptable: CircleAlert, degraded: TriangleAlert };
  const QualityIconComp = qualityInfo ? QualityIcon[qualityInfo.tier] : null;

  const handleSave = () => {
    if (!croppedAreaPercentages) return;
    onSave({
      top: croppedAreaPercentages.y,
      left: croppedAreaPercentages.x,
      width: croppedAreaPercentages.width,
      height: croppedAreaPercentages.height,
      rotation,
      flipped,
      zoom,
    });
  };

  return (
    // gb-force-light — same reasoning as the book editor's own use of this
    // class (PageEditorScreen etc.): a print-editing tool stays true-to-
    // print regardless of the app's own light/dark theme, so every --gb-*
    // token used below (including the quality strip's warning/success
    // pair) resolves to its light-mode value deterministically instead of
    // silently flipping under system dark mode.
    <div className={classNames("gb-force-light", styles.overlay)}>
      {/* Desktop keeps the original floating close/apply buttons; mobile
          uses the bottom Cancel/Apply row instead (see .actionsRow below) —
          not enough room up top there without crowding the crop area. */}
      {!isMobile && (
        <>
          <button className={styles.closeBtn} onClick={onCancel} aria-label={t("common:cancel", "Cancel")}>
            <X size={18} />
          </button>
          <button className={styles.validateBtn} onClick={handleSave} disabled={!croppedAreaPercentages}>
            <Check size={18} strokeWidth={3} />
            {t("print:crop.validate_crop_short", "Apply")}
          </button>
        </>
      )}

      <div className={styles.cropArea}>
        {onPrev && (
          <button
            type="button"
            className={classNames(styles.navBtn, styles.prevBtn)}
            onClick={onPrev}
            aria-label={t("print:crop.prev_photo", "Previous photo")}
          >
            <ChevronLeft size={26} />
          </button>
        )}
        {onNext && (
          <button
            type="button"
            className={classNames(styles.navBtn, styles.nextBtn)}
            onClick={onNext}
            aria-label={t("print:crop.next_photo", "Next photo")}
          >
            <ChevronRight size={26} />
          </button>
        )}
        {isMobile && qualityInfo && QualityIconComp && (
          <motion.button
            layout
            initial={false}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            type="button"
            className={classNames(
              showQualityDetails ? styles.qualityStrip : styles.qualityIconBtn,
              showQualityDetails && styles.qualityStripMobile,
              styles[`qualityStrip_${qualityInfo.tier}`],
            )}
            onClick={() => setShowQualityDetails((v) => !v)}
            aria-expanded={showQualityDetails}
            aria-label={qualityCopy[qualityInfo.tier].title}
            style={{ "--fill-percent": `${qualityInfo.fillPercent}%` } as React.CSSProperties}
          >
            <motion.div layout="position" style={{ display: "flex", alignItems: "center" }}>
              <QualityIconComp size={showQualityDetails ? 16 : 18} className={styles.qualityStripIcon} />
            </motion.div>
            <AnimatePresence>
              {showQualityDetails && (
                <motion.div
                  className={styles.qualityStripText}
                  initial={{ opacity: 0, filter: "blur(4px)" }}
                  animate={{ opacity: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, filter: "blur(4px)", position: "absolute" }}
                  transition={{ duration: 0.2 }}
                  style={{ marginLeft: 10 }}
                >
                  <span className={styles.qualityStripLabel}>{qualityCopy[qualityInfo.tier].title}</span>
                  <span className={styles.qualityIconBtnSubtitle}>{qualityCopy[qualityInfo.tier].subtitle}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.button>
        )}
        {data?.url ? (
          // Only the photo itself slides on prev/next — not the surrounding
          // chrome (nav buttons, quality badge, bottomControls etc., all
          // outside this wrapper). initial={false} when direction is 0 (a
          // fresh open, not a prev/next walk) skips the animation entirely
          // rather than just resolving to a no-op transition.
          <motion.div
            className={styles.cropImageWrap}
            initial={direction === 0 ? false : { opacity: 0, x: direction > 0 ? 40 : -40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={PHOTO_SLIDE_TRANSITION}
          >
            <Cropper
              image={data.url}
              crop={crop}
              zoom={zoom}
              // react-easy-crop's own wheel/pinch handlers clamp zoom
              // themselves, independently of the +/-/slider controls below
              // (which clamp against MIN_ZOOM/MAX_ZOOM directly) — without
              // these, it silently falls back to its own default range
              // (1-3), so scrolling/pinching stopped a full step short of
              // what the slider/buttons could still reach (MAX_ZOOM=4).
              minZoom={MIN_ZOOM}
              maxZoom={MAX_ZOOM}
              rotation={rotation}
              aspect={aspect}
              initialCroppedAreaPercentages={initialCroppedAreaPercentages}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              // No onRotationChange here — react-easy-crop only wires up
              // its own two-finger pinch-to-rotate gesture when this is
              // set (see its onGestureMove/onTouchMove), and that gesture
              // is too easy to trigger by accident while pinch-zooming on
              // a touchscreen. Rotation is deliberately only ever set
              // imperatively, via the two rotate buttons (rotateBy below)
              // — this doesn't affect those, since `rotation` is still a
              // normal controlled prop either way.
              onCropComplete={handleCropComplete}
              classes={{ cropAreaClassName: styles.cropAreaBorder }}
              // Reproduces the library's own default transform (see the
              // README) with a scaleX tacked on — its crop-area math still
              // reads the `rotation` prop directly, unaffected by this.
              transform={`translate(${crop.x}px, ${crop.y}px) rotate(${rotation}deg) scale(${zoom}) scaleX(${flipped ? -1 : 1})`}
            />
          </motion.div>
        ) : (
          <SectionLoader />
        )}
      </div>

      <div className={styles.bottomControls}>
        <div className={styles.controlsRow}>
          {!isMobile && qualityInfo && QualityIconComp && (
            <div
              className={classNames(styles.qualityStrip, styles[`qualityStrip_${qualityInfo.tier}`])}
              // The strip's own background *is* the progress meter now (a
              // hard-edged two-tone fill, see .qualityStrip_optimal etc. —
              // no separate bar element) — --fill-percent is the only thing
              // that needs to reach the CSS, so it's the one custom property
              // set inline rather than computing the whole gradient in JS.
              style={{ "--fill-percent": `${qualityInfo.fillPercent}%` } as React.CSSProperties}
            >
              <QualityIconComp size={16} className={styles.qualityStripIcon} />
              <div className={styles.qualityStripText}>
                <span className={styles.qualityStripLabel}>{qualityCopy[qualityInfo.tier].title}</span>
                <span className={styles.qualityStripSubtitle}>{qualityCopy[qualityInfo.tier].subtitle}</span>
              </div>
            </div>
          )}
          <div className={styles.controlsPill}>
            <button
              type="button"
              className={styles.controlIconBtn}
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP * z))}
              disabled={zoom <= MIN_ZOOM}
              aria-label={t("print:crop.zoom_out", "Zoom out")}
            >
              <ZoomOut size={18} />
            </button>
            {/* No room for a drag slider at mobile widths — just the two
                step buttons there, same as the earlier +/- version. */}
            {!isMobile && (
              <input
                type="range"
                className={styles.zoomSlider}
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                aria-label={t("print:crop.zoom", "Zoom")}
              />
            )}
            <button
              type="button"
              className={styles.controlIconBtn}
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP * z))}
              disabled={zoom >= MAX_ZOOM}
              aria-label={t("print:crop.zoom_in", "Zoom in")}
            >
              <ZoomIn size={18} />
            </button>
            <span className={styles.controlsDivider} />
            <button
              type="button"
              className={styles.controlIconBtn}
              onClick={() => rotateBy(-90)}
              aria-label={t("print:crop.rotate_left", "Rotate left")}
            >
              <RotateCcw size={18} />
            </button>
            <button
              type="button"
              className={styles.controlIconBtn}
              onClick={() => rotateBy(90)}
              aria-label={t("print:crop.rotate_right", "Rotate right")}
            >
              <RotateCw size={18} />
            </button>
            <button
              type="button"
              className={classNames(styles.controlIconBtn, flipped && styles.controlIconBtn_active)}
              onClick={() => setFlipped((f) => !f)}
              aria-pressed={flipped}
              aria-label={t("print:crop.flip_horizontal", "Flip horizontally")}
            >
              <FlipHorizontal2 size={18} />
            </button>
            <span className={styles.controlsDivider} />
            <button
              type="button"
              className={styles.controlIconBtn}
              onClick={onOpenFilter}
              aria-label={t("print:editor.filter", "Filter")}
            >
              <FilterCirclesIcon size={18} />
            </button>
            <span className={styles.controlsDivider} />
            <button
              type="button"
              className={classNames(styles.controlIconBtn, styles.controlIconBtn_danger)}
              onClick={onDelete}
              aria-label={t("print:editor.delete_photo", "Delete")}
            >
              <Trash2 size={18} />
            </button>
          </div>
        </div>

        {/* Mobile only — desktop uses the floating close/apply buttons up
            top instead (see above). Text-style Cancel/Apply, same recipe as
            PrintUnitFilterDialog's own bottom toolbar, below the controls
            pill so it's the very bottom-most row. */}
        {isMobile && (
          <div className={styles.actionsRow}>
            <button type="button" className={styles.actionsCancel} onClick={onCancel}>
              {t("common:cancel", "Cancel")}
            </button>
            <button
              type="button"
              className={styles.actionsDone}
              onClick={handleSave}
              disabled={!croppedAreaPercentages}
            >
              {t("print:crop.validate_crop_short", "Apply")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
