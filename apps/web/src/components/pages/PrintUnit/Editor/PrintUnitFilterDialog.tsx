import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion } from "framer-motion";
import { classNames } from "@hubside/ui";
import { ChevronLeft, ChevronRight, Check, Sliders } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";
import {
  FILTER_LIST,
  buildCustomFromPreset,
  buildCustomFilterStyle,
  type CustomFilter,
} from "./printUnitFilters";
import { FilterCirclesIcon } from "./FilterCirclesIcon";
import filterStyles from "../../PrintBook/Edit/Editor/photoFilters.module.css";
import { computeRotatedCropTransform, type PrintCropInfo } from "../PrintUnit.utils";

import styles from "./PrintUnitFilterDialog.module.css";

// Same shared-layoutId slide as NavBar's own .sideItemHighlight — the
// active pick's highlight glides between the two rail buttons instead of
// snapping straight to a flat background-color change.
const RAIL_INDICATOR_TRANSITION = { duration: 0.25, ease: "easeInOut" as const };

// Slide-in for the photo preview itself when walking prev/next — not the
// surrounding chrome (nav buttons, name badge, rail, toolbar). Same recipe
// (and same "x only, no scale" reasoning) as PrintUnitCropDialog's own
// PHOTO_SLIDE_TRANSITION. direction 0 (opening fresh, not a prev/next
// switch) skips the animation entirely via initial={false} below, rather
// than resolving to a no-op transition.
const PHOTO_SLIDE_TRANSITION = { type: "spring", damping: 30, stiffness: 320, mass: 0.8 } as const;

type CropTransform = ReturnType<typeof computeRotatedCropTransform>;

/**
 * A filter-preset swatch's own photo — shared between the desktop rail's
 * .thumbnail grid and the mobile .filmstrip, both square slots regardless
 * of the print's own cardRatio. Previously a plain object-fit:cover <img>
 * of the *whole* photo, same as the big preview used to be before its own
 * cropTransform fix — confirmed live: every filter swatch showed the
 * original, uncropped framing, not what the print itself (or the big
 * preview right next to it) actually shows. cropTransform undefined/null
 * falls back to that same plain rendering (no crop saved yet).
 */
const FilterThumbnailPhoto = ({
  src,
  alt,
  filterClass,
  cardRatio,
  cropTransform,
  flipped,
}: {
  src: string;
  alt: string;
  filterClass: string;
  cardRatio: number;
  cropTransform: CropTransform | null;
  flipped: boolean;
}) => {
  if (!cropTransform) {
    return <img src={src} alt={alt} className={classNames(styles.thumbnailImg, filterClass)} draggable={false} />;
  }
  return (
    <div
      className={styles.thumbnailCropBox}
      style={cardRatio >= 1 ? { height: "100%", width: `${cardRatio * 100}%` } : { width: "100%", height: `${(1 / cardRatio) * 100}%` }}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        className={filterClass}
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          width: `${cropTransform.widthPercent}%`,
          height: `${cropTransform.heightPercent}%`,
          maxWidth: "none",
          transform: [
            "translate(-50%, -50%)",
            `translate(${cropTransform.shiftXPercent}%, ${cropTransform.shiftYPercent}%)`,
            `rotate(${cropTransform.rotation}deg)`,
            `scale(${cropTransform.zoom})`,
            flipped ? "scaleX(-1)" : "",
          ]
            .filter(Boolean)
            .join(" "),
        }}
      />
    </div>
  );
};

type Props = {
  photoId: string;
  /** Raw CSS filter string as already saved (e.g. "sepia(0.2) ..."), or
   * null for none — not a preset id, since a custom slider adjustment has
   * no matching preset. */
  currentFilter: string | null;
  /** Same manual crop (PrintUnitCropDialog) already saved for this print,
   * if any — the preview below shows that cropped rectangle rather than
   * the full original photo, matching what will actually print. */
  cropInfo: PrintCropInfo | null;
  /** Print card's own width/height ratio for this specific photo — same
   * orientation-aware cardRatio PrintItemCard/PrintPreviewOverlay compute,
   * passed in rather than recomputed here since it already needs the
   * product's aspectRatio/isSquare plus this photo's own orientation. */
  cardRatio: number;
  /** For computeRotatedCropTransform below — undefined only if the photo's
   * own dimensions haven't loaded yet, in which case a rotated crop falls
   * back to the plain (uncropped-looking) preview. */
  naturalWidth: number | null | undefined;
  naturalHeight: number | null | undefined;
  /** null hides the button — same "no button at either end" convention
   * as PrintUnitCropDialog's own onPrev/onNext (and AlbumPhotoViewerPage's
   * prevPhoto/nextPhoto before that), rather than a disabled one. */
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  /** Which way onPrev/onNext last walked the grid — 0 when this mount
   * isn't a prev/next switch (a fresh open); see DIALOG_VARIANTS. */
  direction: 1 | -1 | 0;
  onSave: (filterCss: string | null) => void;
  onCancel: () => void;
  /** Guest mode's pre-resolved signed URL (parent's own guestPhotoUrlsById,
   * "medium" size only — used for both the thumb and preview roles below)
   * — replaces this dialog's own protectedProcedure photos.getSignedUrl
   * queries, which a guest session could never call. */
  photoUrl?: string;
};

/**
 * Full-screen filter picker — exact port of the book editor's own
 * BookEditorFilterDialog (dark full-bleed overlay, app bar, Filters/
 * Settings tabs, live preview), not a small centred modal: desktop shows
 * a 375px dark sidebar + large preview side by side, mobile shows the
 * preview with a bottom sidebar. Saves a raw CSS filter string (matching
 * that component's own convention) rather than a preset id, since a
 * custom slider adjustment has no preset to name.
 */
export const PrintUnitFilterDialog = ({
  photoId,
  currentFilter,
  cropInfo,
  cardRatio,
  naturalWidth,
  naturalHeight,
  onPrev,
  onNext,
  direction,
  onSave,
  onCancel,
  photoUrl,
}: Props) => {
  const { t } = useTranslation(["common", "print"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const { data: fetchedThumbUrl } = trpc.photos.getSignedUrl.useQuery(
    { photoId, size: "thumb" },
    { enabled: !photoUrl },
  );
  const { data: fetchedPreviewUrl } = trpc.photos.getSignedUrl.useQuery(
    { photoId, size: "medium" },
    { enabled: !photoUrl },
  );
  const thumbUrl = photoUrl ? { url: photoUrl } : fetchedThumbUrl;
  const previewUrl = photoUrl ? { url: photoUrl } : fetchedPreviewUrl;

  // Matches the currently-saved filter string back to a preset if it came
  // from one — a custom slider adjustment (or no filter at all) has no
  // matching preset, so it just starts from "none" (neutral sliders),
  // same limitation the book editor's own dialog has.
  const initialPresetId = currentFilter
    ? FILTER_LIST.find((f) => f.id !== "none" && buildCustomFilterStyle(buildCustomFromPreset(f.id)) === currentFilter)?.id ?? "none"
    : "none";

  const [tab, setTab] = useState<"filters" | "settings">("filters");
  const [selectedPreset, setSelectedPreset] = useState<string>(initialPresetId);
  const [customFilters, setCustomFilters] = useState<CustomFilter[]>(() =>
    buildCustomFromPreset(selectedPreset),
  );
  const filmstripRef = useRef<HTMLDivElement>(null);
  // Set right before a scroll-driven selection change, so the centring
  // effect below can tell "user dragged the strip under the fixed frame"
  // (already centred, nothing to do) apart from "user tapped a thumbnail /
  // switched photo" (needs an actual scroll to bring it under the frame).
  const scrollDrivenSelectRef = useRef(false);
  const scrollRafRef = useRef<number | undefined>(undefined);

  // Keeps the selected thumbnail centred under the fixed frame (mobile
  // filmstrip only) — mirrors the iOS Photos filters strip, where picking
  // any thumbnail scrolls it to the middle rather than staying wherever it
  // was clicked.
  useEffect(() => {
    if (scrollDrivenSelectRef.current) {
      scrollDrivenSelectRef.current = false;
      return;
    }
    const el = filmstripRef.current?.querySelector<HTMLElement>(`[data-filter-id="${selectedPreset}"]`);
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [selectedPreset]);

  // Resets customFilters to the picked preset's own values right here —
  // not via a useEffect keyed on selectedPreset, which used to also fire
  // (and stomp the slider the user just moved) whenever changeCustomValue
  // below set selectedPreset to "none" as its own "no longer matches a
  // preset" marker, not a real preset pick.
  const handlePresetSelect = useCallback((presetId: string) => {
    setSelectedPreset(presetId);
    setCustomFilters(buildCustomFromPreset(presetId));
  }, []);

  // No need to tap a thumbnail — dragging the filmstrip under the fixed
  // selection frame applies whichever filter lands closest to centre, live,
  // same as the reference's own filmstrip.
  const handleFilmstripScroll = useCallback(() => {
    const container = filmstripRef.current;
    if (!container) return;
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
    scrollRafRef.current = requestAnimationFrame(() => {
      const containerCenter = container.scrollLeft + container.clientWidth / 2;
      let closestId: string | null = null;
      let closestDist = Infinity;
      container.querySelectorAll<HTMLElement>("[data-filter-id]").forEach((el) => {
        const itemCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(itemCenter - containerCenter);
        if (dist < closestDist) {
          closestDist = dist;
          closestId = el.dataset.filterId ?? null;
        }
      });
      if (closestId && closestId !== selectedPreset) {
        scrollDrivenSelectRef.current = true;
        setSelectedPreset(closestId);
        setCustomFilters(buildCustomFromPreset(closestId));
      }
    });
  }, [selectedPreset]);

  const changeCustomValue = useCallback((field: string, value: number) => {
    setCustomFilters((prev) => prev.map((f) => (f.field === field ? { ...f, value } : f)));
    setSelectedPreset("none");
  }, []);

  const previewFilterClass =
    selectedPreset !== "none" ? filterStyles[FILTER_LIST.find((f) => f.id === selectedPreset)?.cssClass ?? ""] ?? "" : "";
  const previewCustomFilter = selectedPreset === "none" ? buildCustomFilterStyle(customFilters) : "";

  const hasCrop = !!cropInfo && cropInfo.width > 0 && cropInfo.height > 0 && !!naturalWidth && !!naturalHeight;
  // Replays react-easy-crop's own transform formula instead of a plain
  // background-image sized/positioned from the saved rectangle alone —
  // see computeRotatedCropTransform's own doc comment for why (that
  // approach silently ignored `rotation`, showing a squashed-looking
  // wrong region for a rotated crop).
  const cropTransform =
    hasCrop && cropInfo && naturalWidth && naturalHeight
      ? computeRotatedCropTransform(cropInfo, naturalWidth, naturalHeight, cardRatio)
      : null;

  // Reference design (iOS Photos filters screen) always shows a name badge
  // over the preview, even for the neutral preset — "none" reads as
  // "Original" there rather than as an empty label.
  const selectedFilterLabel =
    selectedPreset === "none"
      ? t("print:filter.original", "Original")
      : FILTER_LIST.find((f) => f.id === selectedPreset)?.label ?? selectedPreset;

  const settingLabels: Record<string, string> = {
    gray_scale: t("print:filter.gray_scale", "Gray scale"),
    contrast: t("print:filter.contrast", "Contrast"),
    brightness: t("print:filter.brightness", "Brightness"),
    saturation: t("print:filter.saturation", "Saturation"),
    sepia: t("print:filter.sepia", "Sepia"),
  };

  const handleApply = () => {
    if (selectedPreset !== "none") {
      onSave(buildCustomFilterStyle(buildCustomFromPreset(selectedPreset)) || null);
    } else {
      onSave(buildCustomFilterStyle(customFilters) || null);
    }
  };

  const thumbnailList = (
    <ul className={styles.thumbnailList}>
      {FILTER_LIST.map((f) => {
        const isSelected = selectedPreset === f.id;
        const filterClass = f.id !== "none" ? filterStyles[f.cssClass] ?? "" : "";
        return (
          <li key={f.id}>
            <label className={classNames(styles.thumbnail, isSelected && styles.thumbnail_selected)}>
              <input
                type="radio"
                className={styles.thumbnailRadio}
                checked={isSelected}
                onChange={() => handlePresetSelect(f.id)}
              />
              {thumbUrl?.url ? (
                <FilterThumbnailPhoto
                  src={thumbUrl.url}
                  alt={f.label}
                  filterClass={filterClass}
                  cardRatio={cardRatio}
                  cropTransform={cropTransform}
                  flipped={cropInfo?.flipped ?? false}
                />
              ) : (
                <div className={styles.thumbnailPlaceholder} />
              )}
              <span className={styles.thumbnailLabel}>{f.label}</span>
              {isSelected && (
                <div className={styles.thumbnailCheck}>
                  <Check size={12} />
                </div>
              )}
            </label>
          </li>
        );
      })}
    </ul>
  );

  const settingsPanel = (
    <div className={styles.settingsContainer}>
      {customFilters.map((filter) => (
        <div key={filter.field} className={styles.rangeContainer}>
          <div className={styles.rangeLabelWrapper}>
            <label className={styles.settingsTitle}>{settingLabels[filter.label] ?? filter.label}</label>
          </div>
          <input
            type="range"
            className={styles.rangeInput}
            min={0}
            max={filter.field === "sepia" || filter.field === "gray" ? 100 : 200}
            value={filter.value}
            onChange={(e) => changeCustomValue(filter.field, Number(e.target.value))}
          />
        </div>
      ))}
    </div>
  );

  return (
    <div className={styles.overlay}>
      {/* Desktop keeps the app-bar chrome; mobile matches the reference's
          chromeless full-bleed look instead — Cancel/Done live in the
          bottom toolbar there. */}
      {!isMobile && (
        <div className={styles.appBar}>
          <button type="button" className={styles.appBarBack} onClick={onCancel} aria-label={t("common:cancel", "Cancel")}>
            <ChevronLeft size={20} />
          </button>
          <span className={styles.appBarTitle}>{t("print:editor.filter", "Filter")}</span>
          <button type="button" className={styles.appBarValidate} onClick={handleApply}>
            <Check size={16} />
            {t("common:save", "Save")}
          </button>
        </div>
      )}

      <div className={styles.filterContainer}>
        {/* Desktop only — icon rail (same look as PrintUnitSidebar's own
            collapsed rail) picking Filters/Settings, then a plain content
            panel next to it, instead of a tab strip living inside that
            panel. Mobile keeps its own bottom toolbar (see below). */}
        {!isMobile && (
          <>
            <div className={styles.iconRail}>
              <button
                type="button"
                className={classNames(styles.iconRailBtn, tab === "filters" && styles.iconRailBtn_active)}
                onClick={() => setTab("filters")}
                aria-label={t("print:editor.filter", "Filter")}
                title={t("print:editor.filter", "Filter")}
              >
                {tab === "filters" && (
                  <motion.div
                    layoutId="filter-rail-highlight"
                    className={styles.iconRailHighlight}
                    transition={RAIL_INDICATOR_TRANSITION}
                  />
                )}
                <FilterCirclesIcon size={20} className={styles.iconRailBtnIcon} />
              </button>
              <button
                type="button"
                className={classNames(styles.iconRailBtn, tab === "settings" && styles.iconRailBtn_active)}
                onClick={() => setTab("settings")}
                aria-label={t("print:editor.settings", "Settings")}
                title={t("print:editor.settings", "Settings")}
              >
                {tab === "settings" && (
                  <motion.div
                    layoutId="filter-rail-highlight"
                    className={styles.iconRailHighlight}
                    transition={RAIL_INDICATOR_TRANSITION}
                  />
                )}
                <Sliders size={20} className={styles.iconRailBtnIcon} />
              </button>
            </div>
            <div className={styles.filterSidebar}>{tab === "filters" ? thumbnailList : settingsPanel}</div>
          </>
        )}

        <div className={styles.filterSection}>
          {/* Same "walk the grid, no button at either end" navigation as
              PrintUnitCropDialog's own onPrev/onNext — filtering one photo
              then wanting the next used to mean closing this dialog,
              re-opening it from the grid card's own hover menu each time. */}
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
          <div className={styles.canvasContainer}>
            {/* Only the photo itself slides on prev/next — not the
                surrounding chrome (nav buttons, name badge, rail, toolbar,
                all outside this wrapper). initial={false} when direction is
                0 (a fresh open, not a prev/next walk) skips the animation
                entirely rather than just resolving to a no-op transition. */}
            {previewUrl?.url && (
              <motion.div
                className={styles.photoSlideWrap}
                initial={direction === 0 ? false : { opacity: 0, x: direction > 0 ? 40 : -40 }}
                animate={{ opacity: 1, x: 0 }}
                transition={PHOTO_SLIDE_TRANSITION}
                // Mobile only — same swipe-to-navigate recipe as
                // PrintPreviewOverlay's own .textZoomFrame (itself mirroring
                // AlbumPhotoViewerPage's own photo): rubber-bands with the
                // finger (dragConstraints 0/0, snapping straight back since
                // this never actually moves the wrapper) and a fast-or-far-
                // enough release calls onPrev/onNext instead. Desktop keeps
                // the floating chevrons only — no swipe gesture expected
                // there.
                drag={isMobile && (onPrev || onNext) ? "x" : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.7}
                onDragEnd={(_, info) => {
                  if (info.offset.x < -80 || info.velocity.x < -500) onNext?.();
                  else if (info.offset.x > 80 || info.velocity.x > 500) onPrev?.();
                }}
              >
                {cropTransform && cropInfo ? (
                  // Same computeRotatedCropTransform recipe as
                  // PrintItemCard/PrintFrameVisual — plain object-fit:cover
                  // on an <img> always shows the *whole* photo, silently
                  // ignoring the saved manual crop, so this used to preview
                  // the uncropped photo here (and a plain background-image
                  // sized/positioned from the saved rectangle alone still
                  // ignored `rotation`, showing the wrong, squashed-looking
                  // region for a rotated crop).
                  <div className={styles.cropPreviewBox} style={{ aspectRatio: cardRatio }}>
                    <img
                      src={previewUrl.url}
                      alt=""
                      draggable={false}
                      className={previewFilterClass}
                      style={{
                        position: "absolute",
                        top: "50%",
                        left: "50%",
                        width: `${cropTransform.widthPercent}%`,
                        height: `${cropTransform.heightPercent}%`,
                        maxWidth: "none",
                        transform: [
                          "translate(-50%, -50%)",
                          `translate(${cropTransform.shiftXPercent}%, ${cropTransform.shiftYPercent}%)`,
                          `rotate(${cropTransform.rotation}deg)`,
                          `scale(${cropTransform.zoom})`,
                          cropInfo.flipped ? "scaleX(-1)" : "",
                        ]
                          .filter(Boolean)
                          .join(" "),
                        ...(previewCustomFilter ? { filter: previewCustomFilter } : {}),
                      }}
                    />
                  </div>
                ) : (
                  <img
                    src={previewUrl.url}
                    alt=""
                    className={classNames(styles.imageFilterRender, previewFilterClass)}
                    style={previewCustomFilter ? { filter: previewCustomFilter } : undefined}
                  />
                )}
              </motion.div>
            )}
          </div>

          {/* iOS Photos-style name badge floating over the preview, only
              relevant on mobile's full-bleed layout — desktop already
              names the selection via its sidebar's selected thumbnail. */}
          {isMobile && (
            <div className={styles.filterNameBadge}>{selectedFilterLabel.toUpperCase()}</div>
          )}
        </div>

        {isMobile && (
          <div className={styles.mobileBottomArea}>
            {tab === "filters" ? (
              <div className={styles.filmstripWrap}>
                <span className={styles.filmstripDot} aria-hidden />
                <div className={styles.filmstripTrack}>
                  {/* Fixed selection frame — doesn't move; the strip scrolls
                      underneath it instead, so whichever thumbnail lands
                      inside it becomes the live selection. */}
                  <div className={styles.filmstripFrame} aria-hidden />
                  <div className={styles.filmstrip} ref={filmstripRef} onScroll={handleFilmstripScroll}>
                    {FILTER_LIST.map((f) => {
                      const isSelected = selectedPreset === f.id;
                      const filterClass = f.id !== "none" ? filterStyles[f.cssClass] ?? "" : "";
                      return (
                        <label
                          key={f.id}
                          data-filter-id={f.id}
                          className={classNames(styles.filmstripItem, isSelected && styles.filmstripItem_selected)}
                        >
                          <input
                            type="radio"
                            className={styles.thumbnailRadio}
                            checked={isSelected}
                            onChange={() => handlePresetSelect(f.id)}
                          />
                          {thumbUrl?.url ? (
                            <FilterThumbnailPhoto
                              src={thumbUrl.url}
                              alt={f.label}
                              filterClass={filterClass}
                              cardRatio={cardRatio}
                              cropTransform={cropTransform}
                              flipped={cropInfo?.flipped ?? false}
                            />
                          ) : (
                            <div className={styles.thumbnailPlaceholder} />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className={styles.mobileSettings}>{settingsPanel}</div>
            )}

            <div className={styles.bottomToolbar}>
              <button type="button" className={styles.toolbarCancel} onClick={onCancel}>
                {t("common:cancel", "Cancel")}
              </button>
              <div className={styles.toolbarIcons}>
                <button
                  type="button"
                  className={classNames(styles.toolbarIconBtn, tab === "settings" && styles.toolbarIconBtn_active)}
                  onClick={() => setTab("settings")}
                  aria-label={t("print:editor.settings", "Settings")}
                >
                  <Sliders size={20} />
                </button>
                <button
                  type="button"
                  className={classNames(styles.toolbarIconBtn, tab === "filters" && styles.toolbarIconBtn_active)}
                  onClick={() => setTab("filters")}
                  aria-label={t("print:editor.filter", "Filter")}
                >
                  <FilterCirclesIcon size={20} />
                </button>
              </div>
              <button type="button" className={styles.toolbarDone} onClick={handleApply}>
                {t("common:done", "Done")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
