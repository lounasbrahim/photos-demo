import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "@xstate/react";
import { classNames } from "@hubside/ui";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useBookContext, useBookEditorContext, useBookData, useBookActions } from "../Context";
import { BookPageContextProvider } from "../Layout/PageContext";
import { EditorPageLayout } from "../PageLayout/EditorPageLayout";
import { matchLayoutMode } from "../Context/bookEditorMachine.hooks";
import { BookEditorMode } from "../types";
import { EditSidebar, PanelMyAlbums, PanelExpandToggle } from "./BookSidebar";
import { PhotoOptionsPanel } from "./PhotoOptionsPanel";
import { MorePageOptions } from "./MorePageOptions";
import { ScrollFadeEdges } from "@/components/atoms";
import { useHorizontalScrollEdges } from "@/components/hooks";
import coverScreenStyles from "./CoverEditorScreen.module.css";
import styles from "./PageEditorScreen.module.css";

// Pages within this many slots of the active one get a real, live
// EditorPageLayout (photo slots, drop zones, inline text editing); every
// other slide in the strip renders a cheap placeholder instead — a book
// can run to 100+ pages, and mounting a live editor per page would be far
// too expensive on mobile. The strip itself still has one slide per real
// page, so native scroll-snap physics stay correct across the whole book.
const RENDER_WINDOW = 1;

/**
 * Mobile-only, full-screen layout editor for a regular (numbered) content
 * page — the generalization of CoverEditorScreen (front/back cover only)
 * to "any one of the book's N pages, swipeable/paginated between". Shares
 * its overall shape with CoverEditorScreen on purpose (same header/panel
 * chrome, same EditSidebar tabs, same inline EDIT_SLOT → PhotoOptionsPanel
 * swap, same "My photos" picker) — see that file for the parts that
 * genuinely don't differ.
 */
type Props = {
  // Same contract as CoverEditorScreen's onClosing — fired the instant the
  // user actually leaves this screen (not the photo-options-panel or
  // photo-picker "back" cases, which stay within it), so BookSidebar can
  // start its slide-out right away and only tell the book editor machine
  // to actually leave EDIT_LAYOUT once that animation has actually finished.
  onClosing?: () => void;
};

export const PageEditorScreen = ({ onClosing }: Props = {}) => {
  const { t } = useTranslation("print");
  const { bookModel } = useBookContext();
  const { service } = useBookEditorContext();
  const { allPages, book } = useBookData();
  const { removeSlotWithAutoLayout } = useBookActions();
  const liveEditLayout = useSelector(service, (s) => s.context.editLayout);
  // Same freeze-the-last-value trick as CoverEditorScreen: BookSidebar's
  // slide-out plays *after* `editLayout` has already cleared in the same
  // render, so without this the screen would blank instantly instead of
  // sliding away with something still visible in it.
  const lastEditLayoutRef = useRef(liveEditLayout);
  if (liveEditLayout) lastEditLayoutRef.current = liveEditLayout;
  const ctxEditLayout = liveEditLayout ?? lastEditLayoutRef.current;
  const isPickingPhoto = useSelector(service, (s) => s.matches({ edit: "waitingForPhoto" }));
  const editSlot = useSelector(service, (s) => s.context.editSlot);
  const isEditingSlot = useSelector(service, (s) => matchLayoutMode(s, BookEditorMode.EDIT_SLOT));

  const scrollRef = useRef<HTMLDivElement>(null);
  const previewScroll = useHorizontalScrollEdges<HTMLDivElement>();

  // Measures the panel's own *collapsed* content height (grab handle +
  // carousel row) — panelWrap itself is now always the full screen height
  // (see its own CSS), so this is purely to know how far to translateY it
  // down while collapsed, not to size anything directly. panelScroll (the
  // measured element) is only flex:1 (stretched to fill panelWrap) while
  // expanded — collapsed, it's sized to its own natural content height (see
  // that CSS's own comment). isLayoutExpandedRef below ignores height
  // updates that fire while expanded: without it, the observer would
  // overwrite panelHeight with the *stretched* (near-full-screen) height the
  // instant it expands, collapsing collapsedY down toward 0 — so swiping
  // back down would flip isLayoutExpanded to false but the panel would stay
  // sitting at (visually) roughly the same position instead of actually
  // sliding away, since collapsedY no longer reflected the real collapsed
  // content height.
  const isLayoutExpandedRef = useRef(false);
  const panelContentRef = useRef<HTMLDivElement>(null);
  const [panelHeight, setPanelHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = panelContentRef.current;
    if (!el) return;
    setPanelHeight(el.getBoundingClientRect().height);
    const observer = new ResizeObserver((entries) => {
      if (isLayoutExpandedRef.current) return;
      const entry = entries[0];
      if (entry) setPanelHeight(entry.contentRect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // panelWrap's own rendered height — always ~the screen height (its CSS is
  // height: 100%), measured rather than read off window.innerHeight so it
  // stays correct through mobile browser chrome show/hide.
  const panelWrapRef = useRef<HTMLDivElement>(null);
  const [wrapHeight, setWrapHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = panelWrapRef.current;
    if (!el) return;
    setWrapHeight(el.getBoundingClientRect().height);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWrapHeight(entry.contentRect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Same expand hookup as CoverEditorScreen — see its own isLayoutExpanded/
  // isLayoutTabActive for the full rationale.
  const [isLayoutExpanded, setIsLayoutExpanded] = useState(false);
  isLayoutExpandedRef.current = isLayoutExpanded;
  const [isLayoutTabActive, setIsLayoutTabActive] = useState(false);
  // "More options" (•••, see EditSidebar's own onOpenMoreOptions) — Clear/
  // Delete/Move for this page (MorePageOptions.tsx).
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  // Same drag-controls-from-a-handle recipe as ProProjectsPage's own mobile
  // actions sheet (dragListener off panelWrap itself, armed instead from
  // wherever handlePanelPointerDown below decides to arm it) — now that
  // panelWrap *translates* (a transform) between two real positions instead of
  // animating `height`, dragConstraints has an actual non-zero range to
  // work with (0 at the top / collapsedY at the bottom), which is what
  // that pattern needs to engage at all. An earlier version animated
  // `height` directly with dragConstraints pinned to {top:0,bottom:0} (no
  // range, since the panel was never meant to visually follow the finger)
  // — framer-motion's drag never meaningfully engaged with a zero-size
  // range, so the gesture silently did nothing.
  const panelDragControls = useDragControls();
  const collapsedY = wrapHeight != null && panelHeight != null
    ? Math.max(wrapHeight - panelHeight, 0)
    : 0;

  // Single swipe gesture, armed from ANYWHERE inside panelWrap (grab
  // handle, tabs row, or the tab content itself — a pointerdown starting on
  // any of those bubbles up to panelWrap's own onPointerDown below, since
  // nothing in between calls stopPropagation).
  //
  // Two different arming strategies, decided once at pointerdown by whether
  // the touch landed inside panelContentRef (panelScroll) at all — NOT by
  // walking up from the touch target looking for *some* scrollable
  // ancestor. That was tried first and was the actual bug: once expanded,
  // panelScroll (panelContentRef) itself is the thing with real overflow,
  // and the tabs row lives *inside* it (a sibling of the grid, not of
  // panelScroll) — so a walk-up from the tabs row found panelScroll itself
  // as "the scrollable ancestor" and always fell into the deferred branch
  // below, even though the tabs row has no scroll conflict of its own. Only
  // the grab handle (a true sibling of panelScroll, outside it) ever
  // actually got the eager path, which is why swipe-down still did nothing
  // from the tabs row after that fix. Checking "is this touch inside
  // panelScroll at all" instead of "is there *a* scrollable ancestor"
  // fixes that distinction:
  //  - Outside panelScroll (only the grab handle) — arm
  //    panelDragControls.start() immediately, synchronously, in the
  //    pointerdown handler itself, exactly like ProProjectsPage's own
  //    handle. Nothing here ever has a native scroll to conflict with, so
  //    there's nothing to gain from waiting — and waiting is what let
  //    Chrome's own native touch handling win the downward gesture first.
  //  - Inside panelScroll (the tabs row AND the grid content alike) — can't
  //    decide yet: the same touch might mean "scroll the grid" or "drag the
  //    sheet", and that can only be told apart once we see which direction
  //    the finger moves and whether panelScroll itself still has room left
  //    to scroll that way. Deferred to the first pointermove past an 8px
  //    threshold, checked directly against panelContentRef's own
  //    scrollTop/scrollHeight — not a re-walked ancestor — since it's the
  //    one single scroll container both the tabs row and the grid actually
  //    share.
  const handlePanelPointerDown = (e: React.PointerEvent) => {
    if (!isLayoutTabActive || (isEditingSlot && editSlot)) return;
    const scrollRoot = panelContentRef.current;
    const target = e.target as HTMLElement;
    if (!scrollRoot || !scrollRoot.contains(target)) {
      panelDragControls.start(e);
      return;
    }
    const startX = e.clientX;
    const startY = e.clientY;
    const handleMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      // Confidently horizontal (a couple px of margin so a mostly-vertical
      // swipe with a little diagonal jitter — typical of a slow, deliberate
      // swipe — doesn't get killed by a single ambiguous early sample) — a
      // horizontal carousel swipe (photosCarousel/layoutCarousel), not a
      // vertical expand/collapse gesture at all. This is the only case that
      // gives up on the gesture entirely; every other early-return below
      // deliberately leaves the listener attached so a fresh sample a few
      // ms later (once the swipe has straightened out, or once the user's
      // own scroll has carried them the rest of the way to the boundary)
      // gets a real chance to arm instead of forcing a second, separate
      // swipe. That "give up for the rest of this touch" on the very first
      // 8px sample used to be exactly why a slow swipe would visibly start
      // moving, then stall — the boundary/direction check right below here
      // only ever got to run once, on whatever ambiguous position the
      // finger happened to be at right at the 8px mark.
      if (Math.abs(dx) > Math.abs(dy) + 4) {
        cleanup();
        return;
      }
      if (dy < 0) {
        // Swiping up: only hijack once already scrolled all the way to
        // panelScroll's own bottom.
        if (scrollRoot.scrollTop + scrollRoot.clientHeight < scrollRoot.scrollHeight - 1) return;
      } else {
        // Swiping down: only hijack once already scrolled to its top.
        if (scrollRoot.scrollTop > 0) return;
      }
      cleanup();
      // Without this, Chrome's own native scroll handling on this real
      // overflow can already be winning the same gesture by the time we
      // get here — the listener has to be registered non-passive (see
      // addEventListener below) for preventDefault to actually do anything.
      moveEvent.preventDefault();
      // A synthesized "pointerdown" carrying moveEvent's own (current)
      // coordinates — NOT a reuse of the original `e` (that was tried
      // first, and is the actual reason a slow, deliberate swipe felt
      // like the panel was crawling along well behind the finger, and
      // often never crossed the 40px/300-velocity onDragEnd threshold at
      // all: framer-motion's PanSession anchors its whole gesture to
      // whatever (clientX, clientY) the event it's started with carries,
      // and `e` is frozen at the ORIGINAL touchdown point — by the time
      // this fires, the finger has already travelled the 8px pre-threshold
      // *plus* however far it took to also satisfy the scroll-boundary
      // check above, all of which framer-motion would silently never know
      // about. Every offset/velocity it reports afterwards — including the
      // one onDragEnd below reads to decide expand vs. collapse — is short
      // by exactly that already-travelled distance. A plain `moveEvent`
      // doesn't work either, for the opposite reason: framer-motion's
      // PanSession silently never fires onDragStart/onDrag when handed an
      // event whose type isn't "pointerdown" (its own pointermove/pointerup
      // listeners still end up attached, so this looks "armed" in devtools,
      // but no gesture ever actually starts) — so it needs the right type
      // *and* the current position, which only a synthesized event gives
      // it, since PointerEvent#type is read-only.
      panelDragControls.start(
        new PointerEvent("pointerdown", {
          pointerId: moveEvent.pointerId,
          pointerType: moveEvent.pointerType,
          clientX: moveEvent.clientX,
          clientY: moveEvent.clientY,
          isPrimary: moveEvent.isPrimary,
          buttons: 1,
        }),
      );
    };
    const cleanup = () => {
      document.removeEventListener("pointermove", handleMove);
      document.removeEventListener("pointerup", cleanup);
      document.removeEventListener("pointercancel", cleanup);
    };
    document.addEventListener("pointermove", handleMove, { passive: false });
    document.addEventListener("pointerup", cleanup);
    document.addEventListener("pointercancel", cleanup);
  };

  const totalPages = book.pages.length;
  const product = bookModel.product as any;
  const pagesCanvasSize = product.pages?.size;
  const aspectRatio = pagesCanvasSize ? `${pagesCanvasSize.width} / ${pagesCanvasSize.height}` : "1";
  // Same physical paste-down offset Spreads.tsx/getSpreadPageRefs use to
  // pair up left/right pages — a content pageIndex isn't necessarily "even
  // = left" on its own once a book has an odd offsetBefore, so this has to
  // match that same math for a page's glued-pair partner to actually be
  // its real spread sibling, not just its numeric neighbour.
  const offsetBefore = product.offsets?.before ?? 0;
  const getPageLocation = (pageIndex: number): "left" | "right" =>
    (pageIndex + offsetBefore) % 2 === 0 ? "left" : "right";

  const activePageIndex = typeof ctxEditLayout?.pageIndex === "number" ? ctxEditLayout.pageIndex : null;

  // An expanded grid from the previous page shouldn't carry over once the
  // user's swiped/tapped to a different one.
  useEffect(() => {
    setIsLayoutExpanded(false);
  }, [activePageIndex]);
  // Same for switching away from Layout/Photos to Background/Text — those
  // have no expand/collapse concept of their own (isLayoutTabActive false
  // there), so an isLayoutExpanded left over true would otherwise leave
  // panelWrap pinned at y: 0 (the "expanded" position) covering the whole
  // screen behind them for no reason.
  useEffect(() => {
    if (!isLayoutTabActive) setIsLayoutExpanded(false);
  }, [isLayoutTabActive]);

  const goToPage = (index: number) => {
    if (activePageIndex == null) return;
    const clamped = Math.min(Math.max(index, 0), totalPages - 1);
    if (clamped === activePageIndex) return;
    service.send("EDIT_LAYOUT", { pageIndex: clamped, layoutId: allPages[clamped].layout.id });
  };

  // A tap (prev/next buttons, or tapping a peeking page directly) sets
  // activePageIndex immediately, kicking off the scrollIntoView effect
  // below — but that scroll takes time, and for its first frames the page
  // just left is still, legitimately, the one closest to centre (nothing's
  // moved yet). Purely from DOM geometry there's no way to tell that apart
  // from a genuine user scroll that just hasn't gone anywhere yet, so
  // handlePageFromScroll would "correct" straight back. This flag (and
  // pendingTapScrollRef below) tell the two apart explicitly — same
  // mechanism as CoverEditorScreen's switchSideByTap/handleSideFromScroll,
  // generalized from a 2-way toggle to N pages.
  const suppressScrollDetectionRef = useRef(false);
  const pendingTapScrollRef = useRef(false);
  const goToPageByTap = (index: number) => {
    suppressScrollDetectionRef.current = true;
    pendingTapScrollRef.current = true;
    goToPage(index);
  };

  const isFirstScrollSyncRef = useRef(true);
  useEffect(() => {
    if (activePageIndex == null) return;
    const isTapTriggered = pendingTapScrollRef.current;
    pendingTapScrollRef.current = false;
    if (!isFirstScrollSyncRef.current && !isTapTriggered) return;
    isFirstScrollSyncRef.current = false;

    const container = scrollRef.current;
    const slide = container?.querySelector<HTMLElement>(`[data-page-slide="${activePageIndex}"]`);
    slide?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    const timeout = setTimeout(() => {
      suppressScrollDetectionRef.current = false;
    }, 500);
    return () => clearTimeout(timeout);
  }, [activePageIndex]);

  // Cheap active-slide detection: every slide is the same width, so
  // scrollLeft / slideWidth gives the index directly — unlike
  // CoverEditorScreen's own handleSideFromScroll (which measures both of
  // its 2 slides' actual rects), this has to stay cheap regardless of how
  // long the book is, so it deliberately avoids touching every slide.
  const handlePageFromScroll = () => {
    if (suppressScrollDetectionRef.current) return;
    const container = scrollRef.current;
    if (!container || totalPages === 0) return;
    const slideWidth = container.scrollWidth / totalPages;
    if (!slideWidth) return;
    const estimated = Math.round((container.scrollLeft + container.clientWidth / 2) / slideWidth - 0.5);
    goToPage(estimated);
  };
  // Catches the initial mount/layout position too, not just subsequent scrolling.
  useEffect(handlePageFromScroll, [service, allPages]);

  if (activePageIndex == null) return null;

  const slotPage = editSlot ? allPages[editSlot.pageIndex] : null;
  const slotPhoto = slotPage && editSlot ? slotPage.photos?.[editSlot.photoIndex] : null;

  const handleBack = () => {
    if (isEditingSlot) {
      service.send("CANCEL_EDIT_SLOT_MODE");
    } else if (isPickingPhoto) {
      service.send("CANCEL_WAITING_PHOTO");
    } else {
      // BookSidebar itself sends CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION —
      // only once its own slide-out has actually finished (onExitComplete)
      // — same sequencing reason as CoverEditorScreen's handleBack.
      onClosing?.();
    }
  };

  return (
    <motion.div
      key="page-editor"
      style={{ position: "fixed", inset: 0, zIndex: 200 }}
      exit={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      <div className={coverScreenStyles.screen}>
        {/* Same as CoverEditorScreen: no top-level header at all in the
            normal design view — EditSidebar's own combined carousel (see
            BookSidebar.tsx's combinedCoverView) carries its own "X" close
            button there instead. Only the EDIT_SLOT photo-options view gets
            a header, and even then just a bare back button, no title. */}
        {isEditingSlot && (
          <header className={classNames(coverScreenStyles.header, coverScreenStyles.header_bare)}>
            <button
              type="button"
              className={coverScreenStyles.backButton}
              onClick={handleBack}
              aria-label={t("common:back", "Back")}
            >
              <ChevronLeft size={20} />
            </button>
          </header>
        )}

        <div className={styles.previewScrollWrap}>
        <div
          // gb-force-light (see its own comment in global.css) — same
          // printed-page canvas as Spreads.tsx's own spreadsViewport, just
          // this screen's mobile-only page flow's version of it.
          className={classNames(styles.previewScroll, "gb-force-light")}
          ref={(node) => {
            // Two independent refs need this same node — the existing
            // scrollRef (page-position tracking below) and the new edge-
            // fade hook's own ref.
            scrollRef.current = node;
            previewScroll.ref.current = node;
          }}
          onScroll={handlePageFromScroll}
        >
          {book.pages.map((page, index) => {
            const isActive = index === activePageIndex;
            const withinWindow = Math.abs(index - activePageIndex) <= RENDER_WINDOW;
            const location = getPageLocation(index);
            return (
              <div
                key={index}
                data-page-slide={index}
                className={classNames(
                  styles.previewSlide,
                  location === "left" ? styles.previewSlide_left : styles.previewSlide_right,
                  !isActive && styles.previewSlide_inactive,
                )}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  className={classNames(
                    styles.previewCanvas,
                    location === "left" ? styles.previewCanvas_left : styles.previewCanvas_right,
                  )}
                  style={{ aspectRatio }}
                >
                  {withinWindow ? (
                    <BookPageContextProvider page={page} pageIndex={index}>
                      <EditorPageLayout />
                    </BookPageContextProvider>
                  ) : (
                    <div className={styles.previewPlaceholder} aria-hidden="true" />
                  )}
                  {!isActive && (
                    <button
                      type="button"
                      className={coverScreenStyles.previewSwitchTarget}
                      aria-label={t("book_sidebar.page_editor.go_to_page", "Page {{n}}", { n: index + 1 })}
                      onClick={(e) => {
                        e.stopPropagation();
                        goToPageByTap(index);
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {/* Light-mode colour only (var(--gb-cream), matching .screen's own
            background this scroll area shows through to) — .previewScroll
            itself has a *literal* dark-mode background override
            (#2b3040, not a --gb-* token), so unlike the rest of this
            gb-force-light-scoped screen it doesn't automatically stay
            light-appearing in dark mode; matching that exactly would need
            its own dark-mode-aware prop here too, not just this token. */}
        <ScrollFadeEdges
          canScrollLeft={previewScroll.canScrollLeft}
          canScrollRight={previewScroll.canScrollRight}
          color="var(--gb-cream)"
        />
        </div>

        {/* panelWrap is now always position: absolute (see its own CSS) —
            it no longer reserves space as a flex sibling, so without this
            margin the collapsed panel's own peeking height would sit right
            on top of (and hide) these prev/next buttons instead of resting
            below them. */}
        <div className={styles.pageNavRow} style={{ marginBottom: panelHeight ?? undefined }}>
          <button
            type="button"
            className={styles.pageNavBtn}
            onClick={() => goToPageByTap(activePageIndex - 1)}
            disabled={activePageIndex <= 0}
            aria-label={t("book_sidebar.page_editor.prev", "Previous page")}
          >
            <ChevronLeft size={20} />
          </button>
          <span className={styles.pageCounter}>{activePageIndex + 1}</span>
          <button
            type="button"
            className={styles.pageNavBtn}
            onClick={() => goToPageByTap(activePageIndex + 1)}
            disabled={activePageIndex >= totalPages - 1}
            aria-label={t("book_sidebar.page_editor.next", "Next page")}
          >
            <ChevronRight size={20} />
          </button>
        </div>

        <motion.div
          ref={panelWrapRef}
          className={coverScreenStyles.panelWrap}
          // Always the full screen height (see .panelWrap's own CSS) —
          // *translated* down while collapsed instead of being shorter, so
          // previewScroll/pageNavRow (outside panelWrap entirely now) never
          // share flex space with it and never get resized/crushed by it,
          // collapsed or expanded alike.
          animate={{ y: isLayoutExpanded ? 0 : collapsedY }}
          initial={false}
          // Same spring as ProProjectsPage's own mobile actions sheet (both
          // directions — expanding into the full layout grid and collapsing
          // back) so it reads as one continuous, fluid motion instead of a
          // linear tween.
          transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
          drag={isLayoutTabActive && !(isEditingSlot && editSlot) ? "y" : false}
          dragListener={false}
          dragControls={panelDragControls}
          dragConstraints={{ top: 0, bottom: collapsedY }}
          dragElastic={0.15}
          onDragEnd={(_, info) => {
            if (info.offset.y < -40 || info.velocity.y < -300) {
              setIsLayoutExpanded(true);
            } else if (info.offset.y > 40 || info.velocity.y > 300) {
              setIsLayoutExpanded(false);
            }
            // Otherwise: no state change, so `animate` above springs it
            // straight back to whichever position it already was at.
          }}
          // Single entry point for the whole gesture — see
          // handlePanelPointerDown's own comment. Bubbles up from the grab
          // handle, the tabs row, and the tab content alike, so this is the
          // only place it needs to be wired.
          onPointerDown={handlePanelPointerDown}
        >
          {/* Anchored to panelWrap's own top edge (position:absolute inside
              it, half-height translateY below) rather than an external
              sibling — see .panelExpandToggleRow's own comment for why: it
              rides along with panelWrap's real animated position for free
              instead of needing a second, independently-computed offset to
              stay in sync with it. Only while collapsed — expanded already
              has the same affordance via the ChevronDown/collapse button in
              EditSidebar's own tab row. */}
          <AnimatePresence initial={false}>
            {isLayoutTabActive && !isLayoutExpanded && !(isEditingSlot && editSlot) && (
              <PanelExpandToggle
                key="expand-toggle"
                onExpand={() => setIsLayoutExpanded(true)}
              />
            )}
          </AnimatePresence>
          {/* Only meaningful while Layout/Photos (isLayoutTabActive) is the
              showing panel — Background/Text/the slot photo-options panel
              have no collapsed/expanded state to swipe between. */}
          {isLayoutTabActive && !(isEditingSlot && editSlot) && (
            <div className={coverScreenStyles.panelGrabHandle} />
          )}
          <div
            ref={panelContentRef}
            className={classNames(coverScreenStyles.panelScroll, isLayoutExpanded && coverScreenStyles.panelScroll_expanded)}
          >
            {isEditingSlot && editSlot ? (
              <div className={coverScreenStyles.panelPadded}>
                <PhotoOptionsPanel
                  onRemove={() => service.send("REMOVE_PHOTO")}
                  onReplace={() => service.send("REPLACE_PHOTO")}
                  onFilter={() =>
                    slotPhoto?.photoId &&
                    service.send("ADD_FILTER", { slotInfo: editSlot, photoId: slotPhoto.photoId })
                  }
                  onCrop={() =>
                    slotPhoto?.photoId &&
                    service.send("CROP_PHOTO", { slotInfo: editSlot, photoId: slotPhoto.photoId })
                  }
                  // Matches desktop's own EditorPageLayout.tsx delete-slot
                  // button (removeSlotWithAutoLayout) — drops the slot
                  // entirely (not just its photo), auto-picking a layout
                  // with one fewer slot, then backs out of EDIT_SLOT since
                  // there's nothing left here to keep editing.
                  onDeleteSlot={() => {
                    removeSlotWithAutoLayout(editSlot.pageIndex, editSlot.photoIndex);
                    handleBack();
                  }}
                />
              </div>
            ) : (
              <EditSidebar
                onClose={handleBack}
                isLayoutExpanded={isLayoutExpanded}
                onLayoutExpandedChange={setIsLayoutExpanded}
                onLayoutTabActiveChange={setIsLayoutTabActive}
                onOpenMoreOptions={() => setShowMoreOptions(true)}
                // Remove mode (Photos tab) and isLayoutExpanded are kept in
                // lockstep symmetrically: starting it forces the panel open
                // (a collapsed peek has no room for the full grid + its
                // fixed-position footer), and leaving it — Cancel, a
                // confirmed removal, or the panel already having been
                // collapsed some other way (PanelMyAlbums' own effect exits
                // remove mode when isExpanded drops to false, calling this
                // with `false` right back — a harmless no-op then, since
                // it's already collapsed) — collapses it back down.
                onRemoveModeChange={setIsLayoutExpanded}
              />
            )}
          </div>
        </motion.div>
      </div>

      {/* "My photos" picker modal — identical to CoverEditorScreen's own
          (page-index-agnostic), copied rather than shared since it's a
          small, self-contained block and both screens' surrounding JSX
          already differs enough that extracting it wouldn't save much. */}
      <AnimatePresence>
        {isPickingPhoto && (
          <>
            <motion.div
              key="my-photos-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              onClick={handleBack}
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 210,
                background: "rgba(0, 0, 0, 0.4)",
                backdropFilter: "blur(4px)",
                WebkitBackdropFilter: "blur(4px)",
              }}
            />
            <motion.div
              key="my-photos-modal"
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.95 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 80 || info.velocity.y > 250) {
                  handleBack();
                }
              }}
              style={{
                position: "fixed",
                top: "32px",
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 211,
                display: "flex",
                flexDirection: "column",
                background: "var(--gb-white)",
                borderTopLeftRadius: "18px",
                borderTopRightRadius: "18px",
                boxShadow: "0 -10px 40px rgba(0, 0, 0, 0.22)",
                overflow: "hidden",
              }}
            >
              <div className={coverScreenStyles.modalHandleBar}>
                <span className={coverScreenStyles.modalHandle} />
              </div>
              <header className={coverScreenStyles.header}>
                <button
                  type="button"
                  className={coverScreenStyles.backButton}
                  onClick={handleBack}
                  aria-label={t("common:back", "Back")}
                >
                  <ChevronLeft size={20} />
                </button>
                <h1 className={coverScreenStyles.title}>
                  {t("book_sidebar.cover_editor.photos_title", "My photos")}
                </h1>
              </header>
              <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflowY: "auto" }}>
                {/* isExpanded: true — this modal IS the full-screen "picking
                    a photo" view, not the compact carousel PanelMyAlbums
                    otherwise defaults to on mobile (useCarousel). Without
                    it, photos rendered as a single horizontal strip instead
                    of the scrollable grid this much vertical space expects. */}
                <PanelMyAlbums isExpanded />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <MorePageOptions
        isOpen={showMoreOptions}
        onClose={() => setShowMoreOptions(false)}
        pageIndex={activePageIndex}
        onExitScreen={handleBack}
      />
    </motion.div>
  );
};
