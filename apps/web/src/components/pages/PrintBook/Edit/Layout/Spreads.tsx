import { Fragment, memo, useRef, useEffect, useCallback, useMemo, useState } from "react";
import { useSelector } from "@xstate/react";
import { useTranslation } from "react-i18next";
import { classNames } from "@hubside/ui";
import { motion } from "framer-motion";
import type { Book } from "@/locales/lib/bookCommons";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { DoublePageSpread, SinglePageSpread } from "../PageSpread/PageSpread";
import { BookPage, BookPageContextProvider } from "../Page/BookPage";
import { PageLabel } from "../PageLabel/PageLabel";
import { PrintBookText } from "../Text/PrintBookText";
import { useBookContext, useBookEditorContext, useBookData } from "../Context";
import styles from "./BookLayout.module.css";
import {
  useIsLayoutMode,
  useCurrentSpreadControls,
  usePreviewViewMode,
} from "../Context/bookEditorMachine.hooks";
import { BookEditorMode } from "../types";
import type { PageLocation } from "../types";
import { useBookLayoutContext } from "./BookLayout.context";
import { usePreviewPage, bookPageDomId, deletePageLayoutId } from "./Spreads.hooks";
import { useBookOrderStatus } from "../../hooks/useBookEditorApi";
import { useBookEditorUI } from "../BookEditorUIContext";
import { ChevronLeft, ChevronRight, GalleryHorizontal, BookOpen, Pointer, MessageCircle } from "lucide-react";
import { BookFlipView, PageScrubber, type Slide } from "./BookFlip/BookFlipView";
import { AddPagesButton } from "./AddPagesButton";
import { CoverPolaroid4FrontBand, CoverPolaroid4BackBand } from "./CoverPolaroid4CreamBand";
import { CoverSpreadCanvas } from "./CoverSpreadCanvas";

const FrontCover = ({ page }: { page: Book["frontCoverPage"] }) => {
  const { t } = useTranslation("print");
  const { product } = useBookContext();
  const previewPage = usePreviewPage(page, "frontCover");
  const { service } = useBookEditorContext();
  const isSort = useIsLayoutMode(service, BookEditorMode.SORT);
  const frontCoverSize = (product as any).front?.size;
  const frontCoverAspectRatio = frontCoverSize ? `${frontCoverSize.width} / ${frontCoverSize.height}` : "1";

  return (
    <motion.div
      layout
      transition={{ duration: 0.4 }}
      className={classNames(styles.layoutSpread, styles.layoutSpread_frontCover, styles.layoutSpread_nonSortable)}
      aria-hidden={isSort}
    >
      <SinglePageSpread>
        <PageLabel
          id={bookPageDomId("frontCover")}
          label={t("book_step_selection.cover_page", "Front Cover")}
          labelShort={t("book_step_selection.cover_page_short", "Cover")}
        >
          <div className={styles.coverCanvas} style={{ aspectRatio: frontCoverAspectRatio }}>
            <BookPageContextProvider page={previewPage} pageIndex="frontCover" location="front">
              <BookPage />
            </BookPageContextProvider>
            <CoverPolaroid4FrontBand frontCoverPage={page} productId={(product as any).id} />
          </div>
        </PageLabel>
      </SinglePageSpread>
    </motion.div>
  );
};

type BookPageProps = {
  page: Book["pages"][number];
  pageIndex: number;
  location: PageLocation;
  className?: string;
  /** Forwarded to BookPage — false for a passive preview/ghost copy (see
   * SpreadPage's own doc on disableSharedLayout, which is what actually
   * sets this), so it doesn't pick up the corner-bracket "selected"
   * affordance meant for the real, live page. */
  isActive?: boolean;
};

// Plain (default shallow-prop) memo — by the time this renders, `page` is
// already narrowed to a single page's own object (via SpreadPage's own
// comparator below), which immer's structural sharing keeps reference-equal
// across an edit to a *different* page, so this correctly skips re-rendering
// pages that didn't change.
export const BookPageWithContext = memo(({ page, pageIndex, className, location, isActive }: BookPageProps) => {
  const previewPage = usePreviewPage(page, pageIndex);
  return (
    <BookPageContextProvider page={previewPage} pageIndex={pageIndex} location={location}>
      <BookPage className={className} isActive={isActive} />
    </BookPageContextProvider>
  );
});
BookPageWithContext.displayName = "BookPageWithContext";

/** A single page slot within a spread: either a real page or an empty placeholder. */
export type SpreadPageRef =
  | { kind: "empty"; index: number; pageIndex: number; location: PageLocation }
  | { kind: "page"; index: number; page: Book["pages"][number]; pageIndex: number; location: PageLocation };

/** Resolves the left/right page refs for a given spread, accounting for offset placeholders. */
export const getSpreadPageRefs = (
  spreadIndex: number,
  offsetBefore: number,
  offsetAfter: number,
  totalPages: number,
  pages: Book["pages"],
): { left: SpreadPageRef; right: SpreadPageRef } => {
  const refs = [0, 1].map((i): SpreadPageRef => {
    const index = spreadIndex * 2 + i;
    const location: PageLocation = i === 0 ? "left" : "right";
    const pageIndex = index - offsetBefore;

    if (index < offsetBefore || index >= totalPages - offsetAfter) {
      return { kind: "empty", index, pageIndex, location };
    }

    return { kind: "page", index, page: pages[pageIndex], pageIndex, location };
  });

  return { left: refs[0], right: refs[1] };
};

type SpreadPageProps = {
  pageRef: SpreadPageRef;
  className?: string;
  /** Set by the Sort mode drag-ghost (BookLayout.tsx's DragOverlay), which
   * renders a second, transient copy of this same page while it's being
   * dragged — without this, that ghost would share the real page's
   * deletePageLayoutId while both are mounted at once, confusing
   * framer-motion's projection for the Delete fly-in/out transition. */
  disableSharedLayout?: boolean;
};

// getSpreadPageRefs (called by Spread below) builds a brand-new SpreadPageRef
// object every render even when the page it wraps hasn't changed — a plain
// memo() would see a new `pageRef` object identity every time and never
// bail out. This comparator looks past that wrapper at the fields that
// actually matter, so a spread whose OTHER page changed doesn't also
// re-render this one.
const spreadPagePropsAreEqual = (prev: SpreadPageProps, next: SpreadPageProps) => {
  if (prev.className !== next.className || prev.disableSharedLayout !== next.disableSharedLayout) return false;
  const a = prev.pageRef;
  const b = next.pageRef;
  if (a.kind !== b.kind || a.index !== b.index || a.pageIndex !== b.pageIndex || a.location !== b.location) {
    return false;
  }
  return a.kind === "page" && b.kind === "page" ? a.page === b.page : true;
};

/** Renders a single page slot (empty placeholder or real page), with its label. */
export const SpreadPage = memo(({
  pageRef,
  className,
  disableSharedLayout = false,
}: SpreadPageProps) => {
  const { t } = useTranslation("print");
  const { isDeleteOpen, highlightedPageIndex } = useBookEditorUI();
  // SpreadPage renders every page in both the normal editor (EDIT_LAYOUT
  // etc.) and Sort/Move mode alike — highlightedPageIndex itself only ever
  // gets cleared on *leaving* Sort mode (see PrintBookView's
  // handleCancelSort/handleConfirmSort), not on entering it, so without this
  // gate the highlight could flash on the page's normal-editor rendering too
  // for the moment between openMove(pageIndex) setting it and Sort mode's
  // own transition actually finishing. Only ever meant for the Move overlay.
  const { service } = useBookEditorContext();
  const isSort = useIsLayoutMode(service, BookEditorMode.SORT);

  if (pageRef.kind === "empty") {
    return (
      <BookPageContextProvider
        page={{ layout: { id: "empty" }, photos: [], texts: null, colors: null, backgrounds: null, coverTemplateId: null, backgroundTexture: null, fontFamily: null, fontSize: null, textColor: null, fontWeight: null, fontStyle: null, textShadow: null, textOverlayColor: null, textOverlayPadding: null, textOverlayOpacity: null, textOverlayWidth: null }}
        pageIndex={pageRef.pageIndex}
        location={pageRef.location}
      >
        <BookPage className={className} isActive={false} />
      </BookPageContextProvider>
    );
  }

  return (
    <PageLabel
      id={bookPageDomId(pageRef.pageIndex + 1)}
      label={t("book_editor.delete_pages.page_label", "Page {{number}}", { number: pageRef.index })}
      labelShort={`${pageRef.index}`}
    >
      {/* Shares a layoutId with this page's DeletePagesOverlay grid cell
          (see Spreads.hooks.ts's deletePageLayoutId) so opening/closing
          Delete FLIPs the page between its live position here and the
          packed grid, instead of popping. Sits outside BookPage's own
          internal LayoutGroup so the shared id isn't scoped away from the
          overlay's cell. framer-motion only FLIPs a layoutId between a node
          that unmounts and one that mounts in its place — merely hiding
          this one via CSS while both stay mounted does NOT trigger it (two
          simultaneous nodes sharing an id don't hand off) — so this
          actually unmounts (not just visually hides) while Delete is open;
          the overlay's grid cell is the only live node for that id then. */}
      {!isDeleteOpen && (
        <motion.div
          layoutId={disableSharedLayout ? undefined : deletePageLayoutId(pageRef.page)}
          transition={{ duration: 0.4 }}
          // Marks the one page "More options → Move" (the mobile per-page
          // editor's own menu, see BookEditorUIContext's highlightedPageIndex)
          // was invoked from, so it's easy to spot while scrolling through
          // Sort mode to its new position — cleared on leaving Sort mode.
          // isSort-gated: this same component also renders the normal
          // (non-Sort) editor, which should never show the highlight.
          className={isSort && pageRef.pageIndex === highlightedPageIndex ? styles.page_moveHighlighted : undefined}
        >
          <BookPageWithContext
            page={pageRef.page}
            pageIndex={pageRef.pageIndex}
            className={className}
            location={pageRef.location}
            isActive={!disableSharedLayout}
          />
        </motion.div>
      )}
    </PageLabel>
  );
}, spreadPagePropsAreEqual);
SpreadPage.displayName = "SpreadPage";

type SpreadProps = {
  spreadIndex: number;
  offsetBefore: number;
  offsetAfter: number;
  totalPages: number;
  pages: Book["pages"];
  "aria-hidden"?: boolean;
  disableSharedLayout?: boolean;
  /** False during BookLayout's isResetting window (see its own doc) — a
   * structural page-count change (Add/Delete pages) can shift dozens of
   * spreads down/up at once, and letting every single page's own shared
   * layoutId (below) independently FLIP-animate that many times
   * simultaneously is more than framer-motion's projection tree reliably
   * finishes: some pages get abandoned mid-transition, permanently stuck
   * at opacity 0 / pointer-events none instead of settling to their new
   * position. AnimatedSpread's own `layout` prop already skips its outer
   * FLIP during this window; this does the same for SpreadPage's inner
   * one. Defaults to true (animate) so BookLayout.tsx's DragOverlay ghost
   * copy — which already forces disableSharedLayout — doesn't need to
   * pass this too. */
  isLayoutAnimationEnabled?: boolean;
};

// `pages` is the whole book's page array — a fresh top-level reference on
// every single edit anywhere in the book (immer's produce() always rebuilds
// it), so comparing it directly would make every Spread re-render on every
// edit regardless of which page changed. Immer's structural sharing DOES
// keep any individual untouched page's own object reference stable across
// that rebuild though, so narrowing the comparison to just the two page
// objects this particular spread actually renders (recomputed the same way
// Spread itself does, from spreadIndex/offsetBefore) gives real "only the
// edited page's spread re-renders" scoping without changing Spread's props.
const spreadPropsAreEqual = (prev: SpreadProps, next: SpreadProps) => {
  if (
    prev.spreadIndex !== next.spreadIndex ||
    prev.offsetBefore !== next.offsetBefore ||
    prev.offsetAfter !== next.offsetAfter ||
    prev.totalPages !== next.totalPages ||
    prev["aria-hidden"] !== next["aria-hidden"] ||
    prev.disableSharedLayout !== next.disableSharedLayout ||
    prev.isLayoutAnimationEnabled !== next.isLayoutAnimationEnabled
  ) {
    return false;
  }
  const leftIndex = prev.spreadIndex * 2 - prev.offsetBefore;
  const rightIndex = leftIndex + 1;
  return prev.pages[leftIndex] === next.pages[leftIndex] && prev.pages[rightIndex] === next.pages[rightIndex];
};

export const Spread = memo(({
  spreadIndex,
  offsetBefore,
  offsetAfter,
  totalPages,
  pages,
  "aria-hidden": ariaHidden = false,
  disableSharedLayout = false,
  isLayoutAnimationEnabled = true,
}: SpreadProps) => {
  const { left, right } = getSpreadPageRefs(spreadIndex, offsetBefore, offsetAfter, totalPages, pages);
  // See isLayoutAnimationEnabled's own doc on SpreadProps: suppress each
  // page's shared layoutId FLIP the same way the outer spread's own
  // `layout` prop already gets suppressed, so a bulk structural change
  // doesn't kick off dozens of uncoordinated per-page FLIPs at once.
  const pageDisableSharedLayout = disableSharedLayout || !isLayoutAnimationEnabled;
  return (
    <DoublePageSpread aria-hidden={ariaHidden}>
      <SpreadPage pageRef={left} className={styles.page_left} disableSharedLayout={pageDisableSharedLayout} />
      <SpreadPage pageRef={right} className={styles.page_right} disableSharedLayout={pageDisableSharedLayout} />
    </DoublePageSpread>
  );
}, spreadPropsAreEqual);
Spread.displayName = "Spread";

const AnimatedSpread = (props: SpreadProps) => (
  <motion.div
    layout={props.isLayoutAnimationEnabled}
    transition={{ duration: 0.4 }}
    className={classNames(styles.layoutSpread, styles.layoutSpread_nonSortable)}
  >
    <Spread {...props} />
  </motion.div>
);

const SortableSpread = (props: SpreadProps) => {
  const { t } = useTranslation(["common", "print"]);
  const { service } = useBookEditorContext();
  const isModeSortIdle = useSelector(service, (s) => s.matches({ sort: "idle" }));
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isSorting } =
    useSortable({
      id: `${props.spreadIndex}`,
      disabled: !isModeSortIdle,
      data: { type: "spread", accepts: "spread" },
    });

  return (
    <div
      className={classNames(
        styles.layoutSpread,
        isDragging && styles.layoutSpread_dragging,
        isSorting && styles.layoutSpread_sorting,
      )}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      ref={setNodeRef}
      {...(isModeSortIdle ? attributes : {})}
      {...(isModeSortIdle ? listeners : {})}
    >
      <Spread {...props} aria-hidden />
    </div>
  );
};

const BackCover = ({ page, frontCoverPage }: { page: Book["backCoverPage"]; frontCoverPage: Book["frontCoverPage"] }) => {
  const { t } = useTranslation("print");
  const { product } = useBookContext();
  const previewPage = usePreviewPage(page, "backCover");
  const { service } = useBookEditorContext();
  const isSort = useIsLayoutMode(service, BookEditorMode.SORT);
  const backCoverSize = (product as any).back?.size;
  const backCoverAspectRatio = backCoverSize ? `${backCoverSize.width} / ${backCoverSize.height}` : "1";

  return (
    <motion.div
      layout
      transition={{ duration: 0.4 }}
      className={classNames(styles.layoutSpread, styles.layoutSpread_backCover, styles.layoutSpread_nonSortable)}
      aria-hidden={isSort}
    >
      <SinglePageSpread>
        <PageLabel
          id={bookPageDomId("backCover")}
          label={t("book_step_selection.back_page", "Back Cover")}
          labelShort={t("book_step_selection.back_page_short", "Back")}
        >
          <div className={styles.coverCanvas} style={{ aspectRatio: backCoverAspectRatio }}>
            <BookPageContextProvider page={previewPage} pageIndex="backCover" location="back">
              <BookPage />
            </BookPageContextProvider>
            <CoverPolaroid4BackBand frontCoverPage={frontCoverPage} />
          </div>
        </PageLabel>
      </SinglePageSpread>
    </motion.div>
  );
};

/** Front + spine + back rendered together as one wide, editable spread —
 * matches how the printed cover is actually laid out (one continuous sheet
 * wrapping the book) instead of the front cover sitting alone at the top of
 * the canvas with the back cover appearing on its own, far below, after
 * every interior page. The actual canvas is CoverSpreadCanvas — desktop-only
 * here; mobile's CoverEditorScreen shows one side at a time instead (its own
 * scroll-snapped slides), reusing CoverPolaroid4FrontBand/BackBand for the
 * cream-band overlay rather than this whole combined canvas. Used instead of
 * separate <FrontCover>/<BackCover> whenever the product prints both. */
const CoverSpread = () => {
  const { service } = useBookEditorContext();
  const isSort = useIsLayoutMode(service, BookEditorMode.SORT);

  return (
    <motion.div
      layout
      transition={{ duration: 0.4 }}
      className={classNames(styles.layoutSpread, styles.layoutSpread_cover, styles.layoutSpread_nonSortable)}
      aria-hidden={isSort}
    >
      <CoverSpreadCanvas />
    </motion.div>
  );
};

const PageSpreads = () => {
  const { product } = useBookContext();
  const { book } = useBookData();
  const { service } = useBookEditorContext();
  const isModeSortIdle = useSelector(service, (s) => s.matches({ sort: "idle" }));
  const { spreads, isResetting, isInternal } = useBookLayoutContext();
  const offsetBefore = product.offsets?.before ?? 0;
  const offsetAfter = product.offsets?.after ?? 0;
  const totalPages = book.pages.length + offsetBefore + offsetAfter;

  return (
    <>
      {spreads.map((originalIndex) => {
        const spreadIndex = Number(originalIndex);
        const leftPageIndex = spreadIndex * 2;
        const rightPageIndex = leftPageIndex + 1;
        const isSortingAllowed =
          isModeSortIdle &&
          isInternal &&
          leftPageIndex >= offsetBefore &&
          rightPageIndex < totalPages - offsetAfter;

        const Comp = isSortingAllowed ? SortableSpread : AnimatedSpread;

        return (
          <Comp
            key={originalIndex}
            spreadIndex={spreadIndex}
            offsetBefore={offsetBefore}
            offsetAfter={offsetAfter}
            totalPages={totalPages}
            pages={book.pages}
            isLayoutAnimationEnabled={!isResetting}
            aria-hidden={isModeSortIdle && !isSortingAllowed}
          />
        );
      })}
    </>
  );
};

const PreviewControls = ({ totalSpreads }: { totalSpreads: number }) => {
  const { service } = useBookEditorContext();
  const { currentSpread, goToNextSpread, goToPrevSpread } = useCurrentSpreadControls(service);
  const isModePreviewIdle = useSelector(service, (s) => s.matches({ [BookEditorMode.PREVIEW]: "idle" }));

  if (!isModePreviewIdle) return null;

  return (
    <motion.div
      className={styles.previewControls}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <button
        className={styles.previewBtn}
        onClick={goToPrevSpread}
        disabled={currentSpread === 0}
      >
        <ChevronLeft size={24} />
      </button>
      <button
        className={styles.previewBtn}
        onClick={() => goToNextSpread(totalSpreads)}
        disabled={currentSpread === totalSpreads - 1}
      >
        <ChevronRight size={24} />
      </button>
    </motion.div>
  );
};

/** Floating counterpart to PrintBookView's own header, which already shows
 * a Close button in preview mode (owner or non-readOnly shareToken guest
 * alike — see its own `isPreview && !isReadOnly` branch) — for a
 * *permanently* read-only book (submitted order, or a "view only" share
 * permission — see isReadOnly's own doc comment below), that Close button
 * never renders at all (nothing to "close" back into), which otherwise
 * leaves NO way to reach Comments on mobile: BookEditorToolbar.tsx's whole
 * bottom bar (including its Options-sheet Comments entry) hides itself
 * during preview mode, and preview mode is forced permanently open in both
 * of those cases. Desktop doesn't need this — PrintBookView's own header
 * keeps its Comments button visible whenever `!isPreview || isReadOnly`,
 * regardless of shareToken. */
const PreviewCommentsButton = () => {
  const { t } = useTranslation(["common", "print"]);
  const { service } = useBookEditorContext();
  const { openComments, commentCount } = useBookEditorUI();
  const { shareToken, sharePermission, shareCanComment } = useBookContext();
  const isModePreviewIdle = useSelector(service, (s) => s.matches({ [BookEditorMode.PREVIEW]: "idle" }));
  const { status: orderStatus } = useBookOrderStatus();
  // Matches PrintBookView's own isReadOnly exactly, not just the
  // order-submitted half of it — a "view only" share permission forces
  // preview mode open just as permanently as a submitted order does
  // (SharedBookPage's own initialBookMode), so this needs both checks too.
  // Using only the order-status half here left a still-draft book shared
  // as preview-only with literally no way to reach Comments on mobile:
  // isModePreviewIdle true, this false ⇒ the button never rendered.
  const isReadOnly = (!!orderStatus && orderStatus !== "CREATING") || sharePermission === "preview";

  if (!isModePreviewIdle || !isReadOnly) return null;
  // Same gate as BookEditorToolbar.tsx's own Options entry — a guest whose
  // share has comments turned off has nothing to open here.
  if (shareToken && shareCanComment === false) return null;

  return (
    <motion.button
      type="button"
      className={classNames(styles.previewCloseBtn, styles.previewCommentsBtn)}
      onClick={openComments}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      aria-label={t("print:book_editor.open_comments", "Comments")}
    >
      <MessageCircle size={20} />
      {!!commentCount && <span className={styles.previewCommentsBadge}>{commentCount > 99 ? "99+" : commentCount}</span>}
    </motion.button>
  );
};

export const PreviewModeToggle = () => {
  const { t } = useTranslation(["common", "print"]);
  const { service } = useBookEditorContext();
  const { previewViewMode, setPreviewViewMode } = usePreviewViewMode(service);
  const isModePreviewIdle = useSelector(service, (s) => s.matches({ [BookEditorMode.PREVIEW]: "idle" }));

  if (!isModePreviewIdle) return null;

  return (
    <motion.div
      className={styles.viewModeToggle}
      role="group"
      aria-label={t("print:book_step_selection.modes.preview.view_mode", "Mode d'affichage")}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <button
        type="button"
        className={classNames(styles.viewModeBtn, previewViewMode === "scroll" && styles.viewModeBtn_active)}
        onClick={() => setPreviewViewMode("scroll")}
        aria-pressed={previewViewMode === "scroll"}
      >
        <GalleryHorizontal size={16} />
        <span>{t("print:book_step_selection.modes.preview.view_scroll", "Défilement")}</span>
      </button>
      <button
        type="button"
        className={classNames(styles.viewModeBtn, previewViewMode === "book" && styles.viewModeBtn_active)}
        onClick={() => setPreviewViewMode("book")}
        aria-pressed={previewViewMode === "book"}
      >
        <BookOpen size={16} />
        <span>{t("print:book_step_selection.modes.preview.view_book", "Livre")}</span>
      </button>
    </motion.div>
  );
};

// Own slide list for PageScrubber (imported from BookFlipView.tsx, see its
// own comment on why it can't just reuse that view's useSlides) — this one
// mirrors the scroll viewport's actual [data-spread] DOM structure exactly,
// including collapsing front+back into a single slide whenever
// hasCombinedCover merges them into one rendered CoverSpread (the flip
// view's own slides never do — a flip book always needs both covers as
// separate turnable pages).
const useScrollSlides = (): Slide[] => {
  const { product } = useBookContext();
  const { book } = useBookData();
  const { spreads } = useBookLayoutContext();
  const hasCombinedCover = !!product.front?.printable && !!product.back?.printable;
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

    spreads.forEach((originalIndex) => {
      const spreadIndex = Number(originalIndex);
      const { left, right } = getSpreadPageRefs(spreadIndex, offsetBefore, offsetAfter, totalPages, book.pages);
      slides.push({ left, right });
    });

    if (!hasCombinedCover && product.back?.printable) {
      slides.push({
        left: { kind: "cover", page: book.backCoverPage, pageIndex: "backCover", location: "back" },
        right: null,
      });
    }

    return slides;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, book, spreads, hasCombinedCover, offsetBefore, offsetAfter, totalPages]);
};

export const SpreadsList = memo(() => {
  const { product } = useBookContext();
  const { book } = useBookData();
  const { service } = useBookEditorContext();
  const { spreads } = useBookLayoutContext();
  const isLayoutModeSort = useIsLayoutMode(service, BookEditorMode.SORT);
  const isLayoutModePreview = useIsLayoutMode(service, BookEditorMode.PREVIEW);
  const isModePreviewIdle = useSelector(service, (s) =>
    s.matches({ [BookEditorMode.PREVIEW]: "idle" }),
  );
  const currentSpread = useSelector(service, (s) => s.context.currentSpread);
  const totalSpreads = spreads.length + 2;
  const { goToNextSpread, goToPrevSpread } = useCurrentSpreadControls(service);
  const { previewViewMode } = usePreviewViewMode(service);
  const isScrollPreview = isLayoutModePreview && previewViewMode === "scroll";
  // Front+back rendered as one combined, wraparound spread (CoverSpread) —
  // only when the product actually prints both; otherwise fall back to
  // each cover as its own separate spread in its old position.
  const hasCombinedCover = !!product.front?.printable && !!product.back?.printable;
  const scrollSlides = useScrollSlides();
  // Drives PageScrubber's own fed-back drag state — also flips the
  // scrollIntoView below to an instant jump instead of an animated one while
  // scrubbing (each pointer-move tick would otherwise queue its own
  // multi-hundred-ms smooth scroll behind the last one, lagging noticeably
  // behind a fast drag).
  const [isScrubbing, setIsScrubbing] = useState(false);

  // The viewport element — a scrollable container that hides its scrollbar.
  // In preview mode we scroll it programmatically to the current spread.
  const viewportRef = useRef<HTMLDivElement>(null);

  // When currentSpread changes (arrow clicked, or PageScrubber dragged),
  // scroll the viewport so the target spread is centred.
  useEffect(() => {
    if (!isScrollPreview || !isModePreviewIdle) return;
    if (typeof currentSpread !== "number") return;

    const viewport = viewportRef.current;
    if (!viewport) return;

    // Find all spread elements inside the viewport
    const spreadsEls = Array.from(
      viewport.querySelectorAll<HTMLElement>("[data-spread]"),
    );
    const target = spreadsEls[currentSpread];
    if (!target) return;

    // Centre the spread in the viewport — scrollIntoView computes the right
    // delta from the element's actual bounding box, so it stays correct
    // regardless of viewport width, padding, or device. Instant (not
    // "smooth") while actively scrubbing — see isScrubbing's own comment.
    target.scrollIntoView({ behavior: isScrubbing ? "auto" : "smooth", inline: "center", block: "nearest" });
  }, [currentSpread, isScrollPreview, isModePreviewIdle, isScrubbing]);

  // Keyboard navigation (mirrors v1's useKeyPressEvent)
  useEffect(() => {
    if (!isScrollPreview) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goToNextSpread(totalSpreads);
      if (e.key === "ArrowLeft") goToPrevSpread();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isScrollPreview, goToNextSpread, goToPrevSpread, totalSpreads]);

  if (isLayoutModePreview && previewViewMode === "book") {
    return (
      <>
        {/* Renders its own scrubber + PreviewModeToggle together, grouped
            into the same .previewBottomBar card as scroll mode's own pair
            just below — see BookFlipView.tsx's own render for why it
            can't just be lifted up alongside them here (its scrubber is
            tied to internal flip-transition state). */}
        <BookFlipView />
        <PreviewCommentsButton />
      </>
    );
  }

  return (
    <>
      {/* In preview mode the div becomes the scroll viewport. gb-force-light
          (see its own comment in global.css) pins every page inside — the
          actual printed-page canvas, edit mode and scroll-preview alike —
          back to its light-mode colours regardless of the app's own theme,
          same as a physical sheet of paper doesn't turn white-on-black
          just because the room lights dimmed. PreviewControls/
          PreviewModeToggle/PageScrubber below are siblings, outside this
          div, so they stay theme-aware. */}
      <div
        ref={viewportRef}
        className={classNames(
          styles.spreadsViewport,
          isLayoutModePreview && styles.spreadsViewport_preview,
          "gb-force-light",
        )}
      >
        {isLayoutModeSort && (
          <div className={styles.sortMobileMessage}>
            <Pointer size={18} />
            <span>Hold and drag a page to sort it</span>
          </div>
        )}
        <motion.div
          className={classNames(styles.spreads, isLayoutModeSort && styles.spreads_sort)}
          layout={isLayoutModePreview}
          transition={{ duration: 0.4 }}
        >
          {/* Neither cover can actually be reordered (see their own
              .layoutSpread_nonSortable) — Move only ever touches content
              pages, so both are left out of the list entirely here rather
              than shown but undraggable. */}
          {!isLayoutModeSort &&
            (hasCombinedCover ? (
              <div data-spread className={styles.spreadWrapper}>
                <CoverSpread />
              </div>
            ) : (
              product.front?.printable && (
                <div data-spread className={styles.spreadWrapper}>
                  <FrontCover page={book.frontCoverPage} />
                </div>
              )
            ))}
          <PageSpreadsWithAttrs />
          {!isLayoutModeSort && !hasCombinedCover && product.back?.printable && (
            <div data-spread className={styles.spreadWrapper}>
              <BackCover page={book.backCoverPage} frontCoverPage={book.frontCoverPage} />
            </div>
          )}
        </motion.div>
      </div>
      <PreviewControls totalSpreads={totalSpreads} />
      {/* Grouped into one shared card on desktop (see .previewBottomBar's
          own doc in BookLayout.module.css) instead of floating as two
          independent pieces — BookFlipView's own "book" mode render below
          uses the exact same recipe, so both preview modes' bottom cluster
          look identical. */}
      {isLayoutModePreview && (
        <div className="previewBottomBar">
          {isScrollPreview && isModePreviewIdle && typeof currentSpread === "number" && (
            <PageScrubber
              slides={scrollSlides}
              currentSpread={currentSpread}
              isDragging={isScrubbing}
              onDraggingChange={setIsScrubbing}
            />
          )}
          <PreviewModeToggle />
        </div>
      )}
      {isLayoutModePreview && <PreviewCommentsButton />}
    </>
  );
});
SpreadsList.displayName = "SpreadsList";

/** Same as PageSpreads but adds data-spread on each wrapper for the scroll target */
const PageSpreadsWithAttrs = () => {
  const { product, shareToken, sharePermission } = useBookContext();
  const { book } = useBookData();
  const { service } = useBookEditorContext();
  const isModeSortIdle = useSelector(service, (s) => s.matches({ sort: "idle" }));
  const isLayoutModeSort = useIsLayoutMode(service, BookEditorMode.SORT);
  const isLayoutModePreview = useIsLayoutMode(service, BookEditorMode.PREVIEW);
  const { spreads, isResetting, isInternal } = useBookLayoutContext();
  const offsetBefore = product.offsets?.before ?? 0;
  const offsetAfter = product.offsets?.after ?? 0;
  const totalPages = book.pages.length + offsetBefore + offsetAfter;
  // "add_photos" guests may not add pages (server rejects it — addPagesByShare
  // requires "edit"); hide the trigger to match.
  const canEditStructure = !shareToken || sharePermission === "edit";
  const showAddPagesButtons = !isLayoutModeSort && !isLayoutModePreview && canEditStructure;
  // Shared across every spread's own AddPagesButton so at most one of their
  // modals can ever be mounted at once — each is its own document.body
  // portal with a full-viewport backdrop (AddPagesModal.tsx), and two
  // mounted together used to stack two backdrops over the whole editor,
  // which read as the entire canvas going washed-out/blank until both
  // finished closing.
  const [openInsertIndex, setOpenInsertIndex] = useState<number | null>(null);

  return (
    <>
      {spreads.map((originalIndex) => {
        const spreadIndex = Number(originalIndex);
        const leftPageIndex = spreadIndex * 2;
        const rightPageIndex = leftPageIndex + 1;
        const isSortingAllowed =
          isModeSortIdle &&
          isInternal &&
          leftPageIndex >= offsetBefore &&
          rightPageIndex < totalPages - offsetAfter;

        const Comp = isSortingAllowed ? SortableSpread : AnimatedSpread;

        // Content-array index (0-based) to insert new pages after, once this
        // spread's real pages end — clamped so trailing offset padding
        // (empty slots) doesn't push it past the actual page count.
        const insertAfterIndex = Math.min(
          Math.max(0, (spreadIndex + 1) * 2 - offsetBefore),
          book.pages.length,
        );

        return (
          <Fragment key={originalIndex}>
            <div data-spread className={styles.spreadWrapper}>
              <Comp
                spreadIndex={spreadIndex}
                offsetBefore={offsetBefore}
                offsetAfter={offsetAfter}
                totalPages={totalPages}
                pages={book.pages}
                isLayoutAnimationEnabled={!isResetting}
                aria-hidden={isModeSortIdle && !isSortingAllowed}
              />
            </div>
            {showAddPagesButtons && (
              <AddPagesButton
                insertAfterIndex={insertAfterIndex}
                isModalOpen={openInsertIndex === insertAfterIndex}
                canOpen={openInsertIndex === null || openInsertIndex === insertAfterIndex}
                onOpenChange={setOpenInsertIndex}
              />
            )}
          </Fragment>
        );
      })}
    </>
  );
};
