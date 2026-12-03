import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "@xstate/react";
import { useMedia } from "react-use";
import { motion } from "framer-motion";
import { classNames } from "@hubside/ui";
import { ChevronLeft, ChevronRight, Check, Sliders } from "lucide-react";
import { useBookContext, useBookEditorContext, useBookData, useBookActions } from "../Context";
import { usePhotoSignedUrl } from "../../hooks/useBookEditorApi";
import { layoutById, computeRotatedCropTransform } from "@/locales/lib/bookCommons";
import type { CropInfo } from "@/locales/lib/bookCommons";
import type { PageIndex, SlotInfo } from "../types";
import { FilterCirclesIcon } from "./FilterCirclesIcon";
import filterStyles from "./photoFilters.module.css";
import styles from "./BookEditorFilterDialog.module.css";

// Same shared-layoutId slide as PrintUnitFilterDialog's own rail highlight
// — the active pick's highlight glides between the two rail buttons
// instead of snapping straight to a flat background-color change.
const RAIL_INDICATOR_TRANSITION = { duration: 0.25, ease: "easeInOut" as const };

// Slide-in for the photo preview itself when walking prev/next — not the
// surrounding chrome (nav buttons, name badge, rail, toolbar). Same recipe
// as BookEditorCropDialog's own PHOTO_SLIDE_TRANSITION. direction 0
// (opening fresh, not a prev/next switch) skips the animation entirely via
// initial={false} below, rather than resolving to a no-op transition.
const PHOTO_SLIDE_TRANSITION = { type: "spring", damping: 30, stiffness: 320, mass: 0.8 } as const;

// ─── Filter definitions ─────────────────────────────────────────────────────

const FILTER_LIST = [
  { label: "none", cssClass: "filterNone" },
  { label: "aden", cssClass: "filterAden" },
  { label: "maven", cssClass: "filterMaven" },
  { label: "lofi", cssClass: "filterLofi" },
  { label: "walden", cssClass: "filterWalden" },
  { label: "stinson", cssClass: "filterStinson" },
  { label: "vesper", cssClass: "filterVesper" },
  { label: "xpro-ii", cssClass: "filterXproii" },
  { label: "reyes", cssClass: "filterReyes" },
  { label: "willow", cssClass: "filterWillow" },
  { label: "inkwell", cssClass: "filterInkwell" },
];

/** Default custom slider values (all neutral = "no effect") */
const CUSTOM_DEFAULT = [
  { label: "contrast", value: 100, field: "contrast" },
  { label: "brightness", value: 100, field: "brightness" },
  { label: "saturation", value: 100, field: "saturate" },
  { label: "sepia", value: 0, field: "sepia" },
  { label: "gray_scale", value: 0, field: "gray" },
] as const;

type CustomFilter = { label: string; value: number; field: string };

/** Per-preset custom slider values — same values as PrintUnit's own
 * printUnitFilters.ts (kept as a duplicate, not cross-imported — see that
 * file's own doc comment). Key fixed to "xpro-ii" (was "xproii", which
 * never matched FILTER_LIST's own "xpro-ii" label — buildCustomFromPreset
 * silently fell back to CUSTOM_DEFAULT for that preset). */
const PRESET_CUSTOM_VALUES: Record<string, Partial<Record<string, number>>> = {
  aden: { contrast: 100, brightness: 115, saturate: 140, sepia: 20, gray: 0 },
  maven: { contrast: 105, brightness: 105, saturate: 175, sepia: 35, gray: 0 },
  lofi: { contrast: 150, brightness: 100, saturate: 110, sepia: 0, gray: 0 },
  walden: { contrast: 80, brightness: 125, saturate: 140, sepia: 35, gray: 0 },
  stinson: { contrast: 125, brightness: 110, saturate: 125, sepia: 35, gray: 0 },
  vesper: { contrast: 115, brightness: 120, saturate: 130, sepia: 35, gray: 0 },
  "xpro-ii": { contrast: 125, brightness: 175, saturate: 130, sepia: 45, gray: 0 },
  reyes: { contrast: 75, brightness: 125, saturate: 140, sepia: 75, gray: 0 },
  willow: { contrast: 85, brightness: 120, saturate: 5, sepia: 20, gray: 0 },
  inkwell: { contrast: 85, brightness: 125, saturate: 100, sepia: 0, gray: 100 },
};

function buildCustomFromPreset(presetLabel: string): CustomFilter[] {
  const vals = PRESET_CUSTOM_VALUES[presetLabel];
  if (!vals) return CUSTOM_DEFAULT.map((d) => ({ ...d }));
  return CUSTOM_DEFAULT.map((d) => ({ ...d, value: vals[d.field] ?? d.value }));
}

/** Build a CSS filter string from custom slider values */
function buildCustomFilterStyle(custom: CustomFilter[]): string {
  return custom
    .map(({ field, value }) => {
      switch (field) {
        case "contrast": return `contrast(${value}%)`;
        case "brightness": return `brightness(${value}%)`;
        case "saturate": return `saturate(${value}%)`;
        case "sepia": return `sepia(${value}%)`;
        case "gray": return `grayscale(${value}%)`;
        default: return "";
      }
    })
    .filter(Boolean)
    .join(" ");
}

type Props = { isOpen: boolean; cancel: () => void };

export const BookEditorFilterDialog = ({ isOpen, cancel }: Props) => {
  const { book, allPages } = useBookData();
  const { service } = useBookEditorContext();
  const photoFilterInfo = useSelector(service, (s) => s.context.photoFilterInfo);

  // Flat list of every *filled* photo slot across the whole book, in
  // document order (front cover, interior pages, back cover) — identical
  // walk-the-grid convention as BookEditorCropDialog's own photoSlotList
  // (and PrintUnitFilterDialog's own onPrev/onNext at its call site).
  // Direction lives here (not in FilterDialogInner below) since that
  // remounts fresh on every photo switch (see its own key) — this outer
  // component is the one persistent thing across a nav click.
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

  if (!isOpen || !photoFilterInfo) return null;

  const currentIndex = photoSlotList.findIndex(
    (s) => s.pageIndex === photoFilterInfo.pageIndex && s.photoIndex === photoFilterInfo.photoIndex,
  );
  const prevSlot = currentIndex > 0 ? photoSlotList[currentIndex - 1] : null;
  const nextSlot = currentIndex >= 0 && currentIndex < photoSlotList.length - 1 ? photoSlotList[currentIndex + 1] : null;

  const goTo = (slot: SlotInfo & { photoId: string }, dir: 1 | -1) => {
    setDirection(dir);
    service.send({ type: "NAVIGATE_FILTER_PHOTO", slotInfo: { pageIndex: slot.pageIndex, photoIndex: slot.photoIndex }, photoId: slot.photoId });
  };

  const handleCancel = () => {
    setDirection(0);
    cancel();
  };

  const handleApplied = () => setDirection(0);

  return (
    <FilterDialogInner
      // Forces a fresh mount per photo — the selected-preset/custom-slider
      // state below is local, and would otherwise carry over from
      // whichever photo it was just showing. Same reasoning as
      // BookEditorCropDialog's own key at its CropDialogInner call site.
      key={`${String(photoFilterInfo.pageIndex)}-${photoFilterInfo.photoIndex}`}
      pageIndex={photoFilterInfo.pageIndex}
      photoIndex={photoFilterInfo.photoIndex}
      photoId={photoFilterInfo.photoId}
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

const FilterDialogInner = ({ pageIndex, photoIndex, photoId, direction, onPrev, onNext, cancel, onApplied }: InnerProps) => {
  const { t } = useTranslation(["common", "print"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const { bookModel, photosById } = useBookContext();
  const { service } = useBookEditorContext();
  const { allPages } = useBookData();
  const { setPhotoFilter } = useBookActions();

  const { url: thumbUrl } = usePhotoSignedUrl(photoId, "thumb");
  const { url: previewUrl } = usePhotoSignedUrl(photoId, "medium");

  const page = allPages[pageIndex];
  const photoDesc = layoutById(bookModel.product.id)[page.layout.id]?.photos?.[photoIndex];
  const cardRatio = photoDesc ? photoDesc.width / photoDesc.height : 1;

  const currentPhoto = page?.photos?.[photoIndex];
  const savedFilter: string = (currentPhoto as any)?.filter ?? "filterNone";
  const cropInfo = currentPhoto?.cropInfo as CropInfo | undefined;
  const naturalWidth = photosById[photoId]?.metadata?.width;
  const naturalHeight = photosById[photoId]?.metadata?.height;

  // Matches the currently-saved filter back to a preset if it came from
  // one (presets save their CSS class name here, unlike PrintUnit's own
  // dialog which always saves a raw CSS string — see handleApply's own
  // comment) — a custom slider adjustment (or no filter at all) has no
  // matching preset, so it just starts from "none" (neutral sliders).
  const initialPreset = FILTER_LIST.find((f) => f.cssClass === savedFilter)?.label ?? "none";

  const [tab, setTab] = useState<"filters" | "settings">("filters");
  const [selectedPreset, setSelectedPreset] = useState<string>(initialPreset);
  const [customFilters, setCustomFilters] = useState<CustomFilter[]>(() =>
    buildCustomFromPreset(initialPreset),
  );
  const filmstripRef = useRef<HTMLDivElement>(null);
  // Set right before a scroll-driven selection change, so the centring
  // effect below can tell "user dragged the strip under the fixed frame"
  // (already centred, nothing to do) apart from "user tapped a thumbnail /
  // switched photo" (needs an actual scroll to bring it under the frame).
  const scrollDrivenSelectRef = useRef(false);
  const scrollRafRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    setCustomFilters(buildCustomFromPreset(selectedPreset));
  }, [selectedPreset]);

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

  const handlePresetSelect = useCallback((presetLabel: string) => {
    setSelectedPreset(presetLabel);
  }, []);

  // No need to tap a thumbnail — dragging the filmstrip under the fixed
  // selection frame applies whichever filter lands closest to centre, live,
  // same as PrintUnitFilterDialog's own filmstrip.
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
      }
    });
  }, [selectedPreset]);

  const changeCustomValue = useCallback((field: string, value: number) => {
    setCustomFilters((prev) => prev.map((f) => (f.field === field ? { ...f, value } : f)));
    setSelectedPreset("none");
  }, []);

  const previewFilterClass =
    selectedPreset !== "none" ? (filterStyles as Record<string, string>)[FILTER_LIST.find((f) => f.label === selectedPreset)?.cssClass ?? ""] ?? "" : "";
  const previewCustomFilter = selectedPreset === "none" ? buildCustomFilterStyle(customFilters) : "";

  const hasCrop = !!cropInfo && cropInfo.width > 0 && cropInfo.height > 0 && !!naturalWidth && !!naturalHeight;
  // Replays react-easy-crop's own transform formula instead of a plain
  // background-image sized/positioned from the saved rectangle alone —
  // see computeRotatedCropTransform's own doc comment for why (that
  // approach silently ignored `rotation`, showing a squashed-looking wrong
  // region for a rotated crop).
  const cropTransform =
    hasCrop && cropInfo && naturalWidth && naturalHeight
      ? computeRotatedCropTransform(cropInfo, naturalWidth, naturalHeight, cardRatio)
      : null;

  // Reference design (iOS Photos filters screen) always shows a name badge
  // over the preview, even for the neutral preset — "none" reads as
  // "Original" there rather than as an empty label.
  const selectedFilterLabel =
    selectedPreset === "none" ? t("print:filter.original", "Original") : selectedPreset;

  const settingLabels: Record<string, string> = {
    gray_scale: t("print:filter.gray_scale", "Gray scale"),
    contrast: t("print:filter.contrast", "Contrast"),
    brightness: t("print:filter.brightness", "Brightness"),
    saturation: t("print:filter.saturation", "Saturation"),
    sepia: t("print:filter.sepia", "Sepia"),
  };

  const handleApply = () => {
    // Presets save the CSS class name here (e.g. "filterAden"), unlike
    // PrintUnitFilterDialog's own always-raw-CSS-string convention —
    // CroppedPhotoInBook's own filter-parsing branches on this
    // (`filter.startsWith("filter")`), so this distinction has to be kept.
    let filterToSave: string;
    if (selectedPreset !== "none") {
      filterToSave = FILTER_LIST.find((f) => f.label === selectedPreset)?.cssClass ?? "filterNone";
    } else {
      filterToSave = buildCustomFilterStyle(customFilters) || "";
    }
    setPhotoFilter(pageIndex, photoIndex, filterToSave);
    service.send("RESOLVE_FILTER_PHOTO_MODE", { photoId });
    onApplied();
  };

  const thumbnailList = (
    <ul className={styles.thumbnailList}>
      {FILTER_LIST.map((f) => {
        const isSelected = selectedPreset === f.label;
        const filterClass = f.label !== "none" ? filterStyles[f.cssClass] ?? "" : "";
        return (
          <li key={f.label}>
            <label className={classNames(styles.thumbnail, isSelected && styles.thumbnail_selected)}>
              <input
                type="radio"
                className={styles.thumbnailRadio}
                checked={isSelected}
                onChange={() => handlePresetSelect(f.label)}
              />
              {thumbUrl ? (
                <img src={thumbUrl} alt={f.label} className={classNames(styles.thumbnailImg, filterClass)} draggable={false} />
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
          <button type="button" className={styles.appBarBack} onClick={cancel} aria-label={t("common:cancel", "Cancel")}>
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
        {/* Desktop only — icon rail (same look as PrintUnitFilterDialog's
            own) picking Filters/Settings, then a plain content panel next
            to it, instead of a tab strip living inside that panel. Mobile
            keeps its own bottom toolbar (see below). */}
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
                    layoutId="book-filter-rail-highlight"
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
                    layoutId="book-filter-rail-highlight"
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
              BookEditorCropDialog's own onPrev/onNext. */}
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
            {previewUrl && (
              <motion.div
                className={styles.photoSlideWrap}
                initial={direction === 0 ? false : { opacity: 0, x: direction > 0 ? 40 : -40 }}
                animate={{ opacity: 1, x: 0 }}
                transition={PHOTO_SLIDE_TRANSITION}
                // Mobile only — same swipe-to-navigate recipe as
                // PrintUnitFilterDialog's own photoSlideWrap (itself
                // mirroring PrintPreviewOverlay/AlbumPhotoViewerPage):
                // rubber-bands with the finger (dragConstraints 0/0,
                // snapping straight back since this never actually moves
                // the wrapper) and a fast-or-far-enough release calls
                // onPrev/onNext instead. Desktop keeps the floating
                // chevrons only — no swipe gesture expected there.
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
                  // CroppedPhotoInBook — plain object-fit:cover on an <img>
                  // always shows the *whole* photo, silently ignoring the
                  // saved manual crop, so this used to preview the
                  // uncropped photo here.
                  <div className={styles.cropPreviewBox} style={{ aspectRatio: cardRatio }}>
                    <img
                      src={previewUrl}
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
                    src={previewUrl}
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
                      const isSelected = selectedPreset === f.label;
                      const filterClass = f.label !== "none" ? filterStyles[f.cssClass] ?? "" : "";
                      return (
                        <label
                          key={f.label}
                          data-filter-id={f.label}
                          className={classNames(styles.filmstripItem, isSelected && styles.filmstripItem_selected)}
                        >
                          <input
                            type="radio"
                            className={styles.thumbnailRadio}
                            checked={isSelected}
                            onChange={() => handlePresetSelect(f.label)}
                          />
                          {thumbUrl ? (
                            <img src={thumbUrl} alt={f.label} className={classNames(styles.thumbnailImg, filterClass)} draggable={false} />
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
              <button type="button" className={styles.toolbarCancel} onClick={cancel}>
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
