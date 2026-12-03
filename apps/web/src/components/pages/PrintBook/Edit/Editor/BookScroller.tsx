import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { ChevronUp, ChevronDown, Menu } from "lucide-react";
import { classNames } from "@hubside/ui";
import pageLabelStyles from "../PageLabel/PageLabel.module.css";
import styles from "./BookScroller.module.css";

const MIN_THUMB_HEIGHT = 56;

type Metrics = { top: number; height: number; visible: boolean };

type DragState = {
  pointerId: number;
  startY: number;
  startScrollTop: number;
  maxScrollTop: number;
  /** Pixel distance a full end-to-end drag maps onto `maxScrollTop` — the
   * real track height minus thumb/handle height. */
  scrollableTrack: number;
};

type Props = {
  /** The scrollable canvas viewport (`.bookEditor`, `overflow: auto`) this
   * scrubs — kept as a ref rather than a controlled value since scroll
   * position changes far too often to route through React state. */
  viewportRef: React.RefObject<HTMLDivElement | null>;
};

/**
 * A scrubber for the (often very tall) vertical page canvas — dragging it
 * scrolls the canvas directly instead of relying on the trackpad/wheel/
 * touch-scroll alone. Both platforms share the exact same tall track and
 * drag math; only the visible handle differs — desktop gets a centered
 * pill, mobile gets a half-circle tucked flush against the right edge
 * (flat side against the screen border) that slides up/down with scroll
 * position exactly like the desktop thumb.
 *
 * While dragging, each spread (PageSpread.module.css's .double/.single) is
 * shrunk around its own center via the `is-scrubbing` class toggled
 * directly on the viewport DOM node (bypassing React state on purpose —
 * this needs to react every frame of the drag, not on a render cycle), so
 * pages read as small thumbnails and are easier to tell apart while
 * scrubbing past them quickly — without changing the canvas's real
 * scrollHeight, since each spread's own grid row keeps its original size
 * (only what's painted inside it shrinks). A page-number bubble next to
 * the thumb/handle (also drag-only) says exactly which page is currently
 * centered, so the shrink doesn't cost legibility of *where* you are, only
 * of each page's own detail.
 */
export const BookScroller = ({ viewportRef }: Props) => {
  const { t } = useTranslation("print");
  const isMobile = useMedia("(max-width: 1023px)");
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const rafRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const [metrics, setMetrics] = useState<Metrics>({ top: 0, height: 0, visible: false });
  const [isDragging, setIsDragging] = useState(false);
  const [pageLabel, setPageLabel] = useState<string | null>(null);
  // How far below the viewport's own top edge the *canvas* (viewportRef)
  // actually starts right now. The header can be followed by a collapsible
  // product-summary bar (mobile only) and/or a locked/low-res/remote-update
  // banner (either platform — e.g. "This book has been submitted" once an
  // order locks it) — none of which are accounted for by any fixed CSS
  // constant, so a static "top: header-height + Npx" guess used to let the
  // track render up into that chrome once those extra bits were visible
  // (mobile), or into a banner specifically (desktop, previously assumed to
  // never stack anything above the canvas — it does). Measuring the
  // canvas's real rendered top instead guarantees the track never starts
  // above where the canvas itself does, no matter what's stacked above it,
  // how tall it currently is, or which platform this is.
  const [measuredTop, setMeasuredTop] = useState<number | null>(null);

  // Finds whichever page (BookPageWithContext/PageLabel's `book-page-*` id,
  // shared with the low-res warning banner's own scroll targets) sits
  // closest to the viewport's vertical center right now. DOM-measured on
  // purpose, same as the thumb metrics below — there's no React state
  // tracking "current page" for the vertical edit canvas (unlike preview
  // mode's currentSpread), and adding one purely for this readout would
  // mean re-rendering the whole page list on every scroll tick instead of
  // just this one small bubble.
  //
  // No shrink-correction needed here: each spread scales around its own
  // center (PageSpread.module.css), and a center-anchored scale never
  // moves an element's own center point — so rect.top + rect.height / 2
  // already reports the true position, mid-drag or not.
  const findCurrentPageElement = useCallback((viewport: HTMLDivElement): HTMLElement | null => {
    const referenceY = viewport.getBoundingClientRect().top + viewport.clientHeight / 2;
    const nodes = viewport.querySelectorAll<HTMLElement>('[id^="book-page-"]');
    let best: HTMLElement | null = null;
    let bestDist = Infinity;
    for (const el of nodes) {
      const rect = el.getBoundingClientRect();
      const dist = Math.abs(rect.top + rect.height / 2 - referenceY);
      if (dist < bestDist) {
        bestDist = dist;
        best = el;
      }
    }
    return best;
  }, []);

  const labelForPageElement = useCallback(
    (el: HTMLElement | null): string | null => {
      if (!el) return null;
      if (el.id === "book-page-front-cover") return t("book_step_selection.cover_page_short", "Cover");
      if (el.id === "book-page-back-cover") return t("book_step_selection.back_page_short", "Back");
      const match = el.id.match(/^book-page-(\d+)$/);
      if (!match) return null;
      // A spread is two printed pages side by side (DoublePageSpread's own
      // .double row — see PageSpread.tsx), not one — el's own immediate
      // parent IS that row (PageLabel's id sits on its own outermost div,
      // a direct child of it), so its other book-page-* child (if any; the
      // lead-in/trail-out filler next to a cover has none, an "empty" slot
      // never gets a PageLabel/id at all) is the page right beside this one.
      // Surfacing both — like the horizontal scrubber's own page pairs —
      // instead of just whichever one happened to be nearest the center.
      const siblingNumbers = Array.from(
        el.parentElement?.querySelectorAll<HTMLElement>('[id^="book-page-"]') ?? [el],
      )
        .map((sib) => sib.id.match(/^book-page-(\d+)$/)?.[1])
        .filter((n): n is string => !!n)
        .map(Number)
        .sort((a, b) => a - b);
      const label = siblingNumbers.length > 1
        ? `${siblingNumbers[0]}-${siblingNumbers[siblingNumbers.length - 1]}`
        : match[1];
      return t("book_step_selection.scroller_page_label", "Page {{n}}", { n: label });
    },
    [t],
  );

  const recompute = useCallback(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;

    setMeasuredTop(Math.max(0, viewport.getBoundingClientRect().top) + 8);

    const trackHeight = track.clientHeight;
    const { scrollHeight, clientHeight, scrollTop } = viewport;

    if (scrollHeight <= clientHeight + 1 || trackHeight <= 0) {
      setMetrics((m) => (m.visible ? { top: 0, height: 0, visible: false } : m));
      return;
    }

    const thumbHeight = Math.min(trackHeight, Math.max(MIN_THUMB_HEIGHT, (clientHeight / scrollHeight) * trackHeight));
    const maxScrollTop = scrollHeight - clientHeight;
    const scrollRatio = maxScrollTop > 0 ? scrollTop / maxScrollTop : 0;
    const top = scrollRatio * (trackHeight - thumbHeight);
    setMetrics({ top, height: thumbHeight, visible: true });

    if (isDraggingRef.current) setPageLabel(labelForPageElement(findCurrentPageElement(viewport)));
  }, [viewportRef, findCurrentPageElement, labelForPageElement]);

  const scheduleRecompute = useCallback(() => {
    if (rafRef.current != null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      recompute();
    });
  }, [recompute]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    recompute();

    // Scroll (wheel/trackpad/programmatic) keeps the thumb in sync; the
    // mutation observer catches everything that changes scrollHeight
    // without necessarily firing a scroll event of its own — pages
    // added/removed, or a mode switch (edit/sort/preview) reflowing
    // .spreads' grid — since scrollHeight is a live property, any of these
    // triggers reading it again is enough, we don't need to know *what*
    // changed, just *that* something might have.
    viewport.addEventListener("scroll", scheduleRecompute, { passive: true });
    window.addEventListener("resize", scheduleRecompute);
    const resizeObserver = new ResizeObserver(scheduleRecompute);
    resizeObserver.observe(viewport);
    const mutationObserver = new MutationObserver(scheduleRecompute);
    mutationObserver.observe(viewport, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    return () => {
      viewport.removeEventListener("scroll", scheduleRecompute);
      window.removeEventListener("resize", scheduleRecompute);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [viewportRef, recompute, scheduleRecompute]);

  const beginScrub = (clientY: number, pointerId: number) => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;

    const maxScrollTop = viewport.scrollHeight - viewport.clientHeight;
    if (maxScrollTop <= 0) return;

    // Jump straight to (roughly) where the pointer landed, centering the
    // thumb/handle under it, instead of requiring the user to grab it
    // exactly — pressing anywhere on the track scrubs from there right away.
    const trackRect = track.getBoundingClientRect();
    const handleHeight = metrics.height || MIN_THUMB_HEIGHT;
    const scrollableTrack = Math.max(1, trackRect.height - handleHeight);
    const clickRatio = Math.min(
      1,
      Math.max(0, (clientY - trackRect.top - handleHeight / 2) / scrollableTrack),
    );
    const startScrollTop = clickRatio * maxScrollTop;
    viewport.scrollTop = startScrollTop;
    viewport.classList.add("is-scrubbing");

    dragRef.current = { pointerId, startY: clientY, startScrollTop, maxScrollTop, scrollableTrack };
    isDraggingRef.current = true;
    setIsDragging(true);
    setPageLabel(labelForPageElement(findCurrentPageElement(viewport)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    beginScrub(e.clientY, e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const viewport = viewportRef.current;
    if (!drag || !viewport) return;
    const deltaY = e.clientY - drag.startY;
    const scrollDelta = (deltaY / drag.scrollableTrack) * drag.maxScrollTop;
    viewport.scrollTop = Math.min(drag.maxScrollTop, Math.max(0, drag.startScrollTop + scrollDelta));
  };

  // Self-contained (no event needed) so it can be called both from the
  // track's own onPointerUp/onPointerCancel AND from the window-level
  // fallback listeners below — releasePointerCapture uses the pointerId
  // stashed in dragRef rather than one read off whatever event triggered
  // this, since a window-level blur/visibilitychange isn't a pointer event.
  const stopScrubbing = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    isDraggingRef.current = false;
    setIsDragging(false);
    setPageLabel(null);

    const track = trackRef.current;
    if (track?.hasPointerCapture(drag.pointerId)) {
      track.releasePointerCapture(drag.pointerId);
    }

    const viewport = viewportRef.current;
    if (viewport) {
      // Whichever page you're releasing on gets its own little zoom pop
      // (PageLabel.module.css's landedZoom) on top of the normal un-shrink
      // transition every page gets — reads as "zooming into" that page
      // specifically, rather than the whole canvas just settling back to
      // full size. classList.remove-then-add (with a forced reflow
      // between) so the animation restarts even if a previous scrub's
      // timeout hasn't cleared it yet.
      const landedEl = findCurrentPageElement(viewport);
      viewport.classList.remove("is-scrubbing");
      if (landedEl) {
        landedEl.classList.remove(pageLabelStyles.landedZoom);
        void landedEl.offsetWidth;
        landedEl.classList.add(pageLabelStyles.landedZoom);
        setTimeout(() => landedEl.classList.remove(pageLabelStyles.landedZoom), 400);
      }
    }
  }, [viewportRef, findCurrentPageElement]);

  // Pointer capture (setPointerCapture above) is supposed to guarantee this
  // element gets the matching pointerup/pointercancel no matter where the
  // pointer physically is — but if the mouse button is released while the
  // window itself isn't focused (switching apps mid-drag, a devtools panel
  // grabbing focus, certain OS/browser quirks), that event can simply never
  // arrive, leaving the thumb "stuck" mid-drag with no further pointermove
  // to unstick it either. These window-level listeners are the fallback:
  // whenever focus/visibility changes while a drag is active, end it
  // regardless of whether a proper pointerup ever shows up.
  useEffect(() => {
    if (!isDragging) return;
    const stop = () => stopScrubbing();
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [isDragging, stopScrubbing]);

  return (
    <div
      ref={trackRef}
      className={classNames(styles.track, !metrics.visible && styles.track_hidden, isDragging && styles.track_dragging)}
      style={measuredTop != null ? { top: measuredTop } : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopScrubbing}
      onPointerCancel={stopScrubbing}
    >
      {isDragging && pageLabel && (
        <div className={styles.pageBubble} style={{ top: metrics.top + metrics.height / 2 }}>
          {pageLabel}
        </div>
      )}
      {isMobile ? (
        <div
          className={classNames(styles.handle, isDragging && styles.handle_dragging)}
          style={{ top: metrics.top, height: metrics.height }}
        >
          <ChevronUp size={11} strokeWidth={3} />
          <Menu size={12} strokeWidth={2.5} />
          <ChevronDown size={11} strokeWidth={3} />
        </div>
      ) : (
        <div
          className={classNames(styles.thumb, isDragging && styles.thumb_dragging)}
          style={{ top: metrics.top, height: metrics.height }}
        />
      )}
    </div>
  );
};
