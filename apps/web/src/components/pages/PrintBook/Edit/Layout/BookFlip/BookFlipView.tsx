import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useSelector } from "@xstate/react";
import { useTranslation } from "react-i18next";
import { classNames } from "@hubside/ui";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { UniqueIdentifier } from "@dnd-kit/core";
import type { GenericBookPage } from "@/locales/lib/bookCommons";

import { useBookContext, useBookEditorContext, useBookData } from "../../Context";
import { useCurrentSpreadControls } from "../../Context/bookEditorMachine.hooks";
import { BookEditorMode } from "../../types";
import { BookPage, BookPageContextProvider } from "../../Page/BookPage";
import { useBookLayoutContext } from "../BookLayout.context";
import { usePreviewPage } from "../Spreads.hooks";
import { BookPageWithContext, getSpreadPageRefs, PreviewModeToggle, type SpreadPageRef } from "../Spreads";
import { CoverPolaroid4FrontBand, CoverPolaroid4BackBand } from "../CoverPolaroid4CreamBand";
import { CoverSpine } from "../CoverSpine";
import layoutStyles from "../BookLayout.module.css";
import styles from "./BookFlipView.module.css";

// Exported for Spreads.tsx's own "Défilement" (scroll) preview mode, which
// reuses PageScrubber below with its own slide list (see that file's
// useScrollSlides) — the scroll viewport's real DOM spread count diverges
// from this view's own useSlides whenever hasCombinedCover is true (front+
// back merge into one spread there, never here — a flip book always needs
// its two covers as separate turnable pages), so it can't just reuse this
// view's own slides as-is.
export type CoverSlot = {
  kind: "cover";
  page: GenericBookPage;
  pageIndex: "frontCover" | "backCover";
  location: "front" | "back";
};

export type FlipSlot = SpreadPageRef | CoverSlot;
export type Slide = { left: FlipSlot | null; right: FlipSlot | null };

const useSlides = (): Slide[] => {
  const { product } = useBookContext();
  const { book } = useBookData();
  const { spreads } = useBookLayoutContext();

  const offsetBefore = product.offsets?.before ?? 0;
  const offsetAfter = product.offsets?.after ?? 0;
  const totalPages = book.pages.length + offsetBefore + offsetAfter;

  return useMemo(() => {
    const slides: Slide[] = [];

    if (product.front?.printable) {
      slides.push({
        left: null,
        right: { kind: "cover", page: book.frontCoverPage, pageIndex: "frontCover", location: "front" },
      });
    }

    spreads.forEach((originalIndex: UniqueIdentifier) => {
      const spreadIndex = Number(originalIndex);
      const { left, right } = getSpreadPageRefs(spreadIndex, offsetBefore, offsetAfter, totalPages, book.pages);
      slides.push({ left, right });
    });

    if (product.back?.printable) {
      slides.push({
        left: { kind: "cover", page: book.backCoverPage, pageIndex: "backCover", location: "back" },
        right: null,
      });
    }

    return slides;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, book, spreads, offsetBefore, offsetAfter, totalPages]);
};

const CoverPage = ({ slot, className }: { slot: CoverSlot; className?: string }) => {
  const { product } = useBookContext();
  const { book } = useBookData();
  const previewPage = usePreviewPage(slot.page, slot.pageIndex);
  // coverPolaroid4's cream-band overlay lives outside <BookPage> itself (see
  // CoverPolaroid4CreamBand) — CoverSpread (the combined front|spine|back
  // canvas) already renders it, but this "book" preview mode renders each
  // cover through its own single-page slot, which was missing it entirely.
  // Needs a positioned wrapper the same shape as CoverSpread's own
  // .coverCanvas: the band's cqh-based sizing resolves against this
  // container's own container-type:size box.
  const coverSize = (product as any)[slot.location]?.size;
  const aspectRatio = coverSize ? `${coverSize.width} / ${coverSize.height}` : "1";
  return (
    <div className={classNames(layoutStyles.coverCanvas, className)} style={{ aspectRatio }}>
      <BookPageContextProvider page={previewPage} pageIndex={slot.pageIndex} location={slot.location}>
        {/* hideSpine: this slot gets its own proper CoverSpine overlay
            below instead — same reasoning as CoverSpreadCanvas passing it
            to its two BookPage panels, so EditorPageLayout's generic
            spineZone doesn't also render (unstyled, unrotated, and wrong
            for coverPolaroid4 specifically) underneath/behind it. */}
        <BookPage hideSpine />
      </BookPageContextProvider>
      {slot.location === "front" ? (
        <CoverPolaroid4FrontBand frontCoverPage={slot.page} productId={(product as any).id} />
      ) : (
        <CoverPolaroid4BackBand frontCoverPage={book.frontCoverPage} />
      )}
      <CoverSpine position={slot.location === "front" ? "overlay-left" : "overlay-right"} />
    </div>
  );
};

const RenderFlipSlot = ({
  slot,
  className,
}: {
  slot: FlipSlot | null;
  className?: string;
}) => {
  if (!slot) {
    return null;
  }

  if (slot.kind === "empty") {
    return (
      <BookPageContextProvider
        page={{ layout: { id: "empty" }, photos: [], texts: null, colors: null, backgrounds: null, coverTemplateId: null, backgroundTexture: null, fontFamily: null, fontSize: null, textColor: null, fontWeight: null, fontStyle: null, textShadow: null, textOverlayColor: null, textOverlayPadding: null, textOverlayOpacity: null, textOverlayWidth: null }}
        pageIndex={slot.pageIndex}
        location={slot.location}
      >
        <BookPage className={className} isActive={false} />
      </BookPageContextProvider>
    );
  }

  if (slot.kind === "page") {
    return (
      <BookPageWithContext
        page={slot.page}
        pageIndex={slot.pageIndex}
        location={slot.location}
        className={className}
      />
    );
  }

  return <CoverPage slot={slot} className={className} />;
};

// Fades each slot's content in on a scrub-driven page change (GO_TO_SPREAD —
// prev/next's own flap animation is untouched, see the `flip &&` gate at the
// call site) so dragging the scrubber reads as pages actually turning
// underneath the thumb, not a hard cut. Keyed on `spreadKey` (currentSpread)
// rather than wrapped in AnimatePresence: this only needs a fresh mount to
// replay initial → animate on every change, not a coordinated exit/enter
// crossfade — the latter needs both frames positioned absolutely to overlap,
// which would pull this slot out of normal flow and collapse `.slot`'s
// height (it has none of its own; every page is sized via its own
// aspect-ratio, not a parent-provided height for a position:absolute child
// to fill).
//
// `fade` (BookFlipView's own isScrubbing) gates whether THIS remount plays
// the animation at all — without it, the remount that happens the instant an
// arrow-flip's flap finishes (currentSpread only updates once `flip` clears,
// see handleFlipComplete) would replay the exact same fade right on top of
// the flap's own reveal, doubling up as a flash instead of a single motion.
const ScrubTransition = ({
  spreadKey,
  fade,
  children,
}: {
  spreadKey: number;
  fade: boolean;
  children: React.ReactNode;
}) => (
  <motion.div
    key={spreadKey}
    initial={fade ? { opacity: 0 } : false}
    animate={{ opacity: 1 }}
    transition={{ duration: 0.18, ease: "easeOut" }}
  >
    {children}
  </motion.div>
);

type FlipDir = "next" | "prev";

const FlapPage = ({
  dir,
  front,
  back,
  onComplete,
}: {
  dir: FlipDir;
  front: FlipSlot | null;
  back: FlipSlot | null;
  onComplete: () => void;
}) => {
  const isNext = dir === "next";
  // Same duration/easing as the flap's own rotateY, deliberately not driven
  // by the literal rotateY value (Chromium's 3D transforms don't expose that
  // cheaply to JS mid-animation without a manual rAF/useMotionValue rig) —
  // a keyframed opacity pulse peaking near the midpoint (when the page is
  // roughly edge-on and would cast the most shadow) reads as "cast by the
  // turning page" close enough without it.
  const flipTransition = { duration: 0.68, ease: [0.4, 0, 0.2, 1] as const };

  return (
    <>
      {/* Lands on whichever slot the page is swinging OVER TO — flap_right
          (isNext) pivots from the gutter and arcs across the left slot;
          flap_left (prev) arcs across the right slot. */}
      <motion.div
        className={classNames(styles.turnShadow, isNext ? styles.turnShadow_left : styles.turnShadow_right)}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0.45, 0] }}
        transition={{ ...flipTransition, times: [0, 0.55, 1] }}
      />
      <motion.div
        className={classNames(styles.flap, isNext ? styles.flap_right : styles.flap_left)}
        style={{ transformOrigin: isNext ? "left center" : "right center" }}
        initial={{ rotateY: 0 }}
        animate={{ rotateY: isNext ? -180 : 180 }}
        transition={flipTransition}
        onAnimationComplete={onComplete}
      >
        <div className={classNames(styles.face, styles.faceFront)}>
          <RenderFlipSlot slot={front} className={isNext ? layoutStyles.page_right : layoutStyles.page_left} />
        </div>
        <div className={classNames(styles.face, styles.faceBack)}>
          <RenderFlipSlot slot={back} className={isNext ? layoutStyles.page_left : layoutStyles.page_right} />
        </div>
      </motion.div>
    </>
  );
};

// Covers aren't pages — they don't carry a page number of their own — so
// each slide is classified first: a front/back cover slide (CoverSlot on one
// side, null on the other) reports as such rather than a page. A real
// spread's two SpreadPageRefs (one on each side, "empty" only for the
// lead-in/trail-out filler next to a cover) carry the actual printed page
// numbers directly on `.index` — the same numbering PageLabel/BookScroller
// already show elsewhere — so the bubble below surfaces that same pair
// (e.g. "4-5"), not a slide count.
type SlidePageInfo =
  | { kind: "frontCover" }
  | { kind: "backCover" }
  | { kind: "pages"; pages: number[] };

const getSlidePageInfo = (slide: Slide): SlidePageInfo => {
  if (slide.right?.kind === "cover") return { kind: "frontCover" };
  if (slide.left?.kind === "cover") return { kind: "backCover" };
  const pages = [slide.left, slide.right]
    .filter((ref): ref is SpreadPageRef => !!ref && ref.kind === "page")
    .map((ref) => ref.index)
    .sort((a, b) => a - b);
  return { kind: "pages", pages };
};

const labelForSlidePageInfo = (
  info: SlidePageInfo | undefined,
  t: (key: string, fallback: string) => string,
): string | null => {
  if (!info) return null;
  if (info.kind === "frontCover") return t("book_step_selection.cover_page_short", "Cover");
  if (info.kind === "backCover") return t("book_step_selection.back_page_short", "Back");
  if (info.pages.length === 0) return null;
  return info.pages.length > 1 ? `${info.pages[0]}-${info.pages[1]}` : `${info.pages[0]}`;
};

// "Aller à la page" — horizontal counterpart of the vertical page scrubber
// (Editor/BookScroller.tsx) used on the main edit canvas: a wide invisible
// hit area over a thin visible line, with a graspable pill thumb riding
// along it. Dragging (or just tapping the track) cuts straight to whichever
// slide the pointer lands on — GO_TO_SPREAD, no flap animation (see the
// machine's own comment on that event) — same live-update feel as
// BookScroller's own scrollTop drag, just mapped onto discrete slides
// instead of continuous scroll. Sits at the top of the book (own fixed
// position, not inside layoutStyles.previewControls, which is a mid-height
// prev/next row) so it reads as a header for the whole flip view. Exported —
// Spreads.tsx's own "Défilement" preview mode reuses this exact component
// (own slides array, see that file's useScrollSlides) instead of a second
// copy, so both preview modes' page-jump control stay visually/behaviorally
// identical.
export const PageScrubber = ({
  slides,
  currentSpread,
  isDragging,
  onDraggingChange,
}: {
  slides: Slide[];
  currentSpread: number;
  isDragging: boolean;
  // Lifted to BookFlipView (rather than local state here) — it also gates
  // ScrubTransition's fade so a drag-driven page change reads as a soft
  // transition while an arrow-flip's own flap animation (which doesn't touch
  // this at all) stays exactly as instant as it already was.
  onDraggingChange: (dragging: boolean) => void;
}) => {
  const { t } = useTranslation("print");
  const { service } = useBookEditorContext();
  const { goToSpread } = useCurrentSpreadControls(service);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const totalSlides = slides.length;

  const slidePageInfos = useMemo(() => slides.map(getSlidePageInfo), [slides]);

  // The thumb/label track the pointer live, but the actual page (GO_TO_SPREAD
  // — a real re-render of the whole book/spread underneath, or a scrollIntoView
  // in "Défilement") only commits once, on release. Committing on every
  // pointermove tick instead (the previous behaviour) meant a book with many
  // pages fired dozens of those underneath a single fast drag, visibly
  // stuttering — this keeps the drag itself cheap (only local state) and pays
  // the real cost once, exactly when the user actually lets go.
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const indexFromClientX = useCallback(
    (clientX: number): number | null => {
      const track = trackRef.current;
      if (!track || totalSlides <= 1) return null;
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return Math.round(ratio * (totalSlides - 1));
    },
    [totalSlides],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragPointerIdRef.current = e.pointerId;
    onDraggingChange(true);
    setDragIndex(indexFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    setDragIndex(indexFromClientX(e.clientX));
  };

  // `clientX` (when the caller has one — a genuine release, not a cancel/
  // blur) resolves the index straight from the release coordinate rather
  // than trusting `dragIndex`'s last *pointermove* sample, which routinely
  // lags a few px behind where the pointer actually lifts off. With few
  // slides packed into the track that slack rarely crosses an index
  // boundary, but with many (each occupying only a couple of px of it) it
  // does, so the page landed on after releasing could end up one off from
  // where the thumb visually settled.
  const commitAndStop = useCallback(
    (clientX?: number) => {
      if (dragPointerIdRef.current == null) return;
      const finalIndex = clientX != null ? indexFromClientX(clientX) : dragIndex;
      if (finalIndex != null) goToSpread(finalIndex, totalSlides);
      const track = trackRef.current;
      if (track?.hasPointerCapture(dragPointerIdRef.current)) {
        track.releasePointerCapture(dragPointerIdRef.current);
      }
      dragPointerIdRef.current = null;
      setDragIndex(null);
      onDraggingChange(false);
    },
    [indexFromClientX, dragIndex, goToSpread, totalSlides, onDraggingChange],
  );

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    commitAndStop(e.clientX);
  };

  // A cancelled gesture (vs. a real release) discards whatever the pointer
  // was last hovering over instead of committing it — same as e.g. a select
  // dropdown closed by Escape not applying the currently-highlighted option.
  const cancelDrag = useCallback(() => {
    if (dragPointerIdRef.current == null) return;
    const track = trackRef.current;
    if (track?.hasPointerCapture(dragPointerIdRef.current)) {
      track.releasePointerCapture(dragPointerIdRef.current);
    }
    dragPointerIdRef.current = null;
    setDragIndex(null);
    onDraggingChange(false);
  }, [onDraggingChange]);

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    cancelDrag();
  };

  // Pointer capture is supposed to guarantee this element gets the matching
  // pointerup no matter where the pointer physically ends up — but if the
  // button is released while the window itself isn't focused, that event
  // can simply never arrive (same fallback BookScroller itself relies on).
  useEffect(() => {
    if (!isDragging) return;
    const onWindowPointerUp = (e: PointerEvent) => commitAndStop(e.clientX);
    window.addEventListener("pointerup", onWindowPointerUp);
    window.addEventListener("pointercancel", cancelDrag);
    window.addEventListener("blur", cancelDrag);
    document.addEventListener("visibilitychange", cancelDrag);
    return () => {
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", cancelDrag);
      window.removeEventListener("blur", cancelDrag);
      document.removeEventListener("visibilitychange", cancelDrag);
    };
  }, [isDragging, commitAndStop, cancelDrag]);

  // While dragging, the thumb/label preview the pointer's own live position
  // — the committed `currentSpread` (and everything under it) doesn't move
  // until release, see above.
  const displayIndex = isDragging && dragIndex != null ? dragIndex : currentSpread;
  const ratio = totalSlides > 1 ? displayIndex / (totalSlides - 1) : 0;
  const label = labelForSlidePageInfo(slidePageInfos[displayIndex], t);

  return (
    // Centering (left:50%/translateX(-50%)) lives in plain CSS on this
    // outer, non-animated div now, not in the motion element below —
    // desktop nests this whole thing inside .previewBottomBar (see that
    // class' own doc), where it needs to become a normal, non-centered flex
    // child instead. That override is a plain CSS rule; splitting the
    // centering out of framer-motion's own inline transform (see the inner
    // motion.div's own comment on why x used to live there) is what makes
    // it overridable at all.
    <div className={styles.scrubberWrap}>
      <motion.div
        className={styles.scrubberSlide}
        // Only y/opacity animate here — x is no longer part of this
        // element's own transform (see .scrubberWrap's doc above), so
        // there's nothing for framer motion's inline transform write to
        // clobber any more.
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
      >
        <div
          ref={trackRef}
          className={classNames(styles.scrubberTrack, isDragging && styles.scrubberTrack_dragging)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          role="slider"
          aria-label={t("book_step_selection.modes.preview.go_to_page", "Aller à la page")}
          aria-valuemin={0}
          aria-valuemax={Math.max(0, totalSlides - 1)}
          aria-valuenow={displayIndex}
          aria-valuetext={label ?? undefined}
        >
          {/* The thumb itself carries the page label (no separate floating
              bubble above it) — dragging just grows/darkens this same pill,
              same idea as BookScroller's own thumb_dragging, instead of
              swapping to a second element. */}
          <div
            className={classNames(styles.scrubberThumb, isDragging && styles.scrubberThumb_dragging)}
            style={{ left: `${ratio * 100}%` }}
          >
            {label}
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export const BookFlipView = () => {
  const { service } = useBookEditorContext();
  const { currentSpread, goToNextSpread, goToPrevSpread } = useCurrentSpreadControls(service);
  const isModePreviewIdle = useSelector(service, (s) => s.matches({ [BookEditorMode.PREVIEW]: "idle" }));
  const slides = useSlides();
  const totalSlides = slides.length;

  const [flip, setFlip] = useState<{ dir: FlipDir } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const handleNext = useCallback(() => {
    if (flip || currentSpread === null || currentSpread >= totalSlides - 1) return;
    setFlip({ dir: "next" });
  }, [flip, currentSpread, totalSlides]);

  const handlePrev = useCallback(() => {
    if (flip || currentSpread === null || currentSpread <= 0) return;
    setFlip({ dir: "prev" });
  }, [flip, currentSpread]);

  const handleFlipComplete = useCallback(() => {
    if (!flip) return;
    if (flip.dir === "next") goToNextSpread(totalSlides);
    else goToPrevSpread();
    setFlip(null);
  }, [flip, goToNextSpread, goToPrevSpread, totalSlides]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") handleNext();
      if (e.key === "ArrowLeft") handlePrev();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleNext, handlePrev]);

  if (currentSpread === null || !slides[currentSpread]) return null;

  const current = slides[currentSpread];
  const target = flip ? slides[currentSpread + (flip.dir === "next" ? 1 : -1)] : undefined;

  const leftSlot = !flip || flip.dir === "next" ? current.left : target!.left;
  const rightSlot = !flip || flip.dir === "prev" ? current.right : target!.right;

  const flapFront = flip ? (flip.dir === "next" ? current.right : current.left) : null;
  const flapBack = flip ? (flip.dir === "next" ? target!.left : target!.right) : null;

  // Single-page centering is for static cover/back views only — during a flip
  // the book must stay two columns wide or the flap animation misaligns.
  const isSinglePage =
    !flip && Boolean((leftSlot && !rightSlot) || (!leftSlot && rightSlot));

  return (
    // gb-force-light (see its own comment in global.css) — same treatment
    // as Spreads.tsx's own spreadsViewport: this "book" preview view mode
    // renders the same printed-page content, so it needs the same pin back
    // to light-mode colours regardless of the app's own theme.
    <div className={classNames(styles.stage)}>
      <div
        className={classNames(
          styles.book,
          isSinglePage && styles.book_singlePage,
        )}
      >
        <div
          className={classNames(
            styles.slot,
            !flip && !leftSlot && styles.slot_hidden,
          )}
        >
          {flip ? (
            <RenderFlipSlot slot={leftSlot} className={layoutStyles.page_left} />
          ) : (
            <ScrubTransition spreadKey={currentSpread} fade={isScrubbing}>
              <RenderFlipSlot slot={leftSlot} className={layoutStyles.page_left} />
            </ScrubTransition>
          )}
        </div>
        <div
          className={classNames(
            styles.slot,
            !flip && !rightSlot && styles.slot_hidden,
          )}
        >
          {flip ? (
            <RenderFlipSlot slot={rightSlot} className={layoutStyles.page_right} />
          ) : (
            <ScrubTransition spreadKey={currentSpread} fade={isScrubbing}>
              <RenderFlipSlot slot={rightSlot} className={layoutStyles.page_right} />
            </ScrubTransition>
          )}
        </div>
        {flip && <FlapPage dir={flip.dir} front={flapFront} back={flapBack} onComplete={handleFlipComplete} />}
      </div>
      {/* Grouped into one shared card on desktop (see .previewBottomBar's
          own doc in BookLayout.module.css) instead of floating as two
          independent pieces — Spreads.tsx's own scroll-mode render uses
          the exact same recipe, so both preview modes' bottom cluster look
          identical. PreviewModeToggle self-gates on isModePreviewIdle, so
          it's safe to always include here regardless of `flip`. Kept
          mounted through `flip` too (still showing the pre-flip spread,
          since currentSpread only advances once handleFlipComplete fires)
          — unmounting it here used to also take its divider with it
          (.viewModeToggle:not(:only-child)), so the whole track+separator
          would flash away and back on every single flip. */}
      <div className="previewBottomBar">
        {isModePreviewIdle && (
          <PageScrubber
            slides={slides}
            currentSpread={currentSpread}
            isDragging={isScrubbing}
            onDraggingChange={setIsScrubbing}
          />
        )}
        <PreviewModeToggle />
      </div>
      {isModePreviewIdle && (
        <motion.div
          className={layoutStyles.previewControls}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          <button
            className={layoutStyles.previewBtn}
            onClick={handlePrev}
            disabled={!!flip || currentSpread === 0}
          >
            <ChevronLeft size={24} />
          </button>
          <button
            className={layoutStyles.previewBtn}
            onClick={handleNext}
            disabled={!!flip || currentSpread === totalSlides - 1}
          >
            <ChevronRight size={24} />
          </button>
        </motion.div>
      )}
    </div>
  );
};
