import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "@xstate/react";
import { classNames } from "@hubside/ui";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { ChevronLeft, Keyboard, X } from "lucide-react";
import { resolveCoverFontCss, DEFAULT_COVER_LAYOUT_FONT } from "@/locales/lib/bookCommons";
import { useBookContext, useBookEditorContext, useBookData, useBookActions } from "../Context";
import { BookPageContextProvider } from "../Layout/PageContext";
import { EditorPageLayout } from "../PageLayout/EditorPageLayout";
import { getSpineTextInfo } from "../PageLayout/PageLayout.helpers";
import { CoverPolaroid4FrontBand, CoverPolaroid4BackBand } from "../Layout/CoverPolaroid4CreamBand";
import { PrintBookText } from "../Text/PrintBookText";
import { matchLayoutMode } from "../Context/bookEditorMachine.hooks";
import { BookEditorMode } from "../types";
import { EditSidebar, PanelMyAlbums, PanelExpandToggle } from "./BookSidebar";
import { PanelText } from "./panels/PanelText";
import { PhotoOptionsPanel } from "./PhotoOptionsPanel";
import { MorePageOptions } from "./MorePageOptions";
import styles from "./CoverEditorScreen.module.css";
import layoutStyles from "../Layout/BookLayout.module.css";
import panelStyles from "./panels/Panels.module.css";
import photoControlsStyles from "../PhotoControls/PhotoControlsDialog.module.css";

/**
 * Mobile-only, full-screen "Choose a cover" flow — replaces the small
 * bottom sheet BookSidebar otherwise renders for a cover's EDIT_LAYOUT
 * (and the WAIT_FOR_PHOTO it can trigger) with a dedicated screen that
 * covers the whole viewport, hiding PrintBookView's normal header instead
 * of sitting alongside it. Desktop never renders this (see BookSidebar).
 *
 * The preview is the *live* EditorPageLayout (same component the main
 * canvas uses) — not a static thumbnail — so its photo slot keeps its own
 * real "Add photo" placeholder/tap target and its title text stays
 * directly editable in place, exactly like the on-canvas cover does.
 * Front and back are laid out side by side in one scroll strip with a
 * single shared spine strip between them (.previewSpine, sized/positioned
 * in JS — see below) rather than each side drawing its own spine sliver, so
 * the title reads as one centred spine instead of two off-centre halves.
 * There is no separate Front/Back tab — scrolling *is* the selector: whichever side
 * settles centred becomes the one the panel below edits, so scrolling right
 * selects front and scrolling left selects back. The spine is a third,
 * narrower stop in between — scrolling (or tapping it) centres it too, and
 * while it's active the panel below swaps to a plain text editor for its
 * own texts[2] (PanelText's mode="text", the same bare textarea Text > Text
 * uses elsewhere) instead of EditSidebar. The spine's own text is also a
 * real click-to-edit PrintBookText (inlineEdit, matching desktop's
 * CoverSpreadCanvas) so tapping it while centred opens it directly, same as
 * tapping any other text slot.
 */
type Props = {
  // Fired synchronously the instant the user actually leaves this whole
  // screen (not the Remove/Replace/Filter/Crop-panel or photo-picker "back"
  // cases, which stay within it). Starts BookSidebar's slide-out right
  // away — CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION itself is sent by
  // BookSidebar only once that slide-out has actually finished, not here
  // (see BookSidebar's onExitComplete), so the machine's own
  // EDIT_LAYOUT.transitionFrom hold — and whatever it resets on the main
  // canvas underneath — only kicks in once this whole screen is already
  // gone, instead of overlapping with (and glitching) the tail end of the
  // close animation.
  onClosing?: () => void;
};

/**
 * Same designCarouselRow/designCarouselBtn/designCarouselClose recipe
 * EditSidebar's own Layout/Background/Text carousel uses (see BookSidebar.tsx)
 * — the spine and coverPolaroid4's secondary line bypass EditSidebar entirely
 * for a bare text editor (no Layout/Background tabs make sense for either),
 * but still need the same "which tab am I on, and how do I leave" affordance
 * every other tab already has, rather than the screen's own header (which
 * would look like *leaving the whole cover flow*, not just this one field).
 * Just a single always-selected "Text" entry — there's nothing else to
 * switch to from here — plus the same close (X) button on the right,
 * wired to a full exit (onClose) rather than closeTextSubTabs' "back to
 * Layout/Background" since this was never reached through that carousel.
 */
const SpineTextTabRow = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation("print");
  return (
    <div className={panelStyles.designCarouselRow}>
      <div className={panelStyles.designCarousel}>
        <button
          type="button"
          className={classNames(
            photoControlsStyles.toolbarBtn,
            panelStyles.designCarouselBtn,
            panelStyles.designCarouselBtn_selected,
          )}
          aria-pressed
          tabIndex={-1}
        >
          <Keyboard size={22} />
          <span>{t("book_sidebar.tabPanels.text.tab", "Text")}</span>
        </button>
      </div>
      <button
        type="button"
        className={panelStyles.designCarouselClose}
        onClick={onClose}
        aria-label={t("common:close", "Close")}
      >
        <X size={20} />
      </button>
    </div>
  );
};

export const CoverEditorScreen = ({ onClosing }: Props = {}) => {
  const { t } = useTranslation("print");
  const { bookModel } = useBookContext();
  const { service } = useBookEditorContext();
  const { allPages, book } = useBookData();
  const { removeSlotWithAutoLayout } = useBookActions();
  const liveEditLayout = useSelector(service, (s) => s.context.editLayout);
  // BookSidebar plays a slide-out for this whole screen (its "cover-flow"
  // AnimatePresence) only *after* `editLayout` has already cleared in the
  // very same render (both derive from the same context field) — so
  // without freezing the last value here, this screen would blank to
  // `null` the instant closing starts, leaving nothing visible to slide
  // away for that closing animation.
  const lastEditLayoutRef = useRef(liveEditLayout);
  if (liveEditLayout) lastEditLayoutRef.current = liveEditLayout;
  const ctxEditLayout = liveEditLayout ?? lastEditLayoutRef.current;
  const isPickingPhoto = useSelector(service, (s) => s.matches({ edit: "waitingForPhoto" }));
  const editSlot = useSelector(service, (s) => s.context.editSlot);
  const isEditingSlot = useSelector(service, (s) => matchLayoutMode(s, BookEditorMode.EDIT_SLOT));

  const scrollRef = useRef<HTMLDivElement>(null);
  const frontSlideRef = useRef<HTMLDivElement>(null);
  const backSlideRef = useRef<HTMLDivElement>(null);
  const spineSlideRef = useRef<HTMLDivElement>(null);
  // The spine isn't a real page (no pageIndex of its own in the state
  // machine — its text lives on frontCoverPage.texts[2]), so unlike front/
  // back it can't be represented in ctxEditLayout.pageIndex. This tracks
  // "the spine is the centred/active slide" independently, overriding the
  // front/back dimming and swapping the panel below to the spine's own text
  // editor while true.
  const [isSpineActive, setIsSpineActive] = useState(false);
  // A free-scrolling drag has no native scroll-snap actually pulling it to
  // an exact stop (.previewSlide's own scroll-snap-align is inert without a
  // scroll-snap-type on .previewScroll — see handleSideFromScroll's own
  // comment) — fine for front/back, 85% of the viewport wide, where a few
  // px of drift off dead-centre isn't visible, but the spine is a much
  // narrower target where the same drift reads as obviously off-centre.
  // Debounced (not a scrollIntoView on every tick, which would fight a
  // still-moving finger) — fires only once the gesture actually settles
  // near the spine, nudging it the rest of the way to true centre.
  const spineSettleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Whether EditSidebar's Layout tab is the active one — reported up so the
  // swipe-to-expand gesture below only engages there (Background/Text/the
  // slot photo-options panel have no collapsed/expanded state at all).
  const [isLayoutExpanded, setIsLayoutExpanded] = useState(false);
  isLayoutExpandedRef.current = isLayoutExpanded;
  const [isLayoutTabActive, setIsLayoutTabActive] = useState(false);
  // "More options" (•••, see EditSidebar's own onOpenMoreOptions) — just
  // Clear for a cover (MorePageOptions.tsx hides Delete/Move for
  // "frontCover"/"backCover" — a cover can't be deleted or reordered).
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  // Same drag-controls-from-a-handle recipe as ProProjectsPage's own mobile
  // actions sheet (dragListener off panelWrap itself, armed instead from
  // the grab handle / carousel row) — now that panelWrap *translates* (a
  // transform) between two real positions instead of animating `height`,
  // dragConstraints has an actual non-zero range to work with (0 at the top
  // / collapsedY at the bottom), which is what that pattern needs to engage
  // at all. An earlier version animated `height` directly with
  // dragConstraints pinned to {top:0,bottom:0} (no range, since the panel
  // was never meant to visually follow the finger) — framer-motion's drag
  // never meaningfully engaged with a zero-size range, so the gesture
  // silently did nothing.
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

  // Switching away from Layout/Photos to Background/Text: those have no
  // expand/collapse concept of their own (isLayoutTabActive false there),
  // so an isLayoutExpanded left over true would otherwise leave panelWrap
  // pinned at y: 0 (the "expanded" position) covering the whole screen
  // behind them for no reason.
  useEffect(() => {
    if (!isLayoutTabActive) setIsLayoutExpanded(false);
  }, [isLayoutTabActive]);

  // Only depend on bookModel (not ctxEditLayout), so they're safe to compute
  // above the early-return below and reuse both there and in the
  // measurement effect right after.
  const product = bookModel.product as any;
  const frontCanvasSize = product.front?.size;
  const backCanvasSize = product.back?.size;
  const spineWidth = product.spine?.width;

  // The spine strip between the two slides (see .previewSpine) is sized in
  // JS rather than CSS: it needs to be spineWidth/frontCanvasSize.width of
  // the front canvas's own *rendered* pixel width, and there's no pure-CSS
  // way for one flex sibling's size to reference a percentage of another's
  // rendered size. Re-measures on resize so it stays correct across
  // orientation changes/viewport widths.
  const frontCanvasRef = useRef<HTMLDivElement>(null);
  const [spineSize, setSpineSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = frontCanvasRef.current;
    if (!el || !spineWidth || !frontCanvasSize?.width) return;
    const update = (rect: { width: number; height: number }) => {
      if (!rect.width || !rect.height) return;
      setSpineSize({ width: (spineWidth / frontCanvasSize.width) * rect.width, height: rect.height });
    };
    update(el.getBoundingClientRect());
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) update(entry.contentRect);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [spineWidth, frontCanvasSize?.width]);

  const activePageIndex = ctxEditLayout?.pageIndex ?? null;

  type Side = "frontCover" | "backCover" | "spine";
  const switchSide = (side: Side) => {
    if (side === "spine") {
      if (isSpineActive) return;
      setIsSpineActive(true);
      return;
    }
    if (isSpineActive) setIsSpineActive(false);
    if (side === activePageIndex) return;
    service.send("EDIT_LAYOUT", { pageIndex: side, layoutId: allPages[side].layout.id });
  };

  // A tap (previewSwitchTarget, the dots) sets activePageIndex immediately,
  // which kicks off the scrollIntoView effect below — but that scroll takes
  // time, and for its first frames the side we just *left* is still, quite
  // legitimately, the one closest to centre (nothing has moved yet). Purely
  // from DOM geometry there is no way to tell that apart from a genuine
  // user scroll that simply hasn't gone anywhere yet, so handleSideFromScroll
  // would "correct" straight back to the old side. This flag tells the two
  // apart explicitly: tap-triggered switches suppress the scroll-driven
  // check until the programmatic scroll has had time to actually land.
  const suppressScrollDetectionRef = useRef(false);
  // Also tells the scrollIntoView effect below whether *this* activePageIndex
  // change came from a tap — only tap-triggered switches should trigger a
  // programmatic scroll; one firing mid-*scroll*-triggered switch fights the
  // finger still actively dragging the strip (that's the "bug lors du
  // changement" — a stutter right at the crossover), since the user's own
  // gesture is already mid-flight toward that exact side already.
  const pendingTapScrollRef = useRef(false);
  const switchSideByTap = (side: Side) => {
    suppressScrollDetectionRef.current = true;
    pendingTapScrollRef.current = true;
    switchSide(side);
  };

  // The switch button sits inside a scroll-snap container — a plain onClick
  // there is unreliable on touch, since the browser can read even a tiny
  // bit of finger movement as the start of a scroll/snap drag and swallow
  // the click entirely (this is why tapping the peeking cover did nothing
  // while scrolling to it still worked). Tracking the pointer's own
  // down→up distance and treating anything under 10px as a tap sidesteps
  // that instead of depending on the browser's own tap-vs-scroll call.
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);
  const handleSwitchPointerDown = (e: React.PointerEvent) => {
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };
  const handleSwitchPointerUp = (side: Side) => (e: React.PointerEvent) => {
    e.stopPropagation();
    const start = pointerDownPos.current;
    pointerDownPos.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 10) return;
    switchSideByTap(side);
  };

  // Bring the active side fully into view on first mount, and after a
  // tap-triggered switch (pendingTapScrollRef) — but NOT after a switch
  // that handleSideFromScroll itself just made from the user's own scroll:
  // that gesture is already carrying the strip toward that exact side, so
  // programmatically scrolling it too fights the finger still mid-drag
  // (see pendingTapScrollRef's own comment above). The suppression window
  // (see suppressScrollDetectionRef above) is timed to this same scroll's
  // own duration, cleared once it's had time to land.
  const isFirstScrollSyncRef = useRef(true);
  useEffect(() => {
    const isTapTriggered = pendingTapScrollRef.current;
    pendingTapScrollRef.current = false;
    if (!isFirstScrollSyncRef.current && !isTapTriggered) return;
    isFirstScrollSyncRef.current = false;

    const slide = isSpineActive
      ? spineSlideRef.current
      : activePageIndex === "backCover" ? backSlideRef.current : frontSlideRef.current;
    slide?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    const timeout = setTimeout(() => {
      suppressScrollDetectionRef.current = false;
    }, 500);
    return () => clearTimeout(timeout);
  }, [activePageIndex, isSpineActive]);

  // Scrolling is the only way to switch sides — whichever slide's centre
  // ends up closest to the container's own centre becomes the active one,
  // driving the panel below. A plain onScroll handler rather than an
  // IntersectionObserver: the observer needed activePageIndex in its own
  // effect deps to keep switchSide's closure fresh, which caused a
  // tap-then-immediately-revert bug (recreating the observer re-fires an
  // initial callback against the not-yet-scrolled position); moving that
  // freshness need to activePageIndexRef instead fixed the revert, but left
  // scrolling unable to reselect at all after a tap-triggered switch — a
  // direct per-scroll-event measurement has no equivalent "observer/ref
  // went stale relative to some other change" failure mode to hit in the
  // first place, since there's no separate observer lifecycle to keep in
  // sync — it just recomputes fresh off the DOM on every scroll event.
  const handleSideFromScroll = () => {
    if (suppressScrollDetectionRef.current) return;
    const container = scrollRef.current;
    const front = frontSlideRef.current;
    const back = backSlideRef.current;
    if (!container || !front || !back) return;
    const containerCenter = container.getBoundingClientRect().left + container.clientWidth / 2;
    const frontRect = front.getBoundingClientRect();
    const backRect = back.getBoundingClientRect();
    const frontDistance = Math.abs(frontRect.left + frontRect.width / 2 - containerCenter);
    const backDistance = Math.abs(backRect.left + backRect.width / 2 - containerCenter);
    const spine = spineSlideRef.current;

    let nearest: Side = frontDistance <= backDistance ? "frontCover" : "backCover";
    if (spine) {
      const spineRect = spine.getBoundingClientRect();
      const spineDistance = Math.abs(spineRect.left + spineRect.width / 2 - containerCenter);
      if (spineDistance <= frontDistance && spineDistance <= backDistance) nearest = "spine";
    }

    // Never allow a single scroll sample to jump straight from front to
    // back (or back to front) — the spine sits physically between them, so
    // a real drag always passes through its position, but a fast fling can
    // still land two scroll-event samples on opposite sides of a narrow
    // spine without either one ever measuring it as nearest (event
    // sampling gap, not a geometry problem). Clamping the *state* — not the
    // geometry — to "spine" whenever the raw nearest calculation would
    // otherwise skip straight over it guarantees it's always the
    // intermediate step, independent of how sparse sampling gets.
    const current: Side = isSpineActive ? "spine" : (activePageIndex === "backCover" ? "backCover" : "frontCover");
    const target: Side =
      (current === "frontCover" && nearest === "backCover") || (current === "backCover" && nearest === "frontCover")
        ? "spine"
        : nearest;

    if (target === "spine" && spine) {
      switchSide("spine");
      // Re-armed on every tick the spine is still the target, so it only
      // actually fires once movement has stopped for a beat — a continuing
      // drag/momentum scroll keeps pushing this back out.
      if (spineSettleTimeoutRef.current) clearTimeout(spineSettleTimeoutRef.current);
      spineSettleTimeoutRef.current = setTimeout(() => {
        spine.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }, 120);
      return;
    }
    // Moved on to front/back — a pending spine settle-snap from a moment
    // ago would now yank the view back to a spot the user has already
    // scrolled past.
    if (spineSettleTimeoutRef.current) {
      clearTimeout(spineSettleTimeoutRef.current);
      spineSettleTimeoutRef.current = null;
    }
    switchSide(target);
  };
  // Catches the initial mount/layout position too (e.g. after switching
  // covers elsewhere and coming back here), not just subsequent scrolling.
  useEffect(handleSideFromScroll, [service, allPages]);
  useEffect(() => () => {
    if (spineSettleTimeoutRef.current) clearTimeout(spineSettleTimeoutRef.current);
  }, []);

  if (!ctxEditLayout) return null;

  // Spine active overrides front/back — only one of the three is ever the
  // centred/interactive one at a time.
  const isBackActive = activePageIndex === "backCover" && !isSpineActive;
  const isFrontActive = activePageIndex === "frontCover" && !isSpineActive;

  const spineInfo = getSpineTextInfo(book.frontCoverPage, bookModel.product.id);
  // Same resolution as desktop's CoverSpreadCanvas — the spine's font must
  // NOT be hardcoded (unlike the old read-only .previewSpineText span,
  // which had a fixed "Ubuntu" that would have silently overridden
  // coverPolaroid4's Cassandre RM Medium), since PrintBookText's className
  // lands directly on its own outer div and a declaration made there always
  // wins over one inherited from this wrapper.
  const frontLayoutId = book.frontCoverPage.layout.id;
  // Same "bare text editor, no other tabs" treatment as the spine — tapping
  // coverPolaroid4's secondary line (PrintBookText's inlineEdit routing,
  // see PrintBookText.tsx's onClick) dispatches EDIT_LAYOUT with
  // textIndex:1, which this reads directly rather than depending on
  // sidebarNav's designPanel/textSubTab: those are themselves driven by
  // EditSidebar's own SYNC_TAB_AVAILABILITY effect, which only runs while
  // EditSidebar is actually mounted — checking them here to decide whether
  // to *replace* EditSidebar would be circular. ctxEditLayout.textIndex
  // has no such issue: tapping the primary title, a photo (isEditingSlot,
  // checked first below), or scrolling to a different slide all correctly
  // move it away from 1 (or bypass this check first), same escape pattern
  // the spine already relies on (scroll away). Gated to coverPolaroid4
  // specifically — a different layout's own real texts[1] slot should
  // still get the full Text/Font/Colour/Overlay tabs.
  const isSecondaryActive =
    frontLayoutId === "coverPolaroid4" &&
    ctxEditLayout.pageIndex === "frontCover" &&
    ctxEditLayout.textIndex === 1;
  const coverTextColor = spineInfo.textColor ?? "#000";
  const coverDefaultFont = DEFAULT_COVER_LAYOUT_FONT[frontLayoutId];
  const coverFontStyle = book.frontCoverPage.fontStyle ?? coverDefaultFont?.fontStyle ?? undefined;
  const coverSecondaryFontFamily =
    frontLayoutId === "coverPolaroid4" ? resolveCoverFontCss("cassandre-rm-medium") : undefined;
  const frontAspectRatio = frontCanvasSize ? `${frontCanvasSize.width} / ${frontCanvasSize.height}` : "1";
  const backAspectRatio = backCanvasSize ? `${backCanvasSize.width} / ${backCanvasSize.height}` : "1";
  const frontPage = allPages.frontCover;
  const backPage = allPages.backCover;
  const slotPage = editSlot ? allPages[editSlot.pageIndex] : null;
  const slotPhoto = slotPage && editSlot ? slotPage.photos?.[editSlot.photoIndex] : null;

  const handleBack = () => {
    if (isEditingSlot) {
      service.send("CANCEL_EDIT_SLOT_MODE");
    } else if (isPickingPhoto) {
      service.send("CANCEL_WAITING_PHOTO");
    } else {
      // BookSidebar itself now sends CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION
      // — only once its own slide-out has actually finished playing (its
      // AnimatePresence's onExitComplete) — instead of doing it here right
      // away. Sending it immediately used to start the machine's
      // EDIT_LAYOUT.transitionFrom hold (and, with it, the main canvas
      // underneath resetting its own edit-mode-only state) at the same
      // moment the slide-out merely started, so that reset became visible
      // as a glitch once the sliding screen had narrowed down to a sliver,
      // right near the end of the close animation.
      onClosing?.();
    }
  };

  // Plain Design view (not the Remove/Replace/Filter/Crop panel): no header
  // at all — EditSidebar's own Layout/Background/Text row carries a close
  // button instead (designCarouselClose). The spine and coverPolaroid4's
  // secondary line bypass EditSidebar for a bare text editor (see the
  // panelContent branches further down), but get their own version of that
  // same carousel-row + close button — not a header — so scrolling to the
  // spine still has a way out (see spineCloseRow below).
  const isDesignView = !isEditingSlot;

  return (
    <motion.div
      key="cover-editor"
      style={{ position: "fixed", inset: 0, zIndex: 200 }}
      exit={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      <div className={styles.screen}>
        {!isDesignView && (
          <header className={classNames(styles.header, isEditingSlot && styles.header_bare)}>
            <button
              type="button"
              className={styles.backButton}
              onClick={handleBack}
              aria-label={t("common:back", "Back")}
            >
              <ChevronLeft size={20} />
            </button>
            {!isEditingSlot && (
              <h1 className={styles.title}>
                {t("book_sidebar.cover_editor.title", "Choose a cover")}
              </h1>
            )}
          </header>
        )}

        <div
          // gb-force-light (see its own comment in global.css) — same
          // printed-page canvas as Spreads.tsx's own spreadsViewport, just
          // this screen's mobile-only cover flow's version of it.
          className={classNames(styles.previewScroll, "gb-force-light")}
          ref={scrollRef}
          onScroll={handleSideFromScroll}
          onClick={() => {
            // Tapping the empty area around the cover (not the cover itself
            // — each slide stops its own click from bubbling this far)
            // closes the photo-options panel and returns to the Design one.
            if (isEditingSlot) service.send("CANCEL_EDIT_SLOT_MODE");
          }}
        >
          <div className={styles.previewCoverBlock}>
            {backPage && (
              <div
                ref={backSlideRef}
                className={classNames(
                  styles.previewSlide,
                  styles.previewSlide_back,
                  !isBackActive && styles.previewSlide_inactive,
                )}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  className={classNames(styles.previewCanvas, styles.previewCanvas_flat)}
                  style={{ aspectRatio: backAspectRatio }}
                >
                  <BookPageContextProvider page={backPage} pageIndex="backCover">
                    <EditorPageLayout hideSpine />
                  </BookPageContextProvider>
                  <CoverPolaroid4BackBand frontCoverPage={frontPage} />
                  {!isBackActive && (
                    <button
                      type="button"
                      className={styles.previewSwitchTarget}
                      aria-label={t("book_sidebar.cover_side.back", "Back cover")}
                      onPointerDown={handleSwitchPointerDown}
                      onPointerUp={handleSwitchPointerUp("backCover")}
                      onClick={(e) => e.stopPropagation()}
                    />
                  )}
                </div>
              </div>
            )}
            {backPage && frontPage && spineWidth && spineSize && (
              <div
                ref={spineSlideRef}
                className={classNames(
                  styles.previewSpine,
                  spineInfo.isSoftcover && styles.previewSpine_soft,
                  !isSpineActive && styles.previewSlide_inactive,
                )}
                style={{
                  width: spineSize.width,
                  height: spineSize.height,
                  backgroundColor: spineInfo.backgroundColor,
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {!spineInfo.isSoftcover && (
                  <div
                    style={{
                      pointerEvents: isSpineActive ? undefined : "none",
                      ["--text-color" as string]: coverTextColor,
                      ["--page-font-weight" as string]: "500",
                      ...(coverSecondaryFontFamily
                        ? { fontFamily: coverSecondaryFontFamily }
                        : spineInfo.fontFamily
                          ? { fontFamily: spineInfo.fontFamily }
                          : {}),
                      ...(coverFontStyle ? { fontStyle: coverFontStyle } : {}),
                    } as React.CSSProperties}
                  >
                    <PrintBookText
                      className={layoutStyles.coverSpineSimpleText}
                      text={
                        book.frontCoverPage.texts?.[2]
                        || (frontLayoutId === "coverPolaroid4" ? "Marraige de Sarah et Amine - juillet 2026" : "")
                      }
                      slotInfo={{ pageIndex: "frontCover", textIndex: 2 }}
                      maxLength={125}
                      fontSize="md"
                      maxLines={1}
                      inlineEdit
                      styleOverride={{ fontSize: "2.215cqh", height: "80cqh" }}
                    />
                  </div>
                )}
                {!isSpineActive && (
                  <button
                    type="button"
                    className={styles.previewSwitchTarget}
                    aria-label={t("book_sidebar.cover_side.spine", "Spine")}
                    onPointerDown={handleSwitchPointerDown}
                    onPointerUp={handleSwitchPointerUp("spine")}
                    onClick={(e) => e.stopPropagation()}
                  />
                )}
              </div>
            )}
            {frontPage && (
              <div
                ref={frontSlideRef}
                className={classNames(
                  styles.previewSlide,
                  styles.previewSlide_front,
                  !isFrontActive && styles.previewSlide_inactive,
                )}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  ref={frontCanvasRef}
                  className={classNames(styles.previewCanvas, styles.previewCanvas_flat)}
                  style={{ aspectRatio: frontAspectRatio }}
                >
                  <BookPageContextProvider page={frontPage} pageIndex="frontCover">
                    <EditorPageLayout hideSpine />
                  </BookPageContextProvider>
                  <CoverPolaroid4FrontBand frontCoverPage={frontPage} productId={bookModel.product.id} />
                  {!isFrontActive && (
                    <button
                      type="button"
                      className={styles.previewSwitchTarget}
                      aria-label={t("book_sidebar.cover_side.front", "Front cover")}
                      onPointerDown={handleSwitchPointerDown}
                      onPointerUp={handleSwitchPointerUp("frontCover")}
                      onClick={(e) => e.stopPropagation()}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* panelWrap is now always position: absolute (see its own CSS) —
            it no longer reserves space as a flex sibling, so without this
            margin the collapsed panel's own peeking height would sit right
            on top of (and hide) these front/back dots instead of resting
            below them. */}
        {backPage && frontPage && (
          <div
            className={styles.previewDots}
            role="tablist"
            aria-label={t("book_sidebar.cover_side.label", "Cover side")}
            style={{ marginBottom: panelHeight ?? undefined }}
          >
            <button
              type="button"
              role="tab"
              className={classNames(
                styles.previewDot,
                isBackActive && styles.previewDot_active,
              )}
              onClick={() => switchSideByTap("backCover")}
              aria-selected={isBackActive}
              aria-label={t("book_sidebar.cover_side.back", "Back cover")}
            />
            {!spineInfo.isSoftcover && (
              <button
                type="button"
                role="tab"
                className={classNames(
                  styles.previewDot,
                  isSpineActive && styles.previewDot_active,
                )}
                onClick={() => switchSideByTap("spine")}
                aria-selected={isSpineActive}
                aria-label={t("book_sidebar.cover_side.spine", "Spine")}
              />
            )}
            <button
              type="button"
              role="tab"
              className={classNames(
                styles.previewDot,
                isFrontActive && styles.previewDot_active,
              )}
              onClick={() => switchSideByTap("frontCover")}
              aria-selected={isFrontActive}
              aria-label={t("book_sidebar.cover_side.front", "Front cover")}
            />
          </div>
        )}

        <motion.div
          ref={panelWrapRef}
          className={styles.panelWrap}
          // Always the full screen height (see .panelWrap's own CSS) —
          // *translated* down while collapsed instead of being shorter, so
          // previewScroll (outside panelWrap entirely now) never shares
          // flex space with it and never gets resized/crushed by it,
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
            <div className={styles.panelGrabHandle} />
          )}
          <div
            ref={panelContentRef}
            className={classNames(styles.panelScroll, isLayoutExpanded && styles.panelScroll_expanded)}
          >
            {isEditingSlot && editSlot ? (
              <div className={styles.panelPadded}>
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
            ) : isSpineActive ? (
              // The spine isn't a real page — no Layout/Background tabs make
              // sense for it, just its own text, same bare textarea as any
              // other slot's Text > Text (PanelText's mode="text"). Single
              // wrapper (not a bare fragment) so panelScroll's own
              // `> div { padding-bottom: 25px }` rule (CoverEditorScreen.
              // module.css) lands on this one child, same as it does for
              // every other panel — a fragment would've put SpineTextTabRow
              // and panelPadded each directly under panelScroll instead,
              // both individually padded. spineTextPanel itself cancels
              // that padding right back out — see its own comment.
              <div className={styles.spineTextPanel}>
                <SpineTextTabRow onClose={handleBack} />
                <div className={styles.panelPadded}>
                  <PanelText pageIndex="frontCover" textIndex={2} mode="text" />
                </div>
              </div>
            ) : isSecondaryActive ? (
              // Same bare treatment as the spine — coverPolaroid4's
              // secondary line is fixed size/weight/font, not adjustable
              // via Font/Colour/Overlay (see CoverPolaroid4CreamBand's own
              // --text-scale:1 lock), so those tabs would just be dead
              // controls here.
              <div className={styles.spineTextPanel}>
                <SpineTextTabRow onClose={handleBack} />
                <div className={styles.panelPadded}>
                  <PanelText pageIndex="frontCover" textIndex={1} mode="text" />
                </div>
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

      {/* "My photos" picker modal with backdrop blur & fluid spring animation */}
      <AnimatePresence>
        {isPickingPhoto && (
          <>
            {/* Backdrop */}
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
            {/* Modal Sheet Card */}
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
              <div className={styles.modalHandleBar}>
                <span className={styles.modalHandle} />
              </div>
              <header className={styles.header}>
                <button
                  type="button"
                  className={styles.backButton}
                  onClick={handleBack}
                  aria-label={t("common:back", "Back")}
                >
                  <ChevronLeft size={20} />
                </button>
                <h1 className={styles.title}>
                  {t("book_sidebar.cover_editor.photos_title", "My photos")}
                </h1>
              </header>
              <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflowY: "auto" }}>
                {/* isExpanded: true — same reasoning as PageEditorScreen's
                    own "My photos" modal (see its own comment). */}
                <PanelMyAlbums isExpanded />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {activePageIndex != null && (
        <MorePageOptions
          isOpen={showMoreOptions}
          onClose={() => setShowMoreOptions(false)}
          pageIndex={activePageIndex}
          onExitScreen={handleBack}
        />
      )}
    </motion.div>
  );
};
