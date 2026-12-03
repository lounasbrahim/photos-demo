import { useSelector } from "@xstate/react";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion } from "framer-motion";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";
import { useState, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  ChevronLeft,
  ChevronRight,
  CircleCheckBig,
  CircleAlert,
  TriangleAlert,
} from "lucide-react";
import { classNames } from "@hubside/ui";
import { SectionLoader } from "@/components/atoms";
import { useBookContext, useBookEditorContext, useBookData } from "../Context";
import { usePhotoSignedUrl } from "../../hooks/useBookEditorApi";
import { layoutById, getPhotoResolutionLevel, getEffectivePhotoDimensions } from "@/locales/lib/bookCommons";
import type { CropInfo } from "@/locales/lib/bookCommons";
import type { PageIndex, SlotInfo } from "../types";
import styles from "./BookEditorCropDialog.module.css";

// Slide-in for the photo itself when walking prev/next — same recipe as
// PrintUnitCropDialog's own PHOTO_SLIDE_TRANSITION (x only, no scale:
// Cropper measures its own container's getBoundingClientRect on mount,
// and a scale transform still mid-animation at that point would hand it
// a shrunk rect).
const PHOTO_SLIDE_TRANSITION = { type: "spring", damping: 30, stiffness: 320, mass: 0.8 } as const;

const ZOOM_STEP = 0.05;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

// Quality meter thresholds — same two-DPI-breakpoint idea
// getPhotoResolutionLevel already uses for the grid's own resolution
// warning badge (100 = critical floor, 150 = comfortably sharp), just
// expressed as a continuous ratio here too so the strip can show a
// progress fill, not just a fixed tier. BAR_FLOOR_RATIO: same convention
// as PrintUnit's own — the bar reads 0% at half the critical floor, not
// at 0 DPI, so a still-usable-but-poor crop doesn't look like a totally
// empty bar.
const CRITICAL_DPI = 100;
const OK_DPI = 150;
const OPTIMAL_RATIO = OK_DPI / CRITICAL_DPI;
const BAR_FLOOR_RATIO = 0.5;

type Props = { isOpen: boolean; cancel: () => void };

export const BookEditorCropDialog = ({ isOpen, cancel }: Props) => {
  const { book, allPages } = useBookData();
  const { service } = useBookEditorContext();
  const cropPhotoContext = useSelector(service, (s) => s.context.cropPhoto);

  // Flat list of every *filled* photo slot across the whole book, in
  // document order (front cover, interior pages, back cover) — same
  // "walk the grid, eligible only" convention as PrintUnit's own
  // onPrev/onNext. Direction lives here (not in CropDialogInner below)
  // since that remounts fresh on every photo switch (see its own key) —
  // this outer component is the one persistent thing across a nav click.
  const photoSlotList = useMemo(() => {
    const pageOrder: PageIndex[] = ["frontCover", ...book.pages.map((_, i) => i), "backCover"];
    const list: (SlotInfo & { photoId: string })[] = [];
    pageOrder.forEach((pIdx) => {
      const pg = allPages[pIdx];
      (pg?.photos ?? []).forEach((photo, photoIndex) => {
        if (photo) list.push({ pageIndex: pIdx, photoIndex, photoId: photo.photoId });
      });
    });
    return list;
  }, [book.pages, allPages]);

  const [direction, setDirection] = useState<1 | -1 | 0>(0);

  if (!isOpen || !cropPhotoContext) return null;

  const currentIndex = photoSlotList.findIndex(
    (s) => s.pageIndex === cropPhotoContext.pageIndex && s.photoIndex === cropPhotoContext.photoIndex,
  );
  const prevSlot = currentIndex > 0 ? photoSlotList[currentIndex - 1] : null;
  const nextSlot = currentIndex >= 0 && currentIndex < photoSlotList.length - 1 ? photoSlotList[currentIndex + 1] : null;

  const goTo = (slot: SlotInfo & { photoId: string }, dir: 1 | -1) => {
    setDirection(dir);
    service.send({ type: "NAVIGATE_CROP_PHOTO", slotInfo: { pageIndex: slot.pageIndex, photoIndex: slot.photoIndex }, photoId: slot.photoId });
  };

  const handleCancel = () => {
    setDirection(0);
    cancel();
  };

  const handleApplied = () => setDirection(0);

  return (
    <CropDialogInner
      // Forces a fresh mount per photo — Cropper's own crop/zoom state
      // (and this component's own rotation/flipped/quality state) is
      // local, and would otherwise carry over from whichever photo was
      // just showing. Same reasoning as PrintUnitCropDialog's own
      // key={activeCropId} at its call site — just applied one level down
      // here, since BookEditorCropDialog itself is a persistent per-page
      // instance, not remounted by BookPage on every crop.
      key={`${String(cropPhotoContext.pageIndex)}-${cropPhotoContext.photoIndex}`}
      pageIndex={cropPhotoContext.pageIndex}
      photoIndex={cropPhotoContext.photoIndex}
      photoId={cropPhotoContext.photoId}
      direction={direction}
      onPrev={prevSlot ? () => goTo(prevSlot, -1) : null}
      onNext={nextSlot ? () => goTo(nextSlot, 1) : null}
      cancel={handleCancel}
      onApplied={handleApplied}
    />
  );
};

type InnerProps = {
  pageIndex: PageIndex;
  photoIndex: number;
  photoId: string;
  direction: 1 | -1 | 0;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  cancel: () => void;
  onApplied: () => void;
};

const CropDialogInner = ({ pageIndex, photoIndex, photoId, direction, onPrev, onNext, cancel, onApplied }: InnerProps) => {
  const { t } = useTranslation(["print", "common"]);
  const { bookModel, photosById } = useBookContext();
  const { service } = useBookEditorContext();
  const { allPages } = useBookData();
  const isMobile = useMedia("(max-width: 1023px)");
  const [showQualityDetails, setShowQualityDetails] = useState(false);

  const page = allPages[pageIndex];
  const photoDesc = layoutById(bookModel.product.id)[page.layout.id]?.photos?.[photoIndex];
  const cropAspect = photoDesc ? photoDesc.width / photoDesc.height : 1;

  const existingCropInfo = page?.photos?.[photoIndex]?.cropInfo as CropInfo | undefined;

  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  // Quarter turns, via the two rotate buttons — Cropper's own native
  // rotation prop (not a `transform` override, unlike the mirror trick
  // flip below needs), so its crop-area math already accounts for it
  // correctly. Same recipe as PrintUnitCropDialog's own rotateBy.
  const [rotation, setRotation] = useState(existingCropInfo?.rotation ?? 0);
  const rotateBy = (deltaDeg: number) => setRotation((r) => (r + deltaDeg + 360) % 360);
  // Horizontal mirror — Cropper's `rotation` prop still drives its own
  // crop-area math (it reads that directly, not the rendered transform),
  // so overriding `transform` just for the visual render is safe here —
  // same recipe as PrintUnitCropDialog's own flipped state.
  const [flipped, setFlipped] = useState(existingCropInfo?.flipped ?? false);

  const { url } = usePhotoSignedUrl(photoId, "large");

  // Restore the existing crop as the initial crop area so the user always
  // sees the current crop position instead of starting from scratch.
  const initialCroppedAreaPercentages = useMemo<Area | undefined>(() => {
    if (!existingCropInfo) return undefined;
    return {
      x: existingCropInfo.left,
      y: existingCropInfo.top,
      width: existingCropInfo.width,
      height: existingCropInfo.height,
    };
    // Only compute once on mount — intentional stable memo, same as
    // PrintUnitCropDialog's own initialCroppedAreaPercentages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [croppedAreaPct, setCroppedAreaPct] = useState<Area | null>(null);
  const onCropComplete = useCallback((areaPct: Area /* percentages */, _areaPx: Area /* pixels — unused */) => {
    setCroppedAreaPct(areaPct);
  }, []);

  const photoMeta = photosById[photoId];
  const naturalWidth = photoMeta?.metadata?.width;
  const naturalHeight = photoMeta?.metadata?.height;

  // Live print-quality meter — same tiers/thresholds
  // getPhotoResolutionLevel's own grid-slot badge already uses, expressed
  // as a continuous ratio (see CRITICAL_DPI/OK_DPI/BAR_FLOOR_RATIO above)
  // instead of just the fixed tier, so the strip can show a progress fill
  // like PrintUnitCropDialog's own qualityInfo.fillPercent does.
  const qualityInfo = useMemo(() => {
    if (!naturalWidth || !naturalHeight || !photoDesc || !croppedAreaPct) return null;
    const effective = getEffectivePhotoDimensions(naturalWidth, naturalHeight, {
      width: croppedAreaPct.width,
      height: croppedAreaPct.height,
    });
    const effectiveDpi = Math.min(
      (effective.width / photoDesc.width) * 25.4,
      (effective.height / photoDesc.height) * 25.4,
    );
    const ratio = effectiveDpi / CRITICAL_DPI;
    const tier: "ok" | "low" | "critical" = ratio >= OPTIMAL_RATIO ? "ok" : ratio >= 1 ? "low" : "critical";
    const fillPercent = Math.round(
      Math.min(100, Math.max(0, ((ratio - BAR_FLOOR_RATIO) / (OPTIMAL_RATIO - BAR_FLOOR_RATIO)) * 100)),
    );
    return { tier, fillPercent };
  }, [naturalWidth, naturalHeight, photoDesc, croppedAreaPct]);

  // Reuses PrintUnit's own copy — same meaning per tier (ok~optimal,
  // low~acceptable, critical~degraded), not worth new translation strings
  // for what's the same message.
  const qualityCopy: Record<"ok" | "low" | "critical", { title: string; subtitle: string }> = {
    ok: {
      title: t("print:crop.quality_optimal_title", "Qualité à l'impression : Optimale"),
      subtitle: t("print:crop.quality_optimal_subtitle", "Imprimez en toute sécurité"),
    },
    low: {
      title: t("print:crop.quality_acceptable_title", "Qualité à l'impression : Acceptable"),
      subtitle: t("print:crop.quality_acceptable_subtitle", "La qualité peut encore être améliorée"),
    },
    critical: {
      title: t("print:crop.quality_degraded_title", "Qualité à l'impression : Dégradée"),
      subtitle: t("print:crop.quality_degraded_subtitle", "Le rendu peut être flou ou pixellisé"),
    },
  };
  const QualityIcon = { ok: CircleCheckBig, low: CircleAlert, critical: TriangleAlert };
  const QualityIconComp = qualityInfo ? QualityIcon[qualityInfo.tier] : null;

  const handleApply = () => {
    if (!croppedAreaPct) return;
    const cropInfo: CropInfo = {
      top: croppedAreaPct.y,
      left: croppedAreaPct.x,
      width: croppedAreaPct.width,
      height: croppedAreaPct.height,
      rotation,
      flipped,
    };
    service.send("RESOLVE_CROP_PHOTO_MODE", { cropInfo });
    onApplied();
  };

  const dialog = (
    // gb-force-light — same reasoning as PrintUnitCropDialog's own use of
    // this class: a print-editing tool stays true-to-print regardless of
    // the app's own light/dark theme, so every --gb-* token used below
    // (including the quality strip's mint/yellow pair) resolves to its
    // light-mode value deterministically instead of silently flipping
    // under system dark mode.
    <div className={classNames("gb-force-light", styles.overlay)}>
      {!isMobile && (
        <>
          <button className={styles.closeBtn} onClick={cancel} aria-label={t("common:cancel", "Cancel")}>
            <X size={18} />
          </button>
          <button className={styles.validateBtn} onClick={handleApply} disabled={!croppedAreaPct}>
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
          <button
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
            <QualityIconComp size={showQualityDetails ? 16 : 18} className={styles.qualityStripIcon} />
            {showQualityDetails && (
              <div className={styles.qualityStripText}>
                <span className={styles.qualityStripLabel}>{qualityCopy[qualityInfo.tier].title}</span>
                <span className={styles.qualityIconBtnSubtitle}>{qualityCopy[qualityInfo.tier].subtitle}</span>
              </div>
            )}
          </button>
        )}
        {url ? (
          // Only the photo itself slides on prev/next — not the
          // surrounding chrome (nav buttons, quality badge,
          // bottomControls, all outside this wrapper). initial={false}
          // when direction is 0 (a fresh open, not a prev/next walk)
          // skips the animation entirely rather than resolving to a
          // no-op transition.
          <motion.div
            className={styles.cropImageWrap}
            initial={direction === 0 ? false : { opacity: 0, x: direction > 0 ? 40 : -40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={PHOTO_SLIDE_TRANSITION}
          >
            <Cropper
              image={url}
              crop={crop}
              zoom={zoom}
              rotation={rotation}
              aspect={cropAspect}
              initialCroppedAreaPercentages={initialCroppedAreaPercentages}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              // No onRotationChange here — react-easy-crop only wires up
              // its own two-finger pinch-to-rotate gesture when this is
              // set, and that's too easy to trigger by accident while
              // pinch-zooming on a touchscreen. Rotation is deliberately
              // only ever set imperatively, via the two rotate buttons
              // (rotateBy above) — this doesn't affect those, since
              // `rotation` is still a normal controlled prop either way.
              onCropComplete={onCropComplete}
              classes={{ cropAreaClassName: styles.cropAreaBorder }}
              // Reproduces the library's own default transform (see its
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
          </div>
        </div>

        {isMobile && (
          <div className={styles.actionsRow}>
            <button type="button" className={styles.actionsCancel} onClick={cancel}>
              {t("common:cancel", "Cancel")}
            </button>
            <button type="button" className={styles.actionsDone} onClick={handleApply} disabled={!croppedAreaPct}>
              {t("print:crop.validate_crop_short", "Apply")}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // Portal to document.body so position:fixed is relative to the viewport,
  // not to the framer-motion transformed LayoutGroup ancestor in BookPage.
  return createPortal(dialog, document.body);
};
