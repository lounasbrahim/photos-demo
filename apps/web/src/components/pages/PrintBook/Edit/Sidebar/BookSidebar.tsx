import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMedia, useLocalStorage } from "react-use";
import { classNames } from "@hubside/ui";
import { AnimatePresence, motion } from "framer-motion";
import { useSelector } from "@xstate/react";
import { useDraggable } from "@dnd-kit/core";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronUp, ChevronDown, X, LayoutTemplate, Palette, Type, Plus, EyeOff, ArrowUpDown, Sparkles, Check, Trash2, PenLine, Keyboard, Highlighter, Images, MoreHorizontal, LayoutGrid, LayoutPanelTop } from "lucide-react";
import { EmptyPage, ConfirmDeleteModal, PhotoSelectionModal } from "@/components/molecules";
import { Illustrations, ScrollFadeEdges } from "@/components/atoms";
import { useHorizontalScrollEdges } from "@/components/hooks";
import { useBookContext, useBookEditorContext, useSidebarNavContext } from "../Context";
import { useBookEditorUI } from "../BookEditorUIContext";
import { usePhotoSignedUrl } from "../../hooks/useBookEditorApi";
import { layoutById } from "@/locales/lib/bookCommons";
import { computeJustifiedLayout } from "@/locales/lib/justifiedLayout";
import { BookEditorMode } from "../types";
import type { PageIndex } from "../types";
import { matchLayoutMode } from "../Context/bookEditorMachine.hooks";
import { computeDirection } from "../Context/sidebarNav.machine";
import type { EditTab, DesignPanel, TextSubTab } from "../Context/sidebarNav.machine";
import { ThumbnailPageLayout } from "../PageLayout/ThumbnailPageLayout";
import { BookPageContextProvider } from "../Layout/PageContext";
import { scrollBookPageIntoView } from "../Layout/Spreads.hooks";
import { useBookData, useBookActions, useBookStatus } from "../Context";
import { SidebarTabs } from "./SidebarTabs";
import sidebarTabsStyles from "./SidebarTabs.module.css";
import { CoverEditorScreen } from "./CoverEditorScreen";
import { PageEditorScreen } from "./PageEditorScreen";
import { PanelBackground } from "./panels/PanelBackground";
import { PanelText } from "./panels/PanelText";
import { PanelCoverThemes } from "./panels/PanelCoverThemes";
import { ProductSummaryBar } from "../PaperFinish/ProductSummaryBar";
import sidebarStyles from "./BookSidebar.module.css";
import panelStyles from "./panels/Panels.module.css";
import photoControlsStyles from "../PhotoControls/PhotoControlsDialog.module.css";

// ─── Draggable photo cell ─────────────────────────────────────────────────────

// Click-to-add alternative to dragging: with a page selected (BookPage.tsx's
// own corner-bracket click, tracked in BookEditorUIContext), clicking any
// sidebar photo toggles it on that page — a multi-select of sorts, since a
// page's layout itself grows to fit (a 1-photo layout becomes 2-photo, then
// 3-photo, up to 9 — see BookManagerContext's own togglePhotoWithAutoLayout)
// as more distinct photos get clicked, rather than being limited to
// whatever slot count the page happened to start with. Clicking a photo
// that's already on the page again removes it. Drag-and-drop still works
// exactly as before, and still targets whichever specific slot it's dropped
// on without touching the layout.
const isPhotoOnPage = (
  allPages: Record<PageIndex, { photos?: (({ photoId?: string | null }) | null)[] | null }>,
  pageIndex: PageIndex,
  photoId: string,
) => (allPages[pageIndex]?.photos ?? []).some((p) => p?.photoId === photoId);

// Same justified-gallery row packing as AlbumPage/SharedAlbumPage (see
// justifiedLayout.ts) — just at sidebar scale: a much smaller target row
// height, since this column is a picking tray, not a portfolio view.
// minItemWidth (passed below) is what actually keeps every cell legible —
// a row packs as many photos as their own aspect ratios naturally allow
// (1 landscape alone, 3-4 narrow portraits together, ...), stretching
// taller instead of shrinking below that floor whenever it would.
const PHOTOS_GRID_GAP = 4;
const PHOTOS_MIN_ITEM_WIDTH = 80;
const targetPhotoRowHeight = (containerWidth: number) => {
  if (containerWidth < 300) return 80;
  if (containerWidth < 480) return 95;
  return 110;
};

// ─── Photo hover/long-press preview ────────────────────────────────────────

// Thumbnails in the justified grid can be as narrow as PHOTOS_MIN_ITEM_WIDTH
// (80px) — too small to actually judge a photo before dropping it. Hovering
// (desktop) or holding (touch) one now flies out a much larger preview
// instead, without needing to drag it onto the canvas first to see it
// properly. A short delay before opening (and a touch-move threshold that
// cancels it) keeps a normal mouse pass-over or a scroll/tap from
// triggering it by accident.
const PREVIEW_HOVER_DELAY = 550;
const PREVIEW_LONG_PRESS_DELAY = 400;
const PREVIEW_TOUCH_MOVE_THRESHOLD = 10;

const usePhotoPreviewGesture = (photoId: string, setPreview: (id: string | null) => void) => {
  const timerRef = useRef<number | null>(null);
  const longPressActiveRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  // Some browsers still fire a synthetic mouseenter shortly after a touch
  // interaction ends — without this, that ghost event could reopen the
  // flyout right after a long-press already closed it.
  const lastTouchEndRef = useRef(0);

  const clearTimer = () => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  return {
    onMouseEnter: () => {
      if (Date.now() - lastTouchEndRef.current < 700) return;
      clearTimer();
      timerRef.current = window.setTimeout(() => setPreview(photoId), PREVIEW_HOVER_DELAY);
    },
    onMouseLeave: () => {
      clearTimer();
      setPreview(null);
    },
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      touchStartRef.current = { x: t.clientX, y: t.clientY };
      longPressActiveRef.current = false;
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        longPressActiveRef.current = true;
        setPreview(photoId);
      }, PREVIEW_LONG_PRESS_DELAY);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t = e.touches[0];
      const start = touchStartRef.current;
      if (
        start &&
        (Math.abs(t.clientX - start.x) > PREVIEW_TOUCH_MOVE_THRESHOLD ||
          Math.abs(t.clientY - start.y) > PREVIEW_TOUCH_MOVE_THRESHOLD)
      ) {
        clearTimer();
      }
    },
    onTouchEnd: () => {
      clearTimer();
      lastTouchEndRef.current = Date.now();
      if (longPressActiveRef.current) setPreview(null);
    },
    onTouchCancel: () => {
      clearTimer();
      lastTouchEndRef.current = Date.now();
      setPreview(null);
    },
    // A long-press that opened the preview shouldn't also fire the cell's
    // normal tap action once the finger lifts — cells call this at the top
    // of their onClick and bail out when it reports true (consuming the
    // flag so the very next genuine tap isn't swallowed too).
    consumeSuppressedClick: () => {
      if (longPressActiveRef.current) {
        longPressActiveRef.current = false;
        return true;
      }
      return false;
    },
  };
};

const PhotoPreviewFlyout = ({
  photoId,
  isMobile,
  anchorLeft,
}: {
  photoId: string;
  isMobile: boolean;
  /** Right edge of the photo grid (desktop only) — the flyout floats just
   * past it, clear of the thumbnails themselves. Unused on mobile, where
   * the grid takes the full screen width anyway (see below). */
  anchorLeft: number | null;
}) => {
  const { url } = usePhotoSignedUrl(photoId, "large");

  return createPortal(
    <div
      className={classNames(panelStyles.photoPreviewLayer, isMobile && panelStyles.photoPreviewLayer_mobile)}
      aria-hidden
    >
      <div
        className={panelStyles.photoPreviewCard}
        style={isMobile || anchorLeft == null ? undefined : { left: anchorLeft + 16 }}
      >
        {url && <img src={url} alt="" className={panelStyles.photoPreviewImg} />}
      </div>
    </div>,
    document.body,
  );
};

// PanelMyAlbums re-renders on every hover (its own previewPhotoId state,
// flipped by usePhotoPreviewGesture on mouseEnter/mouseLeave over ANY
// cell) — without this, that re-renders every cell in the whole grid
// (commonly dozens to 100+ photos) on every mouse move across it, not just
// whichever cell the pointer is actually over. `style` is a fresh `{width,
// height}` object literal built at each `.map()` call site, so it's
// compared by value here rather than by reference — the numbers themselves
// come from `justifiedRows`, itself memoized on `photoIds`/`gridWidth`, so
// they stay numerically identical across a hover-only re-render.
// `setPreview` is always `setPreviewPhotoId` directly (a raw setState
// function, always referentially stable) — deliberately left out of the
// comparison, along with `onToggle` on RemovablePhotoCell below, since
// including a guaranteed-stable prop changes nothing and excluding a
// guaranteed-fresh one is what actually matters. Context reads inside
// these components (useBookContext/useBookEditorUI/useBookData) are
// unaffected by memo — React still re-renders on a genuine context change
// (e.g. selectedPageIndex), memo only skips the *parent-re-rendered-with-
// unchanged-props* case this hover pattern triggers.
const photoCellStyleEqual = (a?: React.CSSProperties, b?: React.CSSProperties) =>
  a?.width === b?.width && a?.height === b?.height;

const draggablePhotoCellPropsEqual = (
  prev: { photoId: string; idPrefix: string; style?: React.CSSProperties },
  next: { photoId: string; idPrefix: string; style?: React.CSSProperties },
) => prev.photoId === next.photoId && prev.idPrefix === next.idPrefix && photoCellStyleEqual(prev.style, next.style);

const DraggablePhotoCell = React.memo(({
  photoId,
  idPrefix,
  style,
  setPreview,
}: {
  photoId: string;
  idPrefix: string;
  /** Justified-grid sizing (BookSidebar's own PanelMyAlbums grid) — the
   * carousel usage leaves this unset and keeps .photoCell's own fixed
   * square sizing instead. */
  style?: React.CSSProperties;
  /** Opens/closes the shared hover-preview flyout (PanelMyAlbums) — omit
   * to leave hover-preview disabled for this instance. */
  setPreview?: (id: string | null) => void;
}) => {
  const id = `${idPrefix}-drag-${photoId}`;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id,
    data: { type: "photo", photoId },
  });

  const { photosById } = useBookContext();
  const photo = photosById[photoId];
  const { url } = usePhotoSignedUrl(photoId, "thumb");
  const { selectedPageIndex } = useBookEditorUI();
  const { allPages } = useBookData();
  const { togglePhotoWithAutoLayout } = useBookActions();
  const isPlaced = selectedPageIndex != null && isPhotoOnPage(allPages, selectedPageIndex, photoId);
  const preview = usePhotoPreviewGesture(photoId, setPreview ?? (() => {}));

  return (
    <div
      ref={setNodeRef}
      className={classNames(panelStyles.photoCell, isDragging && panelStyles.photoCell_dragged)}
      style={style}
      {...listeners}
      {...attributes}
      onMouseEnter={preview.onMouseEnter}
      onMouseLeave={preview.onMouseLeave}
      // No click-vs-drag guard needed: a real drag releases over the *drop
      // target* (the page), not back over this thumbnail, so the browser's
      // own click synthesis (needs press+release on the same element)
      // already skips firing this for a genuine drag. A previous version
      // added a manual pointerdown-distance check on top of this and wound
      // up swallowing plain clicks too — the real fix was giving MouseSensor
      // its own activationConstraint (BookEditorContext.tsx), so dnd-kit
      // itself only starts intercepting once the pointer has actually
      // moved, instead of on every mousedown.
      onClick={() => {
        if (preview.consumeSuppressedClick()) return;
        if (selectedPageIndex != null) {
          togglePhotoWithAutoLayout(selectedPageIndex, photoId);
        }
      }}
    >
      {url && (
        <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: style ? "cover" : "contain", display: "block" }} draggable={false} loading="lazy" decoding="async" />
      )}
      {isPlaced && (
        <span className={panelStyles.placedCheck}>
          <Check size={12} strokeWidth={3} />
        </span>
      )}
    </div>
  );
}, draggablePhotoCellPropsEqual);

const removablePhotoCellPropsEqual = (
  prev: { photoId: string; selected: boolean; style?: React.CSSProperties },
  next: { photoId: string; selected: boolean; style?: React.CSSProperties },
) => prev.photoId === next.photoId && prev.selected === next.selected && photoCellStyleEqual(prev.style, next.style);

const RemovablePhotoCell = React.memo(({
  photoId,
  selected,
  onToggle,
  style,
  setPreview,
}: {
  photoId: string;
  selected: boolean;
  onToggle: () => void;
  style?: React.CSSProperties;
  setPreview?: (id: string | null) => void;
}) => {
  const { url } = usePhotoSignedUrl(photoId, "thumb");
  const preview = usePhotoPreviewGesture(photoId, setPreview ?? (() => {}));

  return (
    <button
      type="button"
      className={classNames(panelStyles.photoCellButton, selected && panelStyles.photoCellButton_selected)}
      style={style}
      onMouseEnter={preview.onMouseEnter}
      onMouseLeave={preview.onMouseLeave}
      onTouchStart={preview.onTouchStart}
      onTouchMove={preview.onTouchMove}
      onTouchEnd={preview.onTouchEnd}
      onTouchCancel={preview.onTouchCancel}
      onClick={() => {
        if (preview.consumeSuppressedClick()) return;
        onToggle();
      }}
      aria-pressed={selected}
    >
      {url && (
        <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: style ? "cover" : "contain", display: "block" }} draggable={false} loading="lazy" decoding="async" />
      )}
      {selected && <span className={panelStyles.redLayer} />}
      <span className={selected ? panelStyles.photoCellCheck_on : panelStyles.photoCellCheck}>
        {selected && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}, removablePhotoCellPropsEqual);

const clickablePhotoCellPropsEqual = (
  prev: { photoId: string; style?: React.CSSProperties },
  next: { photoId: string; style?: React.CSSProperties },
) => prev.photoId === next.photoId && photoCellStyleEqual(prev.style, next.style);

const ClickablePhotoCell = React.memo(({
  photoId,
  style,
  setPreview,
}: {
  photoId: string;
  style?: React.CSSProperties;
  setPreview?: (id: string | null) => void;
}) => {
  const { service } = useBookEditorContext();
  const { url } = usePhotoSignedUrl(photoId, "thumb");
  const { selectedPageIndex } = useBookEditorUI();
  const { allPages } = useBookData();
  const { togglePhotoWithAutoLayout } = useBookActions();
  // A specific empty slot awaited via WAIT_FOR_PHOTO (tapped directly in the
  // page editor) takes priority — it's a more precise ask than "this page
  // was selected" and RESOLVE_WAITING_PHOTO already targets it exactly.
  const isWaitingForPhoto = useSelector(service, (state) =>
    state.matches({ [BookEditorMode.EDIT]: "waitingForPhoto" }),
  );
  const isPlaced = selectedPageIndex != null && isPhotoOnPage(allPages, selectedPageIndex, photoId);
  const preview = usePhotoPreviewGesture(photoId, setPreview ?? (() => {}));

  return (
    <button
      className={panelStyles.photoCellButton}
      style={style}
      onMouseEnter={preview.onMouseEnter}
      onMouseLeave={preview.onMouseLeave}
      onTouchStart={preview.onTouchStart}
      onTouchMove={preview.onTouchMove}
      onTouchEnd={preview.onTouchEnd}
      onTouchCancel={preview.onTouchCancel}
      onClick={() => {
        if (preview.consumeSuppressedClick()) return;
        if (isWaitingForPhoto) {
          service.send("RESOLVE_WAITING_PHOTO", { photoId });
        } else if (selectedPageIndex != null) {
          togglePhotoWithAutoLayout(selectedPageIndex, photoId);
        }
      }}
    >
      {url && (
        <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: style ? "cover" : "contain", display: "block" }} loading="lazy" decoding="async" />
      )}
      {isPlaced && (
        <span className={panelStyles.placedCheck}>
          <Check size={12} strokeWidth={3} />
        </span>
      )}
    </button>
  );
}, clickablePhotoCellPropsEqual);

// ─── Panel: My Albums ─────────────────────────────────────────────────────────

// Exported for CoverEditorScreen's own "My photos" screen (mobile cover
// flow's WAIT_FOR_PHOTO) — that flow deliberately keeps `editLayout` set
// (see WAIT_FOR_PHOTO's own comment further down) so it can return to the
// cover screen instead of the bare canvas, which means EditSidebar's own
// `if (!ctxEditLayout) return <PanelMyAlbums />` fallback (used for the
// same state on regular pages) never fires for covers; CoverEditorScreen
// renders this directly instead for that case.
type PanelMyAlbumsProps = {
  // Same shared expand/collapse toggle as PanelLayouts/PanelCoverThemes
  // (BookSidebar's own onLayoutTabActiveChange, now also gated on the
  // Photos tab being active) — collapsed by default on mobile, showing a
  // compact horizontal scroll strip instead of the full vertical grid.
  // Desktop ignores this entirely (always the full grid, no toggle exists
  // there — see the plain, no-props PanelMyAlbums used for the bare-canvas
  // sidebar itself).
  isExpanded?: boolean;
  // Reported up to CoverEditorScreen/PageEditorScreen (through EditSidebar)
  // whenever remove-mode itself starts or stops — kept in lockstep with
  // isExpanded symmetrically both ways: entering remove mode forces the
  // panel open (there's a whole grid + a fixed-position footer to fit, not
  // the peeking collapsed carousel) — which is also what makes the shared
  // tab-row button read as "collapse" instead of "close", and what makes
  // the grab handle/swipe-to-collapse gesture available, for as long as
  // remove mode is active — and leaving it (Cancel, a confirmed removal)
  // collapses the panel back down. The reverse direction (the panel
  // collapsing first, via any of those three) exits remove mode instead,
  // via the isExpanded effect below, which calls this with `false` right
  // back — a harmless no-op there, since the panel's already collapsed.
  onRemoveModeChange?: (active: boolean) => void;
};

export const PanelMyAlbums = ({ isExpanded = false, onRemoveModeChange }: PanelMyAlbumsProps = {}) => {
  const { t } = useTranslation(["common", "print"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const useCarousel = isMobile && !isExpanded;
  const photosScroll = useHorizontalScrollEdges<HTMLUListElement>();
  const { photosById, curatedPhotoIds, setCuratedPhotoIds, shareToken, sharePermission, albumId } = useBookContext();
  const { book } = useBookData();
  const { markDirty } = useBookStatus();
  const { service } = useBookEditorContext();
  // Owner sessions have no share/permission at all — always allowed. Share
  // sessions may manage photos (add/remove/place) at both the "edit" and
  // "add_photos" tiers; only "preview" (view-only) locks this out.
  const canManagePhotos = !shareToken || sharePermission !== "preview";
  const [isPhotoSelectionOpen, setIsPhotoSelectionOpen] = useState(false);
  const [hideUsed, setHideUsed] = useState(true);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  // Masonry (justified-row, variable widths) vs thumbnail (uniform square
  // cells, same look as the mobile carousel's own photoCellButton — see the
  // .photosThumbnailGrid render branch below) — thumbnail is the default
  // here (unlike AlbumPage's own isCompactView, which defaults to masonry/
  // gallery). Persisted the same way as AlbumPage's toggle. Not the
  // functional-updater form (v => !v) when toggling — react-use's
  // useLocalStorage (17.6.0) closes over a stale `state` in its own setter,
  // so a functional updater always toggles off the *first* render's value;
  // pass the negated value already in hand instead (same fix AlbumPage.tsx
  // uses).
  const [isCompactView = true, setIsCompactView] = useLocalStorage<boolean>(
    "book-editor-photos-compact",
    true,
  );
  const [isRemoveMode, setIsRemoveMode] = useState(false);
  const [toRemove, setToRemove] = useState<Set<string>>(new Set());
  const [isConfirmRemoveOpen, setIsConfirmRemoveOpen] = useState(false);
  const [previewPhotoId, setPreviewPhotoId] = useState<string | null>(null);

  // Justified-gallery row packing needs the grid's actual pixel width (see
  // justifiedLayout.ts / AlbumPage's identical pattern) — a callback ref
  // (not a plain useRef + useEffect(...,[])) since the grid only renders
  // once photoIds is non-empty, so a plain ref could still be null on the
  // very first measurable render.
  const [gridEl, setGridEl] = useState<HTMLDivElement | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  useEffect(() => {
    if (!gridEl) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setGridWidth(width);
    });
    observer.observe(gridEl);
    return () => observer.disconnect();
  }, [gridEl]);

  // The panel collapsing back down — via panelWrap's own swipe gesture, the
  // grab handle, or the shared tab-row button (which reads as "collapse"
  // rather than "close" for exactly as long as remove mode forces
  // `isExpanded` true, see onRemoveModeChange's own comment) — always exits
  // remove mode along with it, regardless of which of those three actually
  // triggered the collapse: they all funnel through this same `isExpanded`
  // prop dropping to false, so one effect covers all three instead of
  // wiring each gesture separately. Does NOT run the other direction
  // (isExpanded becoming true doesn't imply remove mode) — only reacts to
  // it going false while still actually in remove mode.
  useEffect(() => {
    if (!isExpanded && isRemoveMode) {
      setIsRemoveMode(false);
      setToRemove(new Set());
      onRemoveModeChange?.(false);
    }
    // Deliberately only watching isExpanded — isRemoveMode/onRemoveModeChange
    // are read fresh from the closure, not meant to re-trigger this effect
    // on their own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isExpanded]);

  const usedPhotoIds = useMemo(() => {
    const ids = new Set<string>();
    [book.frontCoverPage, book.backCoverPage, ...book.pages].forEach((page) => {
      page.photos?.forEach((photo) => {
        if (photo?.photoId) ids.add(photo.photoId);
      });
    });
    return ids;
  }, [book]);

  // The curated pool itself, before the "hide used" filter — used to tell
  // "nothing added to this book yet" apart from "added, but all placed".
  // Share sessions trust `curatedPhotoIds` outright, without the
  // `photosById[id]` existence check the owner's pool uses — a guest's own
  // pending add/remove is kept purely local until "Save" (see
  // BookContext's setCuratedPhotoIds), so a just-added photo may not be in
  // `photosById` yet even though it's valid; cell rendering already
  // resolves guest photos independently via usePhotoSignedUrl regardless.
  const curatedPoolIds = useMemo(() => {
    if (shareToken) return curatedPhotoIds ?? Object.keys(photosById);
    return curatedPhotoIds ? curatedPhotoIds.filter((id) => photosById[id]) : Object.keys(photosById);
  }, [curatedPhotoIds, photosById, shareToken]);

  // Photos are collapsed to a single entry only when their *content hash*
  // matches (an exact byte-for-byte match, computed server-side at upload
  // time) — filename+size alone isn't safe, since two genuinely different
  // photos (e.g. screenshots) can share both, which used to silently hide
  // real, distinct photos from the sidebar (and therefore from ever being
  // placed in the book). Photos with no hash (legacy uploads from before
  // this existed) are never merged with anything, since we can't verify
  // they're actually the same file.
  const photoIds = useMemo(() => {
    let ids = curatedPoolIds;
    if (hideUsed) ids = ids.filter((id) => !usedPhotoIds.has(id));
    ids = ids.sort((a, b) => {
      const timeA = photosById[a]?.createdAt ? new Date(photosById[a].createdAt!).getTime() : 0;
      const timeB = photosById[b]?.createdAt ? new Date(photosById[b].createdAt!).getTime() : 0;
      return sortOrder === "newest" ? timeB - timeA : timeA - timeB;
    });
    const seenHashes = new Set<string>();
    return ids.filter((id) => {
      const hash = photosById[id]?.contentHash;
      if (!hash) return true;
      if (seenHashes.has(hash)) return false;
      seenHashes.add(hash);
      return true;
    });
  }, [photosById, curatedPoolIds, hideUsed, usedPhotoIds, sortOrder]);

  // Same justified-gallery packing as AlbumPage, just at this sidebar's much
  // smaller scale (targetPhotoRowHeight above) — a guest's own just-added
  // photo may not be in `photosById` yet (see curatedPoolIds' own comment),
  // so falls back to a square aspect ratio rather than skipping it.
  const justifiedRows = useMemo(
    () =>
      computeJustifiedLayout(
        photoIds,
        (id) => {
          const w = photosById[id]?.width;
          const h = photosById[id]?.height;
          return w && h ? w / h : 1;
        },
        gridWidth,
        targetPhotoRowHeight(gridWidth),
        PHOTOS_GRID_GAP,
        PHOTOS_MIN_ITEM_WIDTH,
      ),
    [photoIds, photosById, gridWidth],
  );

  // Clicking an empty slot on the canvas (PrintBookPhoto's awaitPhoto) sends
  // WAIT_FOR_PHOTO, which the machine reflects here by bumping
  // `photoPromptPulse` (bookEditor.machine.ts) — a counter rather than a
  // boolean so every click gets its own signal, including a re-click of the
  // same slot or a different slot while a previous pulse is still playing.
  // Only used below to open the photo picker when the pool is still empty;
  // no visual feedback plays on the grid itself when photos already exist.
  const photoPromptPulse = useSelector(service, (state) => state.context.photoPromptPulse);
  const prevPhotoPromptPulseRef = useRef(photoPromptPulse);
  useEffect(() => {
    if (photoPromptPulse !== prevPhotoPromptPulseRef.current && canManagePhotos && photoIds.length === 0) {
      setIsPhotoSelectionOpen(true);
    }
    prevPhotoPromptPulseRef.current = photoPromptPulse;
  }, [photoPromptPulse, canManagePhotos, photoIds.length]);

  // Adds newly-picked photos to the existing curated pool instead of
  // replacing it — a no-op while unrestricted (curatedPhotoIds === null),
  // since every photo is already visible in that case. Share sessions are
  // the exception: a guest has no "whole library" fallback to be visible
  // in, so always track an explicit list there, even starting from a
  // never-set (null) pool — otherwise a guest's own upload could silently
  // fail to appear. Marks the draft dirty so "Save" picks it up (see
  // BooksService.confirmSharedUpload/setCuratedPhotoIdsByShare — a guest's
  // pool edits aren't persisted until Save, so the owner's "updated
  // elsewhere" notice fires once, not on every pool tweak).
  const handleAddPhotosConfirm = (newIds: string[]) => {
    if (shareToken) {
      setCuratedPhotoIds(Array.from(new Set([...(curatedPhotoIds ?? []), ...newIds])));
      markDirty();
    } else if (curatedPhotoIds) {
      setCuratedPhotoIds(Array.from(new Set([...curatedPhotoIds, ...newIds])));
    }
    setIsPhotoSelectionOpen(false);
  };

  const toggleRemoveMode = () => {
    const next = !isRemoveMode;
    setIsRemoveMode(next);
    setToRemove(new Set());
    onRemoveModeChange?.(next);
  };

  const toggleToRemove = (id: string) => {
    setToRemove((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleToRemoveAll = () => {
    setToRemove((prev) => (prev.size === photoIds.length ? new Set() : new Set(photoIds)));
  };

  // Removing a photo just narrows the curated pool — it stays in the
  // library, it just stops showing up here (and gets deselected).
  const confirmRemove = () => {
    const base = curatedPhotoIds ?? Object.keys(photosById);
    setCuratedPhotoIds(base.filter((id) => !toRemove.has(id)));
    if (shareToken) markDirty();
    setIsRemoveMode(false);
    setToRemove(new Set());
    setIsConfirmRemoveOpen(false);
    onRemoveModeChange?.(false);
  };

  return (
    <div
      className={panelStyles.accordion}
      style={
        useCarousel && !isRemoveMode
          ? { display: "flex", flexDirection: "column" }
          : { flex: 1, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column" }
      }
    >
      <div className={panelStyles.myPhotosToolbar}>
        {isRemoveMode ? (
          <div className={panelStyles.removeToolbarRow}>
            <span className={panelStyles.removeCountLabel}>
              {t("book_sidebar.tabPanels.photos.n_selected", "{{count}} selected", { count: toRemove.size })}
            </span>
            <button type="button" className={panelStyles.selectAllLink} onClick={toggleToRemoveAll}>
              {toRemove.size === photoIds.length && photoIds.length > 0
                ? t("book_sidebar.tabPanels.photos.deselect_all", "Deselect all")
                : t("book_sidebar.tabPanels.photos.select_all", "Select all")}
            </button>
          </div>
        ) : (
          // Desktop only — mobile drops this row entirely: "Add photos"
          // becomes the leading tile inside the photo strip/grid itself
          // (addPhotoTile below), and "Remove" moves in beside the sort
          // control in myPhotosFilters, icon-only, so the whole toolbar
          // fits on one compact row instead of two.
          !isMobile && (
            <div className={panelStyles.toolbarButtonsRow}>
              {canManagePhotos && (
                <button
                  type="button"
                  className={panelStyles.addPhotosButton}
                  onClick={() => setIsPhotoSelectionOpen(true)}
                >
                  <Plus size={16} />
                  {t("book_sidebar.tabPanels.photos.add_photos", "Add photos")}
                </button>
              )}
              {canManagePhotos && photoIds.length > 0 && (
                <button
                  type="button"
                  className={panelStyles.removeModeButton}
                  onClick={toggleRemoveMode}
                >
                  <Trash2 size={14} />
                  {t("book_sidebar.tabPanels.photos.remove_photos", "Remove photos")}
                </button>
              )}
            </div>
          )
        )}
        {!isRemoveMode && (
          <div className={panelStyles.myPhotosFilters}>
            <div className={panelStyles.toggleSwitch}>
              <button
                type="button"
                role="switch"
                aria-checked={hideUsed}
                className={panelStyles.wtoggle}
                data-checked={hideUsed}
                onClick={() => setHideUsed(!hideUsed)}
              >
                <span className={panelStyles.wtoggleKnob} />
              </button>
              <span className={panelStyles.toggleLabel} onClick={() => setHideUsed(!hideUsed)}>
                <EyeOff size={14} />
                {t("book_sidebar.tabPanels.photos.hide_used", "Hide used photos")}
              </span>
            </div>
            {/* Grouped together (not spread across myPhotosFilters' own
                space-between) so Remove sits tight beside Sort, not
                stranded in the middle of the row. */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {/* Mobile's own "Add photos" normally lives as the leading +
                  tile inside the photo grid/carousel below — but that grid
                  doesn't render at all once photoIds is empty (no curated
                  photos, or everything's filtered out by "Hide used"), so
                  without this there'd be no way to add more from here. Sits
                  left of Sort (not right, where Remove sits when there are
                  photos) so it reads as the row's own leading action, same
                  side as the grid's own + tile would be. */}
              {isMobile && canManagePhotos && photoIds.length === 0 && (
                <button
                  type="button"
                  className={panelStyles.addIconButton}
                  onClick={() => setIsPhotoSelectionOpen(true)}
                  aria-label={t("book_sidebar.tabPanels.photos.add_photos", "Add photos")}
                  title={t("book_sidebar.tabPanels.photos.add_photos", "Add photos")}
                >
                  <Plus size={16} />
                </button>
              )}
              <label
                className={classNames(panelStyles.sortSelectLabel, panelStyles.sortSelectLabel_iconOnly)}
                title={t("book_sidebar.tabPanels.photos.sort_label", "Sort")}
              >
                <ArrowUpDown size={14} />
                <select
                  className={classNames(panelStyles.sortSelect, panelStyles.sortSelect_iconOnly)}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")}
                >
                  <option value="newest">{t("book_sidebar.tabPanels.photos.sort_newest", "Newest first")}</option>
                  <option value="oldest">{t("book_sidebar.tabPanels.photos.sort_oldest", "Oldest first")}</option>
                </select>
              </label>
              {/* Masonry/thumbnail view toggle — only meaningful once the
                  wrapping grid itself is showing (mobile's collapsed carousel
                  is neither view, it's its own fixed 2-row strip). */}
              {!useCarousel && (
                <button
                  type="button"
                  className={panelStyles.viewToggleButton}
                  onClick={() => setIsCompactView(!isCompactView)}
                  aria-pressed={isCompactView}
                  aria-label={
                    isCompactView
                      ? t("book_sidebar.tabPanels.photos.view_masonry", "Switch to masonry view")
                      : t("book_sidebar.tabPanels.photos.view_thumbnail", "Switch to thumbnail view")
                  }
                  title={
                    isCompactView
                      ? t("book_sidebar.tabPanels.photos.view_masonry", "Switch to masonry view")
                      : t("book_sidebar.tabPanels.photos.view_thumbnail", "Switch to thumbnail view")
                  }
                >
                  {isCompactView ? <LayoutPanelTop size={14} /> : <LayoutGrid size={14} />}
                </button>
              )}
              {isMobile && canManagePhotos && photoIds.length > 0 && (
                <button
                  type="button"
                  className={panelStyles.removeIconButton}
                  onClick={toggleRemoveMode}
                  aria-label={t("book_sidebar.tabPanels.photos.remove_photos", "Remove photos")}
                  title={t("book_sidebar.tabPanels.photos.remove_photos", "Remove photos")}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <div style={useCarousel && !isRemoveMode ? undefined : { flex: 1, minHeight: 0, overflowY: "auto" }}>
        {photoIds.length === 0 ? (
          <EmptyPage
            title={
              hideUsed && curatedPoolIds.length > 0
                ? t("book_sidebar.tabPanels.photos.all_used", "All your photos are already used")
                : t("book_sidebar.tabPanels.photos.no_photos", "No photos yet")
            }
            illustration={Illustrations.PhotosEmpty}
          >
            <p className={panelStyles.panelHint}>
              {isMobile
                ? t("book_sidebar.tabPanels.photos.no_photos_hint_mobile", "Tap the + tile to add photos.")
                : hideUsed && curatedPoolIds.length > 0
                  ? t(
                      "book_sidebar.tabPanels.photos.all_used_hint",
                      "You can add more by clicking \"Add photos\".",
                    )
                  : t(
                      "book_sidebar.tabPanels.photos.no_photos_hint",
                      "You can add photos by clicking \"Add photos\".",
                    )}
            </p>
          </EmptyPage>
        ) : useCarousel && !isRemoveMode ? (
          <div style={{ position: "relative" }}>
            <ul key={photoPromptPulse} ref={photosScroll.ref} className={panelStyles.photosCarousel}>
              {canManagePhotos && (
                <li className={panelStyles.photosCarouselCell}>
                  <button
                    type="button"
                    className={panelStyles.addPhotoTile}
                    onClick={() => setIsPhotoSelectionOpen(true)}
                    aria-label={t("book_sidebar.tabPanels.photos.add_photos", "Add photos")}
                  >
                    <Plus size={22} />
                  </button>
                </li>
              )}
              {photoIds.map((photoId) => (
                <li key={photoId} className={panelStyles.photosCarouselCell}>
                  <ClickablePhotoCell photoId={photoId} setPreview={setPreviewPhotoId} />
                </li>
              ))}
            </ul>
            <ScrollFadeEdges canScrollLeft={photosScroll.canScrollLeft} canScrollRight={photosScroll.canScrollRight} />
          </div>
        ) : (
          // Extra bottom padding while removing (mobile only — desktop's
          // own removeFooter is a normal flow sibling, not fixed, so it
          // already reserves its own space): removeFooter is position:fixed
          // there now (see its own CSS comment), so it no longer pushes
          // this scrollable content up out of its way on its own — without
          // this, the fixed footer would sit on top of (and hide) however
          // many photo rows happen to scroll to the very bottom.
          <div style={{ padding: isMobile && isRemoveMode ? "8px 0 76px" : "8px 0" }}>
            {/* Own leading square, sized to match a row's height, rather than
                folded into the justified computation below — it's not a
                photo (no aspect ratio to pack), so it can't take part in
                computeJustifiedLayout's row-filling itself. */}
            {isMobile && canManagePhotos && !isRemoveMode && (
              <div style={{ padding: "0 8px 8px" }}>
                <button
                  type="button"
                  className={panelStyles.addPhotoTile}
                  onClick={() => setIsPhotoSelectionOpen(true)}
                  aria-label={t("book_sidebar.tabPanels.photos.add_photos", "Add photos")}
                  style={{ width: targetPhotoRowHeight(gridWidth), height: targetPhotoRowHeight(gridWidth), flex: "none" }}
                >
                  <Plus size={22} />
                </button>
              </div>
            )}
            {isCompactView ? (
              // Uniform square cells, same look as the mobile carousel's own
              // photoCellButton (photosCarousel below) — just wrapped into a
              // full multi-row grid instead of a fixed 2-row horizontal
              // scroll strip. No width/height override needed: photoCellButton
              // itself is width:100%/aspect-ratio:1, so it fills whatever
              // fixed-size grid cell .photosThumbnailGrid gives it.
              <div className={panelStyles.photosThumbnailGrid} style={{ padding: "0 8px" }}>
                {photoIds.map((photoId) =>
                  isRemoveMode ? (
                    <RemovablePhotoCell
                      key={photoId}
                      photoId={photoId}
                      selected={toRemove.has(photoId)}
                      onToggle={() => toggleToRemove(photoId)}
                      setPreview={setPreviewPhotoId}
                    />
                  ) : isMobile ? (
                    <ClickablePhotoCell key={photoId} photoId={photoId} setPreview={setPreviewPhotoId} />
                  ) : (
                    <DraggablePhotoCell key={photoId} photoId={photoId} idPrefix="album" setPreview={setPreviewPhotoId} />
                  ),
                )}
              </div>
            ) : (
              // Justified-gallery layout (variable photo widths per row),
              // same technique as AlbumPage/SharedAlbumPage's
              // computeJustifiedLayout, just at this sidebar's much smaller
              // scale — see targetPhotoRowHeight above.
              <div
                ref={setGridEl}
                className={panelStyles.photosJustifiedGrid}
                style={{ padding: "0 8px" }}
              >
                {justifiedRows.map((row, i) => (
                  <div
                    key={i}
                    className={panelStyles.photosJustifiedRow}
                    style={{
                      gap: PHOTOS_GRID_GAP,
                      marginBottom: i === justifiedRows.length - 1 ? 0 : PHOTOS_GRID_GAP,
                    }}
                  >
                    {row.items.map(({ photo: photoId, width, height }) =>
                      isRemoveMode ? (
                        <RemovablePhotoCell
                          key={photoId}
                          photoId={photoId}
                          selected={toRemove.has(photoId)}
                          onToggle={() => toggleToRemove(photoId)}
                          style={{ width, height }}
                          setPreview={setPreviewPhotoId}
                        />
                      ) : isMobile ? (
                        <ClickablePhotoCell key={photoId} photoId={photoId} style={{ width, height }} setPreview={setPreviewPhotoId} />
                      ) : (
                        <DraggablePhotoCell key={photoId} photoId={photoId} idPrefix="album" style={{ width, height }} setPreview={setPreviewPhotoId} />
                      ),
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {isRemoveMode && (
        <div className={panelStyles.removeFooter}>
          <button type="button" className={panelStyles.removeFooterCancel} onClick={toggleRemoveMode}>
            {t("common:cancel", "Cancel")}
          </button>
          <button
            type="button"
            className={panelStyles.removeFooterConfirm}
            disabled={toRemove.size === 0}
            onClick={() => setIsConfirmRemoveOpen(true)}
          >
            {t("book_sidebar.tabPanels.photos.remove_n", "Remove ({{count}})", { count: toRemove.size })}
          </button>
        </div>
      )}
      {isConfirmRemoveOpen && (
        <ConfirmDeleteModal
          title={t("book_sidebar.tabPanels.photos.remove_confirm_title", "Are you sure?")}
          description={t(
            "book_sidebar.tabPanels.photos.remove_confirm_desc",
            "Once you remove a photo, it will disappear from this list. If you want to reuse it, you will have to select it again from the photo gallery.",
          )}
          confirmLabel={t("book_sidebar.tabPanels.photos.remove_n", "Remove ({{count}})", { count: toRemove.size })}
          mobileConfirmLabel={t("common:remove", "Remove")}
          onConfirm={confirmRemove}
          onClose={() => setIsConfirmRemoveOpen(false)}
        />
      )}
      <AnimatePresence>
        {canManagePhotos && isPhotoSelectionOpen && (
          <PhotoSelectionModal
            initialSelectedIds={curatedPhotoIds ?? Object.keys(photosById)}
            onConfirm={handleAddPhotosConfirm}
            onRemove={(photoIds) => {
              const base = curatedPhotoIds ?? Object.keys(photosById);
              const toRemove = new Set(photoIds);
              setCuratedPhotoIds(base.filter((id) => !toRemove.has(id)));
            }}
            onSkip={() => setIsPhotoSelectionOpen(false)}
            shareToken={shareToken}
            albumId={albumId ?? undefined}
          />
        )}
      </AnimatePresence>
      {previewPhotoId && (
        <PhotoPreviewFlyout
          photoId={previewPhotoId}
          isMobile={isMobile}
          anchorLeft={gridEl ? gridEl.getBoundingClientRect().right : null}
        />
      )}
    </div>
  );
};

// ─── Panel: Layouts ───────────────────────────────────────────────────────────

const getPhotoCount = (layoutId: string): number => {
  const m = layoutId.match(/^(\d+)photos?/);
  return m ? parseInt(m[1]) : 0;
};

const groupLayouts = (layouts: string[]) => {
  const groups: { count: number; ids: string[] }[] = [];
  for (const id of layouts) {
    const count = getPhotoCount(id);
    const last = groups[groups.length - 1];
    if (!last || last.count !== count) groups.push({ count, ids: [id] });
    else last.ids.push(id);
  }
  return groups;
};

const photoGroupLabel = (count: number) =>
  count === 0 ? "Texte" : count === 1 ? "1 Photo" : `${count} Photos`;

// Mobile-only tap affordance for expanding PanelLayouts'/PanelMyAlbums' own
// carousel into the full vertical grid — a plain tap, complementing (not
// replacing) panelWrap's own swipe-up gesture for people who don't discover
// or don't want to swipe. Rendered by CoverEditorScreen/PageEditorScreen
// themselves (not EditSidebar) as a sibling sitting right on the seam
// between their own preview dots/page-nav row and panelWrap, same as
// before. Only shown while collapsed (`expanded` is owned by whichever
// screen renders it, via `isLayoutExpanded`) — once expanded, the same
// affordance already exists as the ChevronDown/collapse button in
// EditSidebar's own tab row, so showing this too would be two different
// controls for two different things sitting right on top of each other.
type PanelExpandToggleProps = {
  onExpand: () => void;
};

export const PanelExpandToggle = ({ onExpand }: PanelExpandToggleProps) => {
  const { t } = useTranslation("print");
  return (
    <motion.div
      className={panelStyles.panelExpandToggleRow}
      // Slide in from above / out back the same way when the Layout tab
      // itself is entered/left (see the <AnimatePresence> at the call
      // site) — same spring as BookEditorToolbar's own show/hide.
      initial={{ y: "-100%", opacity: 0.95 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: "-100%", opacity: 0.95 }}
      transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
    >
      <button
        type="button"
        className={panelStyles.panelExpandToggle}
        onClick={onExpand}
        aria-label={t("book_sidebar.tabPanels.layout.expand", "Agrandir")}
      >
        <ChevronUp size={16} />
      </button>
    </motion.div>
  );
};

type PanelLayoutsProps = {
  // Owned by CoverEditorScreen/PageEditorScreen (their own isLayoutExpanded,
  // flipped by panelWrap's own swipe-up/down gesture there), threaded down
  // through EditSidebar as a plain prop.
  isExpanded?: boolean;
};

const PanelLayouts = ({ isExpanded = false }: PanelLayoutsProps = {}) => {
  const scrollContainerRef = useRef<HTMLDivElement | HTMLUListElement>(null);
  const { t } = useTranslation("print");
  const { bookModel } = useBookContext();
  const { allPages } = useBookData();
  const { setLayoutForAllPages } = useBookActions();
  const { service } = useBookEditorContext();
  const ctxEditLayout = useSelector(service, (s) => s.context.editLayout);
  const isMobile = useMedia("(max-width: 1023px)");
  const [filterState, setFilterState] = useState({ current: null as number | null, prev: null as number | null });
  const filterCount = filterState.current;

  if (!ctxEditLayout) return null;

  const layouts = layoutById(bookModel.product.id);
  const isCover = ctxEditLayout.pageIndex === "frontCover" || ctxEditLayout.pageIndex === "backCover";
  const pageType = ctxEditLayout.pageIndex === "frontCover" ? "front"
    : ctxEditLayout.pageIndex === "backCover" ? "back" : "pages";
  const product = bookModel.product as any;
  const possibleLayouts = product[pageType]?.possibleLayouts ?? [];
  const page = allPages[ctxEditLayout.pageIndex];
  // Mobile defaults to the horizontal carousel — content pages go through
  // the same combined design-carousel flow as covers (see combinedCoverView)
  // — but the drag handle below lets it switch to the same full vertical
  // grid desktop uses, so a long layout list isn't stuck peeking sideways.
  const useCarousel = isMobile && !isExpanded;
  const layoutScroll = useHorizontalScrollEdges<HTMLUListElement>();

  const applyLayout = (layoutId: string) => {
    service.send({ type: "UPDATE_LAYOUT", newLayoutId: layoutId });
    if (isMobile) {
      service.send({ type: "RESOLVE_EDIT_LAYOUT_MODE" });
      service.send("EDIT_LAYOUT", { pageIndex: ctxEditLayout.pageIndex, layoutId });
    } else {
      service.send({ type: "RESOLVE_EDIT_LAYOUT_MODE" });
      service.send("EDIT_LAYOUT", { pageIndex: ctxEditLayout.pageIndex, layoutId });
      scrollBookPageIntoView(ctxEditLayout.pageIndex);
    }
  };

  const aspectRatio = product[pageType]
    ? `${product[pageType].size.width} / ${product[pageType].size.height}`
    : "1";

  const renderCell = (layoutId: string, groupStartCount?: number) => {
    const isSelected = layoutId === ctxEditLayout.layoutId;
    return (
      <li
        key={layoutId}
        data-group-start={groupStartCount}
        className={classNames(
          panelStyles.layoutCell,
          useCarousel && panelStyles.layoutCarouselCell,
          isSelected && panelStyles.layoutCell_selected,
        )}
        style={{ aspectRatio }}
      >
        <label className={panelStyles.thumbnailLabel}>
          <BookPageContextProvider
            page={{
              ...page,
              layout: { id: layoutId },
              // Matches setPageLayout's own reset: picking any of these
              // Classique thumbnails clears a themed backgroundTexture
              // along with coverTemplateId, so the preview shouldn't keep
              // showing the current theme's motif (e.g. "Mariage Floral
              // 2"'s floral1-front) bleeding into every unrelated layout —
              // it'd be gone the moment this thumbnail is actually picked.
              backgroundTexture: page.coverTemplateId ? null : page.backgroundTexture,
            }}
            pageIndex={ctxEditLayout.pageIndex}
          >
            <ThumbnailPageLayout recropToDefault />
          </BookPageContextProvider>
          {isSelected && (
            <span className={panelStyles.selectedMark} aria-hidden>
              <Check size={14} strokeWidth={3} />
            </span>
          )}
          <input
            type="radio"
            name="layout"
            value={layoutId}
            checked={isSelected}
            className={panelStyles.layoutInput}
            onChange={() => applyLayout(layoutId)}
            onClick={() => applyLayout(layoutId)}
            aria-label={layoutId}
          />
        </label>
      </li>
    );
  };

  const allGroups = isCover ? [] : groupLayouts(possibleLayouts);
  const allCounts = [...new Set(allGroups.map((g) => g.count))];
  const hasZero = allCounts.includes(0);
  const availableCounts = allCounts.filter((c) => c > 0);
  const filterButtons = [
    ...(hasZero ? [{ label: "0", value: 0 }] : []),
    ...availableCounts.filter((c) => c <= 4).map((c) => ({ label: String(c), value: c })),
    ...(availableCounts.some((c) => c >= 5) ? [{ label: "5+", value: 5 }] : []),
  ];
  const visibleGroups = filterCount === null
    ? allGroups
    : allGroups.filter((g) => filterCount <= 4 ? g.count === filterCount : g.count >= 5);

  const filterRow = !isCover && filterButtons.length > 0 && (
    <div className={panelStyles.photoFilter}>
      <span className={panelStyles.photoFilterLabel}>Photos</span>
      {filterButtons.map(({ label, value }) => (
        <button
          key={value}
          className={classNames(
            panelStyles.photoFilterBtn,
            filterCount === value && panelStyles.photoFilterBtn_active,
          )}
          onClick={() => {
            setFilterState((s) => ({
              prev: s.current,
              current: s.current === value ? null : value,
            }));
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const getOrder = (val: number | null) => (val === null ? -1 : val);
  const direction = getOrder(filterState.current) > getOrder(filterState.prev) ? 1 : -1;

  const renderGrid = () => (
    <ul className={panelStyles.layoutGrid}>
      {isCover
        ? possibleLayouts.map((layoutId: string) => renderCell(layoutId))
        : visibleGroups.map(({ count, ids }) => (
            <React.Fragment key={count}>
              <li data-group-title={count} className={panelStyles.layoutGroupTitle}>
                {photoGroupLabel(count)}
              </li>
              {ids.map((layoutId) => renderCell(layoutId))}
            </React.Fragment>
          ))
      }
    </ul>
  );

  if (isMobile) {
    return (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {filterRow}
        <div style={useCarousel ? undefined : { position: "relative", flex: 1, overflow: "hidden" }}>
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={filterCount ?? "all"}
              custom={direction}
              variants={designPanelSlideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.22, ease: "easeInOut" }}
            >
              {useCarousel ? (
                <div style={{ position: "relative" }}>
                  <ul
                    // Two independent refs need this same node — the
                    // existing scrollContainerRef (pointer-arming/scroll-
                    // boundary logic elsewhere in this file) and the new
                    // edge-fade hook's own ref — a DOM element only takes
                    // one `ref` prop, so this callback just writes both.
                    ref={(node) => {
                      scrollContainerRef.current = node as any;
                      layoutScroll.ref.current = node;
                    }}
                    className={panelStyles.layoutCarousel}
                  >
                    {isCover
                      ? possibleLayouts.map((layoutId: string) => renderCell(layoutId))
                      : visibleGroups.flatMap((g) => g.ids.map((id, index) => renderCell(id, index === 0 ? g.count : undefined)))}
                  </ul>
                  <ScrollFadeEdges
                    canScrollLeft={layoutScroll.canScrollLeft}
                    canScrollRight={layoutScroll.canScrollRight}
                  />
                </div>
              ) : (
                <div
                  ref={scrollContainerRef as any}
                  style={{ overflowY: "auto", padding: "8px" }}
                >
                  {renderGrid()}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {filterRow}
      <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={filterCount ?? "all"}
            custom={direction}
            variants={designPanelSlideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.22, ease: "easeInOut" }}
            style={{ position: "absolute", inset: 0, overflowY: "auto", padding: "8px" }}
            ref={scrollContainerRef as any}
          >
            {renderGrid()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

// ─── Sidebar ──────────────────────────────────────────────────────────────────

type Props = { className?: string };

type LayoutSubTab = "classic" | "thematic";
// Slide direction matches the tab order: moving right (Layout → Background)
// enters from the right and exits left; moving left does the reverse.
const designPanelSlideVariants = {
  enter: (direction: number) => ({ x: direction > 0 ? "100%" : "-100%", opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction > 0 ? "-100%" : "100%", opacity: 0 }),
};

// Desktop's equivalent of the mobile carousel above, one level up: sliding
// between the "no page selected" photo library and whichever tab is active
// (and between tabs themselves), instead of the hard cut it used to be.
// "photos" stands for the `!ctxEditLayout` PanelMyAlbums view. Deliberately
// NOT machine context (unlike activeTab/designPanel/textSubTab below) — it's
// a pure function of ctxEditLayout (a different machine's context) and
// activeTab, recomputed at render time; storing it as context would mean
// every future activeTab-touching transition has to remember to also
// recompute this in its own assign, with no compile-time guard if it's
// forgotten. A local derived value can't go stale that way.
type SidebarView = "photos" | EditTab;
const SIDEBAR_VIEW_ORDER: SidebarView[] = ["photos", "layout", "background", "text"];

type EditSidebarProps = {
  // Mobile only — closes the whole full-screen flow (CoverEditorScreen or
  // PageEditorScreen). Rendered to the right of the Layout/(Background/)
  // Text carousel instead of a separate header above it (neither screen
  // has one for the normal design view — see combinedCoverView below).
  onClose?: () => void;
  // Mobile only — both owned by CoverEditorScreen/PageEditorScreen (not
  // local state here) and passed straight through, unmodified, to
  // PanelLayouts/PanelMyAlbums. isLayoutExpanded is flipped by panelWrap's
  // own swipe-up/down gesture there (its grab handle), not a button here.
  // Deliberately NOT re-wrapped in a local state + effect: that extra hop
  // used to lag a tick behind, which is what made the panelWrap height
  // transition look like it snapped between two states instead of
  // animating smoothly.
  isLayoutExpanded?: boolean;
  onLayoutExpandedChange?: (expanded: boolean) => void;
  // Mobile only — lets CoverEditorScreen/PageEditorScreen know whether the
  // Layout/Photos carousel icon is active, so their own panelWrap grab
  // handle knows whether the swipe-to-expand gesture applies right now
  // (Background/Text/the slot photo-options panel have no expanded state).
  // designPanel itself (which this is derived from) lives in
  // sidebarNavService, only reachable here.
  onLayoutTabActiveChange?: (active: boolean) => void;
  // Mobile only — forwarded straight through to PanelMyAlbums' own prop of
  // the same name (see its own comment). CoverEditorScreen/PageEditorScreen
  // use it to force isLayoutExpanded true the moment remove mode starts.
  onRemoveModeChange?: (active: boolean) => void;
  // Mobile only — "•••" button next to the close/collapse one, opening
  // CoverEditorScreen/PageEditorScreen's own More-options sheet (Clear /
  // Delete / Move — the latter two content-page-only, see each screen's
  // own isCover gating). Kept as a single opaque callback rather than
  // threading Clear/Delete/Move themselves through here — this component
  // has no business knowing what that sheet contains, only that a button
  // should open it. Omitted entirely (undefined) hides the button, same
  // convention as onClose above.
  onOpenMoreOptions?: () => void;
};

export const EditSidebar = ({
  onClose,
  isLayoutExpanded = false,
  onLayoutExpandedChange,
  onLayoutTabActiveChange,
  onRemoveModeChange,
  onOpenMoreOptions,
}: EditSidebarProps = {}) => {
  const { t } = useTranslation("print");
  const isMobile = useMedia("(max-width: 1023px)");
  const { bookModel, shareToken, sharePermission } = useBookContext();
  const { service } = useBookEditorContext();
  const { service: sidebarNavService } = useSidebarNavContext();
  const { allPages } = useBookData();
  const { setLayoutForAllPages } = useBookActions();
  const liveEditLayout = useSelector(service, (s) => s.context.editLayout);
  // Mobile only: this instance lives inside CoverEditorScreen, which
  // BookSidebar now slides out (see its "cover-flow" AnimatePresence)
  // *after* `editLayout` has already cleared in that same render — without
  // freezing the last value here, this would flip to the PanelMyAlbums
  // fallback below and flash the add/remove-photo panel underneath the
  // still-closing screen. Desktop's instance never unmounts across page
  // selections, so it must stay live there — freezing it would leave the
  // old tabs stuck showing forever instead of correctly falling back to
  // PanelMyAlbums when nothing is being edited.
  const lastEditLayoutRef = useRef(liveEditLayout);
  if (liveEditLayout) lastEditLayoutRef.current = liveEditLayout;
  const ctxEditLayout = isMobile ? (liveEditLayout ?? lastEditLayoutRef.current) : liveEditLayout;
  // "add_photos" guests may reword text but not touch layout/background/
  // font/colour — the server locks all of that (PAGE_STRUCTURE_KEYS), so
  // those tabs are hidden entirely rather than shown-then-rejected.
  const canEditStructure = !shareToken || sharePermission === "edit";
  // Same permission gate PanelMyAlbums itself uses — a "preview"-tier share
  // guest can look but not place photos. Declared up here (not just beside
  // the tabs array below) since the SYNC_TAB_AVAILABILITY effect above that
  // also needs it, to avoid defaulting a freshly opened page to a Photos
  // tab that wouldn't even be in that guest's tabs array.
  const canManagePhotos = !shareToken || sharePermission !== "preview";
  const [layoutSubTab, setLayoutSubTab] = useState<LayoutSubTab>("classic");
  // Same slide-direction convention as backgroundTabSlideVariants/
  // designPanelSlideVariants: moving right (Classique → Thématique) enters
  // from the right and exits left, moving left does the reverse.
  const [layoutSubTabDirection, setLayoutSubTabDirection] = useState(1);
  const changeLayoutSubTab = (tab: LayoutSubTab) => {
    setLayoutSubTabDirection(tab === "thematic" ? 1 : -1);
    setLayoutSubTab(tab);
  };

  // activeTab/designPanel/textSubTab and their slide directions all live in
  // sidebarNavMachine now (see Context/sidebarNav.machine.ts) — a sibling
  // XState machine dedicated to sidebar/panel navigation, kept separate from
  // the business-logic bookEditorMachine above. useSelector per field (not
  // one selector returning an object) keeps each read independently
  // fine-grained, so e.g. a textSubTab change doesn't re-render everything
  // that only reads activeTab.
  const activeTab = useSelector(sidebarNavService, (s) => s.context.activeTab);
  const designPanel = useSelector(sidebarNavService, (s) => s.context.designPanel);
  const { setSelectedPageIndex } = useBookEditorUI();
  // Photos reuses PanelMyAlbums as-is, including its click-to-add cells
  // (DraggablePhotoCell/ClickablePhotoCell), which target whatever
  // BookEditorUIContext's selectedPageIndex currently is — normally set by
  // clicking a page on the canvas (BookPage.tsx). Inside this per-page
  // editor there's no ambiguity about which page that should be, so this
  // just points it at the page already being edited for as long as the
  // Photos carousel icon is active, and lets go on unmount rather than
  // leaving it pointed at a page the user may have since navigated away
  // from.
  useEffect(() => {
    if (designPanel !== "photos" || !ctxEditLayout) return;
    setSelectedPageIndex(ctxEditLayout.pageIndex);
    return () => setSelectedPageIndex(null);
  }, [designPanel, ctxEditLayout, setSelectedPageIndex]);
  const designPanelDirection = useSelector(sidebarNavService, (s) => s.context.designPanelDirection);
  const textSubTab = useSelector(sidebarNavService, (s) => s.context.textSubTab);
  const textSubTabDirection = useSelector(sidebarNavService, (s) => s.context.textSubTabDirection);

  // Thin wrappers keep every call site below (onClick={() => switchDesignPanel(...)}
  // etc.) unchanged — only the body now sends a machine event instead of
  // calling a setState pair directly.
  const switchDesignPanel = (panel: DesignPanel) => sidebarNavService.send({ type: "SWITCH_DESIGN_PANEL", panel });
  const switchTextSubTab = (tab: TextSubTab) => sidebarNavService.send({ type: "SWITCH_TEXT_SUB_TAB", tab });
  const openTextSubTabs = () => sidebarNavService.send("OPEN_TEXT_SUB_TABS");
  const closeTextSubTabs = () => sidebarNavService.send("CLOSE_TEXT_SUB_TABS");

  const layouts = layoutById(bookModel.product.id);
  const currentLayout = ctxEditLayout ? layouts[ctxEditLayout.layoutId] : undefined;
  const hasTextSlot = (currentLayout?.texts?.length ?? 0) > 0;
  const isCover = ctxEditLayout?.pageIndex === "frontCover" || ctxEditLayout?.pageIndex === "backCover";
  // Mobile-only: layout + (background, cover only) + (title) text collapse
  // into one combined "Design"-style icon carousel, exactly the same for a
  // regular content page as for a cover — any mobile EditSidebar render
  // with an active ctxEditLayout is, by construction, already inside one
  // of the two full-screen flows (CoverEditorScreen or PageEditorScreen —
  // see BookSidebar.tsx's own routing), so this only ever needs to check
  // isMobile. The Background carousel button itself stays isCover-gated
  // further down (content pages never get background editing). Desktop
  // keeps the original Layout/Background/Text tab split unchanged.
  const combinedCoverView = isMobile;

  useEffect(() => {
    // The expand-to-grid toggle is shared by every combined-carousel icon —
    // PanelLayouts' "Classique" tab, PanelCoverThemes' "Thématique" one,
    // Photos (PanelMyAlbums' own isExpanded), PanelBackground's colour/motif
    // carousels, and PanelText's font/colour/overlay-colour carousels — all
    // default to the same compact mobile carousel and expand to the same
    // full vertical grid, regardless of which one is currently showing, so
    // this no longer needs to gate on `designPanel` at all: the grab
    // handle/swipe-to-expand/expand button are available from any tab, not
    // just Layout and Photos. Reusing one shared expanded flag across all of
    // them (rather than a separate one per icon) is deliberate — they're
    // mutually exclusive (only one shows at a time) and it's already reset
    // on every page change (PageEditorScreen/CoverEditorScreen's own
    // isLayoutExpanded effect), so nothing stays stuck open across an
    // unrelated switch for long.
    onLayoutTabActiveChange?.(combinedCoverView);
  }, [combinedCoverView, onLayoutTabActiveChange]);

  // Reset/clamp the active tab whenever a (possibly different) page enters
  // edit mode, or the current tab becomes unavailable (e.g. switching to a
  // layout without a text slot, a content page where the background tab
  // doesn't apply, or a cover's background/text tabs collapsing away under
  // combinedCoverView) — the branching itself lives in the machine
  // (SYNC_TAB_AVAILABILITY), including consuming/clearing whatever
  // PrintBookText's SET_PENDING_OPEN_TEXT left pending (replaces
  // pendingOpenTextRef) so a title click jumps straight to Text instead of
  // flashing Layout first. layoutSubTab / prevPageIndexRef stay local (out
  // of this migration's scope — its only consumer is a commented-out TODO
  // pending thematic layouts), gated on the same "did the page actually
  // change" check as before.
  const prevPageIndexRef = useRef<PageIndex | null>(null);
  useEffect(() => {
    if (!ctxEditLayout) {
      prevPageIndexRef.current = null;
      return;
    }
    if (prevPageIndexRef.current !== ctxEditLayout.pageIndex) {
      prevPageIndexRef.current = ctxEditLayout.pageIndex;
      setLayoutSubTab(allPages[ctxEditLayout.pageIndex]?.coverTemplateId ? "thematic" : "classic");
      sidebarNavService.send("RESET_DESIGN_PANEL");
    }
    sidebarNavService.send({
      type: "SYNC_TAB_AVAILABILITY",
      pageIndex: ctxEditLayout.pageIndex,
      hasTextSlot,
      isCover,
      combinedCoverView,
      canEditStructure,
      canManagePhotos,
    });
  }, [ctxEditLayout, hasTextSlot, isCover, combinedCoverView, canEditStructure, canManagePhotos, allPages, sidebarNavService]);

  // Which "view" is currently showing — the photo library (no page being
  // edited, keyed off `editLayout` alone like BookSidebar's own isCoverFlow
  // gate, rather than matchLayoutMode's idle/transitionTo check, which used
  // to flip false as soon as CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION moved
  // the machine into EDIT_LAYOUT.transitionFrom — still ~250ms before
  // `editLayout` itself is cleared, flashing PanelMyAlbums underneath the
  // still-closing CoverEditorScreen on mobile) or one of the tabs. Slide
  // direction mirrors SIDEBAR_VIEW_ORDER's left-to-right layout, same as
  // designPanelDirection does for the mobile carousel above.
  const sidebarView: SidebarView = !ctxEditLayout ? "photos" : activeTab;
  const prevSidebarViewRef = useRef<SidebarView>(sidebarView);
  const sidebarViewDirection = computeDirection(SIDEBAR_VIEW_ORDER, prevSidebarViewRef.current, sidebarView);
  useEffect(() => {
    prevSidebarViewRef.current = sidebarView;
  }, [sidebarView]);

  const layoutSubTabs = [
    { id: "classic", label: t("book_sidebar.tabPanels.layout.classic", "Classique"), icon: <LayoutTemplate size={16} /> },
    { id: "thematic", label: t("book_sidebar.tabPanels.layout.thematic", "Thématique"), icon: <Sparkles size={16} /> },
  ];

  // Mobile cover: layout + background + text collapse into one combined
  // "Design" tab (see combinedCoverView / the render below) instead of
  // separate tabs. Desktop (and non-cover pages) keep the original
  // Layout/Background/Text tab split unchanged.
  const tabs = [
    ...(canEditStructure
      ? [{
          id: "layout",
          label: combinedCoverView
            ? t("book_sidebar.tabPanels.layout.tab_cover", "Design")
            : t("book_sidebar.tabPanels.layout.tab", "Layout"),
          icon: <LayoutTemplate size={16} />,
        }]
      : []),
    ...(isCover && canEditStructure && !combinedCoverView
      ? [{ id: "background", label: t("book_sidebar.tabPanels.background.tab", "Background"), icon: <Palette size={16} /> }]
      : []),
    ...(hasTextSlot && !combinedCoverView
      ? [{ id: "text", label: t("book_sidebar.tabPanels.text.tab", "Text"), icon: <Type size={16} /> }]
      : []),
  ];

  return (
    <>
      {/* Combined cover view (mobile) gets its own dedicated Back/Validate
          header from CoverEditorScreen instead, and has nothing to put in
          the title row or tabs row below (a single "Design" tab hides the
          tab bar, and "Apply to all" doesn't apply to covers) — so this
          whole wrapper would just be dead empty space there. */}
      {ctxEditLayout && !combinedCoverView && (
      <div className={sidebarStyles.headerWrapper}>
        <div className={sidebarStyles.titleRow}>
          <h2 className={classNames("ds-title-s", sidebarStyles.header_noUpload)} id="book-sidebar-title">
            {t("book_sidebar.tabPanels.edit.title", "Edit page")}
          </h2>
          <button
            className={sidebarStyles.tabsHeaderBackButton}
            onClick={() => service.send("CANCEL_EDIT_LAYOUT_MODE")}
            aria-label={t("common:back", "Back")}
          >
            <ChevronLeft size={20} />
          </button>
          {!isMobile && (
            <button
              className={sidebarStyles.tabsHeaderCloseButton}
              onClick={() => service.send("CANCEL_EDIT_LAYOUT_MODE")}
              aria-label={t("common:close", "Close")}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div className={sidebarStyles.tabsRow}>
          {/* A single tab (e.g. "add_photos"-tier guests only ever get
              "Text", since layout/background are hidden) has nothing to
              switch between — showing the bar would just be a lone,
              unclickable-feeling button. */}
          {tabs.length > 1 && (
            <SidebarTabs
              tabs={tabs}
              activeTab={activeTab}
              onChange={(id) => sidebarNavService.send({ type: "SWITCH_ACTIVE_TAB", tab: id as EditTab })}
            />
          )}
          {!isCover && ctxEditLayout && canEditStructure && (
            <button
              type="button"
              className={panelStyles.applyAllButton}
              style={{ alignSelf: "flex-end", marginRight: "8px" }}
              title={t("book_sidebar.tabPanels.layout.apply_all_tooltip", "Appliquer ce layout à l'ensemble de vos pages")}
              onClick={() => setLayoutForAllPages(ctxEditLayout.layoutId)}
            >
              {t("book_sidebar.tabPanels.layout.apply_all", "Appliquer à tout")}
            </button>
          )}
        </div>
      </div>
      )}
      <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
        {/* mode="popLayout" (not "wait") — this and every other tab/panel
            switch below it share the same reasoning: "wait" holds the
            outgoing panel's exit animation to full completion before the
            incoming one even starts, so every switch plays as two
            back-to-back 220ms animations with a dead handoff in between
            instead of one continuous motion — the small hitch reported on
            tab switches. PanelBackground's Couleur/Motif tabs and PanelText's
            font/colour/overlay sub-tabs already use popLayout and don't have
            this complaint. */}
        <AnimatePresence mode="popLayout" initial={false} custom={sidebarViewDirection}>
          {!ctxEditLayout ? (
            <motion.div
              key="photos"
              custom={sidebarViewDirection}
              variants={designPanelSlideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.22, ease: "easeInOut" }}
              style={{ height: "100%", overflow: "auto" }}
            >
              <PanelMyAlbums />
            </motion.div>
          ) : (
            <motion.div
              key={activeTab}
              custom={sidebarViewDirection}
              variants={designPanelSlideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.22, ease: "easeInOut" }}
              style={{ height: "100%", overflow: "auto" }}
            >
              {activeTab === "layout" && canEditStructure && (
                combinedCoverView ? (
                  // Mobile cover: a scrollable carousel of icon buttons stands in
                  // for what used to be one continuous scroll — Layout opens by
                  // default, Background is one tap away, and Text swaps this same
                  // row for its own Text/Font/Colour/Overlay sub-tabs (plus a back
                  // arrow) in place — rather than TextEditorScreen's old separate
                  // full-screen flow, which had to hide the live preview
                  // (previewScroll/previewDots) above to show its own. Changing
                  // the photo itself is done by tapping it directly in the live
                  // preview above (CoverEditorScreen) — empty slot opens "My
                  // photos", a filled one opens Remove/Replace/Filter/Crop — so
                  // there's no separate "Change photo" entry point needed here.
                  <>
                    <div className={panelStyles.designCarouselRow}>
                      <div className={panelStyles.designCarousel}>
                        <AnimatePresence mode="popLayout" initial={false} custom={designPanelDirection}>
                          <motion.div
                            key={designPanel === "text" ? "text-row" : "normal-row"}
                            custom={designPanelDirection}
                            variants={designPanelSlideVariants}
                            initial="enter"
                            animate="center"
                            exit="exit"
                            transition={{ duration: 0.22, ease: "easeInOut" }}
                            style={{ display: "flex", gap: 22 }}
                          >
                        {designPanel === "text" ? (
                          <>
                            <button
                              type="button"
                              className={classNames(
                                photoControlsStyles.toolbarBtn,
                                panelStyles.designCarouselBtn,
                                textSubTab === "text" && panelStyles.designCarouselBtn_selected,
                              )}
                              onClick={() => switchTextSubTab("text")}
                            >
                              <Keyboard size={22} />
                              <span>{t("book_sidebar.tabPanels.text.tab", "Text")}</span>
                            </button>
                            <button
                              type="button"
                              className={classNames(
                                photoControlsStyles.toolbarBtn,
                                panelStyles.designCarouselBtn,
                                textSubTab === "font" && panelStyles.designCarouselBtn_selected,
                              )}
                              onClick={() => switchTextSubTab("font")}
                            >
                              <Type size={22} />
                              <span>{t("book_sidebar.tabPanels.text.font_label", "Font")}</span>
                            </button>
                            <button
                              type="button"
                              className={classNames(
                                photoControlsStyles.toolbarBtn,
                                panelStyles.designCarouselBtn,
                                textSubTab === "colour" && panelStyles.designCarouselBtn_selected,
                              )}
                              onClick={() => switchTextSubTab("colour")}
                            >
                              <Palette size={22} />
                              <span>{t("book_sidebar.tabPanels.text.color_label", "Colour")}</span>
                            </button>
                            <button
                              type="button"
                              className={classNames(
                                photoControlsStyles.toolbarBtn,
                                panelStyles.designCarouselBtn,
                                textSubTab === "overlay" && panelStyles.designCarouselBtn_selected,
                              )}
                              onClick={() => switchTextSubTab("overlay")}
                            >
                              <Highlighter size={22} />
                              <span>{t("book_sidebar.tabPanels.text.background_label", "Overlay")}</span>
                            </button>
                          </>
                        ) : (
                          <>
                            {canManagePhotos && (
                              <button
                                type="button"
                                className={classNames(
                                  photoControlsStyles.toolbarBtn,
                                  panelStyles.designCarouselBtn,
                                  designPanel === "photos" && panelStyles.designCarouselBtn_selected,
                                )}
                                onClick={() => switchDesignPanel("photos")}
                              >
                                <Images size={22} />
                                <span>{t("book_sidebar.tabPanels.photos.tab", "Photos")}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className={classNames(
                                photoControlsStyles.toolbarBtn,
                                panelStyles.designCarouselBtn,
                                designPanel === "layout" && panelStyles.designCarouselBtn_selected,
                              )}
                              onClick={() => switchDesignPanel("layout")}
                            >
                              <LayoutTemplate size={22} />
                              <span>{t("book_sidebar.tabPanels.layout.tab", "Layout")}</span>
                            </button>
                            {isCover && (
                              <button
                                type="button"
                                className={classNames(
                                  photoControlsStyles.toolbarBtn,
                                  panelStyles.designCarouselBtn,
                                  designPanel === "background" && panelStyles.designCarouselBtn_selected,
                                )}
                                onClick={() => switchDesignPanel("background")}
                              >
                                <Palette size={22} />
                                <span>{t("book_sidebar.tabPanels.background.tab", "Background")}</span>
                              </button>
                            )}
                            {hasTextSlot && (
                              <button
                                type="button"
                                className={classNames(photoControlsStyles.toolbarBtn, panelStyles.designCarouselBtn)}
                                onClick={openTextSubTabs}
                              >
                                <PenLine size={22} />
                                <span>{t("book_sidebar.tabPanels.text.title_label", "Text")}</span>
                              </button>
                            )}
                            {/* Clear/Delete/Move for this page — a tab like
                                its siblings above (not the icon-only button
                                Close/Collapse gets, further down) since it's
                                just as much a first-class destination as
                                Photos/Layout/Text, not a secondary action. */}
                            {onOpenMoreOptions && (
                              <button
                                type="button"
                                className={classNames(photoControlsStyles.toolbarBtn, panelStyles.designCarouselBtn)}
                                onClick={onOpenMoreOptions}
                              >
                                <MoreHorizontal size={22} />
                                <span>{t("book_sidebar.tabPanels.more_options.tab", "More")}</span>
                              </button>
                            )}
                          </>
                        )}
                          </motion.div>
                        </AnimatePresence>
                      </div>
                      {/* Same right-side slot as the close (X) button below —
                          Text mode's own way back (to whichever of Layout/
                          Background was open before it) sits here instead of
                          at the left edge of the scrollable icon row, so
                          every mode's "leave this" affordance lands in the
                          same place regardless of which one is showing.
                          Expanded (non-text case): closing straight out of
                          the full-screen grid felt like too big a jump from
                          "browsing photos/layouts" to "leave the editor
                          entirely" — this becomes a collapse button instead
                          (back to the compact carousel, same as swiping the
                          grab handle down), with the real close reachable
                          again once collapsed. */}
                      {designPanel === "text" ? (
                        <button
                          type="button"
                          className={panelStyles.designCarouselBack}
                          onClick={closeTextSubTabs}
                          aria-label={t("common:back", "Back")}
                        >
                          <ChevronLeft size={20} />
                        </button>
                      ) : onClose && (
                        <button
                          type="button"
                          className={panelStyles.designCarouselClose}
                          onClick={isLayoutExpanded ? () => onLayoutExpandedChange?.(false) : onClose}
                          aria-label={
                            isLayoutExpanded
                              ? t("book_sidebar.tabPanels.layout.collapse", "Collapse")
                              : t("common:close", "Close")
                          }
                        >
                          {isLayoutExpanded ? <ChevronDown size={20} /> : <X size={20} />}
                        </button>
                      )}
                    </div>
                    <div style={{ position: "relative", overflow: "hidden" }}>
                      <AnimatePresence mode="popLayout" initial={false} custom={designPanelDirection}>
                        <motion.div
                          key={designPanel}
                          custom={designPanelDirection}
                          variants={designPanelSlideVariants}
                          initial="enter"
                          animate="center"
                          exit="exit"
                          transition={{ duration: 0.22, ease: "easeInOut" }}
                        >
                          {designPanel === "photos" && canManagePhotos && (
                            <PanelMyAlbums isExpanded={isLayoutExpanded} onRemoveModeChange={onRemoveModeChange} />
                          )}
                          {designPanel === "layout" && (
                            isCover ? (
                              // Mobile's combined carousel never had a way to
                              // reach PanelCoverThemes at all — Layout went
                              // straight to PanelLayouts (the plain per-layout
                              // grid), so a themed template (e.g. "Mariage
                              // Floral") could only ever be picked on desktop.
                              // Same Classique/Thématique segmented switcher
                              // desktop's own isCover branch uses (below),
                              // just inline here above the mobile carousel's
                              // Layout view instead of in its own tab.
                              <>
                                <div className={panelStyles.tabsContainer}>
                                  <div className={panelStyles.tabsWrapper}>
                                    <SidebarTabs
                                      tabs={layoutSubTabs}
                                      activeTab={layoutSubTab}
                                      onChange={(id) => changeLayoutSubTab(id as LayoutSubTab)}
                                      variant="segmented"
                                      className={sidebarTabsStyles.tabsSegmented_flush}
                                    />
                                  </div>
                                </div>
                                <div style={{ position: "relative", overflow: "hidden" }}>
                                  <AnimatePresence mode="popLayout" initial={false} custom={layoutSubTabDirection}>
                                    <motion.div
                                      key={layoutSubTab}
                                      custom={layoutSubTabDirection}
                                      variants={designPanelSlideVariants}
                                      initial="enter"
                                      animate="center"
                                      exit="exit"
                                      transition={{ duration: 0.22, ease: "easeInOut" }}
                                    >
                                      {layoutSubTab === "classic" && <PanelLayouts isExpanded={isLayoutExpanded} />}
                                      {layoutSubTab === "thematic" && (
                                        <PanelCoverThemes pageIndex={ctxEditLayout.pageIndex} isExpanded={isLayoutExpanded} />
                                      )}
                                    </motion.div>
                                  </AnimatePresence>
                                </div>
                              </>
                            ) : (
                              <PanelLayouts isExpanded={isLayoutExpanded} />
                            )
                          )}
                          {designPanel === "background" && (
                            <PanelBackground pageIndex={ctxEditLayout.pageIndex} isExpanded={isLayoutExpanded} />
                          )}
                          {designPanel === "text" && (
                            <div style={{ position: "relative", overflow: "hidden" }}>
                              <AnimatePresence mode="popLayout" initial={false} custom={textSubTabDirection}>
                                <motion.div
                                  key={textSubTab}
                                  custom={textSubTabDirection}
                                  variants={designPanelSlideVariants}
                                  initial="enter"
                                  animate="center"
                                  exit="exit"
                                  transition={{ duration: 0.22, ease: "easeInOut" }}
                                >
                                  {textSubTab === "text" && (
                                    <PanelText pageIndex={ctxEditLayout.pageIndex} textIndex={ctxEditLayout.textIndex ?? 0} mode="text" />
                                  )}
                                  {textSubTab === "font" && (
                                    <PanelText pageIndex={ctxEditLayout.pageIndex} textIndex={ctxEditLayout.textIndex ?? 0} mode="fontAll" isExpanded={isLayoutExpanded} />
                                  )}
                                  {textSubTab === "colour" && (
                                    <PanelText pageIndex={ctxEditLayout.pageIndex} textIndex={ctxEditLayout.textIndex ?? 0} mode="fontColour" isExpanded={isLayoutExpanded} />
                                  )}
                                  {textSubTab === "overlay" && (
                                    <PanelText pageIndex={ctxEditLayout.pageIndex} textIndex={ctxEditLayout.textIndex ?? 0} mode="overlayAll" isExpanded={isLayoutExpanded} />
                                  )}
                                </motion.div>
                              </AnimatePresence>
                            </div>
                          )}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </>
                ) : isCover ? (
                  <>
                    <div className={panelStyles.tabsContainer}>
                      <div className={panelStyles.tabsWrapper}>
                        <SidebarTabs
                          tabs={layoutSubTabs}
                          activeTab={layoutSubTab}
                          onChange={(id) => changeLayoutSubTab(id as LayoutSubTab)}
                          variant="segmented"
                          className={sidebarTabsStyles.tabsSegmented_flush}
                        />
                      </div>
                    </div>
                    {/* height:100% (not just position:relative/overflow:hidden,
                        as elsewhere) — PanelLayouts' own root fills its
                        nearest positioned ancestor via position:absolute;
                        inset:0, which resolves to a 0-height box (and gets
                        clipped away by overflow:hidden) unless this wrapper
                        actually has a real height, not just an auto one. */}
                    <div style={{ position: "relative", overflow: "hidden", height: "100%" }}>
                      <AnimatePresence mode="popLayout" initial={false} custom={layoutSubTabDirection}>
                        <motion.div
                          key={layoutSubTab}
                          custom={layoutSubTabDirection}
                          variants={designPanelSlideVariants}
                          initial="enter"
                          animate="center"
                          exit="exit"
                          transition={{ duration: 0.22, ease: "easeInOut" }}
                          style={{ height: "100%" }}
                        >
                          {layoutSubTab === "classic" && <PanelLayouts />}
                          {layoutSubTab === "thematic" && <PanelCoverThemes pageIndex={ctxEditLayout.pageIndex} />}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </>
                ) : (
                  <PanelLayouts />
                )
              )}
              {activeTab === "background" && canEditStructure && !combinedCoverView && (
                <PanelBackground pageIndex={ctxEditLayout.pageIndex} />
              )}
              {activeTab === "text" && !combinedCoverView && hasTextSlot && (
                <PanelText pageIndex={ctxEditLayout.pageIndex} textIndex={ctxEditLayout.textIndex ?? 0} />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
};

export const BookSidebar = ({ className }: Props) => {
  const isMobile = useMedia("(max-width: 1023px)");
  const { service } = useBookEditorContext();
  const {
    isModeEditWaitingForPhoto,
    isLayoutModeEditLayout,
    editLayoutPageIndex,
  } = useSelector(service, (state) => ({
    isModeEditWaitingForPhoto: state.matches({ edit: "waitingForPhoto" }),
    isLayoutModeEditLayout: matchLayoutMode(state, BookEditorMode.EDIT_LAYOUT),
    editLayoutPageIndex: state.context.editLayout?.pageIndex ?? null,
  }));
  // Every action reachable from the cover screen (WAIT_FOR_PHOTO,
  // EDIT_SLOT's Remove/Replace/Filter/Crop, and the CROP_PHOTO/ADD_FILTER
  // modes those can chain into) deliberately keeps `editLayout` set the
  // whole time (see bookEditor.machine.ts) and only clears it once
  // EDIT_LAYOUT genuinely finishes (Back/Validate). So `editLayout` alone
  // — not which specific sub-mode is currently active — is the right
  // signal: matching against individual modes instead used to miss their
  // brief "transitionFrom" tail (matchLayoutMode only checks idle/
  // transitionTo), which flashed the plain book editor for a moment on
  // every single action before this screen reappeared.
  const isCoverFlow =
    isMobile &&
    (editLayoutPageIndex === "frontCover" || editLayoutPageIndex === "backCover");
  // A regular (numbered) page's own full-screen editor (PageEditorScreen) —
  // the generalization of isCoverFlow to "any one of the book's N pages".
  // Mutually exclusive with isCoverFlow by construction (editLayoutPageIndex
  // is either a cover string or a number, never both), so they safely share
  // one combined "is some full-screen mobile edit flow open" signal below
  // instead of needing a second, parallel open/close state machine region.
  const isPageFlow = isMobile && typeof editLayoutPageIndex === "number";
  const isFullScreenFlow = isCoverFlow || isPageFlow;

  const { service: sidebarNavService } = useSidebarNavContext();

  // CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION holds in the machine's own
  // EDIT_LAYOUT.transitionFrom for ~250ms before `editLayout` (and so
  // isCoverFlow) actually clears — driving the slide-out below off
  // isCoverFlow alone left the close button sitting for that whole 250ms
  // before the screen even started moving. CoverEditorScreen's onClosing
  // fires the instant the user actually clicks close, so the slide can
  // start right away instead of waiting for the machine to catch up.
  // Formalized as the sidebarNav machine's own coverFlow region (open /
  // transitionFrom / closed) — isClosing is true once that region has left
  // "open", covering both the mid-slide and already-closed cases.
  const isClosing = useSelector(
    sidebarNavService,
    (s) => !s.matches({ coverFlow: "open" }),
  );
  useEffect(() => {
    if (isFullScreenFlow) sidebarNavService.send("COVER_FLOW_OPENED");
  }, [isFullScreenFlow, sidebarNavService]);

  if (isMobile) {
    // On mobile, show a bottom sheet when waiting for a photo or selecting
    // layout. Rendered via portal so it bypasses the hidden
    // `.side { display:none }` parent. This portal itself is now always
    // returned (rather than bailing to `null` when nothing should show) so
    // AnimatePresence below stays mounted long enough to actually play
    // CoverEditorScreen's fade-out — bailing here would unmount it (and
    // the animation) the instant isCoverFlow goes false, before the exit
    // transition gets to run.
    return createPortal(
      <>
        {/* Same slide used for TextEditorScreen (CoverEditorScreen.tsx):
            in from the right, back out to the right on close — instead of
            snapping away the instant isFullScreenFlow flips false. Stays
            mounted for the exit animation via AnimatePresence even though
            isFullScreenFlow (and the `if` above) has already gone false by
            then. Presence is gated on `!isClosing` too, so the click itself
            (not the machine eventually catching up) is what starts the
            slide. CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION itself is sent
            only once that slide-out has actually finished (onExitComplete)
            rather than from the screen's own close handler — sending it
            right away used to let the machine's own transitionFrom hold
            (and whatever it resets on the main canvas underneath) start
            overlapping with the tail end of the still-playing animation.
            Which screen renders (cover vs. a regular page) is mutually
            exclusive by construction — see isCoverFlow/isPageFlow above. */}
        <AnimatePresence onExitComplete={() => sidebarNavService.send("COVER_FLOW_EXIT_COMPLETE")}>
          {isFullScreenFlow && !isClosing && (
            <motion.div
              key="full-screen-edit-flow"
              style={{ position: "fixed", inset: 0, zIndex: 200 }}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
            >
              {isCoverFlow ? (
                <CoverEditorScreen onClosing={() => sidebarNavService.send("COVER_FLOW_CLOSE_REQUESTED")} />
              ) : (
                <PageEditorScreen onClosing={() => sidebarNavService.send("COVER_FLOW_CLOSE_REQUESTED")} />
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {!isFullScreenFlow && (isModeEditWaitingForPhoto || isLayoutModeEditLayout) && (
          <div className={sidebarStyles.mobileSheet}>
            <div className={sidebarStyles.mobileSheetContent}>
              <EditSidebar />
            </div>
            <button
              className={sidebarStyles.mobileSheetClose}
              onClick={() => {
                if (isLayoutModeEditLayout) {
                  service.send("CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION");
                } else {
                  service.send("CANCEL_WAITING_PHOTO");
                }
              }}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        )}
      </>,
      document.body
    );
  }

  return (
    <div className={classNames(sidebarStyles.sidebar, className)}>
      {!isLayoutModeEditLayout && <ProductSummaryBar />}
      <EditSidebar />
    </div>
  );
};
