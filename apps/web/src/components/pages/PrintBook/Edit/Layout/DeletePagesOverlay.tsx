import { useEffect, useState, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Trash2, Check, AlertTriangle, X } from "lucide-react";
import { classNames } from "@hubside/ui";
import { Toast } from "@/components/atoms";
import { useBookContext, useBookData, useBookActions } from "../Context";
import {
  useBookRecordQuery,
  useBookPageMutations,
} from "../../hooks/useBookEditorApi";
import { BookPageContextProvider } from "./PageContext";
import { ThumbnailPageLayout } from "../PageLayout/ThumbnailPageLayout";
import { getSpreadPageRefs } from "./Spreads";
import { getPageKey, deletePageLayoutId } from "./Spreads.hooks";
import styles from "./DeletePagesOverlay.module.css";

const DELETE_MULTIPLE = 2;
// Matches the `transition: { duration: 0.4 }` convention used everywhere
// else this app FLIPs pages (Sort mode, the per-page layout picker, and this
// grid's own `layout` reflow).
const OVERLAY_FADE_MS = 400;

type Props = {
  isOpen: boolean;
  onClose: () => void;
  /** Mobile's Move/Delete tab-bar header lives in PrintBookView now (see
   * its own doc), shared across both tabs instead of duplicated here;
   * desktop keeps the original standalone header (Cancel/count/Delete)
   * and closes on a successful delete instead of staying open — see
   * BookEditorToolbar's separate desktop Delete button, which pre-blocks
   * opening this at all once at the page minimum. */
  isMobile: boolean;
  /** Pre-checks these page indices the moment the overlay opens — the
   * mobile per-page editor's "More options" → Delete arrives here with its
   * own page already picked, so the user only has to choose one more
   * (pages delete in pairs, see DELETE_MULTIPLE below). Ignored once
   * already open (only applied on the isOpen false→true edge) so it
   * doesn't fight the user's own later toggles. */
  initialSelected?: number[];
};

export const DeletePagesOverlay = ({ isOpen, onClose, isMobile, initialSelected }: Props) => {
  const { t } = useTranslation(["common", "print"]);
  const { orderId, bookModel, product } = useBookContext() as any;
  const { book } = useBookData();
  const { removePages } = useBookActions();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // Once the "multiples of N" toast has fired for this session, further
  // toggles stay silent — only an explicit Delete click re-shows it.
  const [hasWarnedMultiple, setHasWarnedMultiple] = useState(false);
  // Seeds `selected` on the false→true edge only (a ref, not a dep-tracked
  // effect condition) — isOpen flipping back to true for a second,
  // unrelated open (e.g. the toolbar's own Delete button, initialSelected
  // undefined) must NOT resurrect a stale seed from an earlier open.
  const wasOpenRef = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !wasOpenRef.current && initialSelected?.length) {
      setSelected(new Set(initialSelected));
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialSelected]);
  const { data: bookData } = useBookRecordQuery();
  const { deletePages, invalidate } = useBookPageMutations();

  // Keeps the overlay mounted for OVERLAY_FADE_MS after isOpen flips false,
  // so its own fade-out (and each page's fly-back to its live editor
  // position, via the shared layoutId on the grid cells below) actually gets
  // to play instead of vanishing instantly. Deliberately NOT AnimatePresence:
  // its onExitComplete was unreliable here (the grid's layout-animated
  // motion elements kept it from ever firing, leaving the app stuck in
  // delete mode) — a plain timer sidesteps that failure mode entirely, same
  // pattern as BookLayout.tsx's isResetting.
  //
  // The mount-in direction is a *synchronous* render-phase update (not a
  // useEffect) — Spreads.tsx's SpreadPage unmounts its shared-layoutId
  // wrapper the instant isOpen flips true, and this grid's matching cells
  // need to mount in that SAME commit/paint for framer-motion to hand off
  // the FLIP between them. A useEffect fires after paint, one frame too
  // late — the source's rect is already gone by the time the destination
  // shows up, so it was silently falling back to a plain popped-in state
  // (only this component's own opacity fade was visible, no page motion).
  const [isRendered, setIsRendered] = useState(isOpen);
  if (isOpen && !isRendered) {
    setIsRendered(true);
  }
  useEffect(() => {
    if (isOpen) return;
    const timer = setTimeout(() => setIsRendered(false), OVERLAY_FADE_MS);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const minPages = bookModel.product.minPages ?? 24;
  const maxDeletable = Math.max(0, book.pages.length - minPages);
  const exceedsMax = selected.size > maxDeletable;
  const isMultipleOfFour = selected.size % DELETE_MULTIPLE === 0;
  const selectionInvalid = selected.size > 0 && (exceedsMax || !isMultipleOfFour);

  const toggle = (index: number) => {
    const isCurrentlySelected = selected.has(index);
    // Once the max deletable count is reached, block picking *new* pages —
    // deselecting an already-picked one to free up room is still allowed.
    if (!isCurrentlySelected && selected.size >= maxDeletable) {
      setToastMessage(
        t("print:book_editor.delete_pages.max_reached", "Maximum number of pages to delete reached for this product"),
      );
      return;
    }
    const next = new Set(selected);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelected(next);

    // Hot toast the first time the selection lands on an invalid count —
    // after that, stay quiet on toggles; only an explicit Delete click
    // (see handleDelete) re-shows the warning.
    if (next.size > 0 && next.size % DELETE_MULTIPLE !== 0 && !hasWarnedMultiple) {
      setToastMessage(
        t("print:book_editor.delete_pages.multiple_of_four", "Pages can only be deleted in multiples of {{n}}.", { n: DELETE_MULTIPLE }),
      );
      setHasWarnedMultiple(true);
    }
  };

  // Resets the selection whenever this closes, regardless of how — mobile's
  // own close now lives in PrintBookView's shared Move/Delete header (see
  // its own doc) rather than a button inside this component, so it just
  // flips `isOpen` false directly instead of going through a handler here.
  useEffect(() => {
    if (!isOpen) {
      setSelected(new Set());
      setHasWarnedMultiple(false);
    }
  }, [isOpen]);

  const handleDelete = async () => {
    if (selected.size === 0 || deletePages.isPending) return;
    if (exceedsMax) {
      setToastMessage(
        t("print:book_editor.delete_pages.max_reached", "Maximum number of pages to delete reached for this product"),
      );
      return;
    }
    if (!isMultipleOfFour) {
      setToastMessage(
        t("print:book_editor.delete_pages.multiple_of_four", "Pages can only be deleted in multiples of {{n}}.", { n: DELETE_MULTIPLE }),
      );
      return;
    }
    if (!bookData?.id) return;
    try {
      const indices = Array.from(selected);
      await deletePages.mutateAsync({
        bookId: bookData.id,
        contentIndices: indices,
      });
      removePages(indices);
      await invalidate();
      setSelected(new Set());
      setHasWarnedMultiple(false);
      // Stays open on this same screen after deleting — the pro may
      // want to delete another batch right away; they leave explicitly via
      // the Cancel/Back button or the Move tab instead.
    } catch (err: any) {
      setToastMessage(
        err?.message || t("print:book_editor.delete_pages.error", "Couldn't delete pages. Please try again.")
      );
    }
  };

  const aspectRatio = product.pages
    ? `${product.pages.size.width} / ${product.pages.size.height}`
    : "1";

  const countRow = (
    <div className={styles.header}>
      {!isMobile && (
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label={t("common:close", "Close")}
        >
          <X size={18} />
        </button>
      )}
      <div className={styles.title}>
        {t("print:book_editor.delete_pages.selected_count", "{{count}} Selected Pages", { count: selected.size })}
      </div>
      <button
        type="button"
        className={classNames(styles.deleteBtn, selectionInvalid && styles.deleteBtn_warning)}
        disabled={selected.size === 0 || deletePages.isPending}
        onClick={handleDelete}
      >
        <Trash2 size={15} />
        {t("print:book_editor.delete_pages.delete", "Delete")}
      </button>
    </div>
  );

  // Desktop pre-blocks opening this at all once at the page minimum (see
  // BookEditorToolbar's own min-pages modal) — this banner is the mobile
  // Delete tab's equivalent, shown inline instead of blocking entry.
  const minPagesBanner = isMobile && maxDeletable === 0 && (
    <div className={styles.minPagesBanner} role="status">
      <AlertTriangle size={18} strokeWidth={2.5} />
      <p>
        {t(
          "print:book_editor.delete_pages.blocked_body",
          "Cet album compte {{min}} pages, soit le minimum requis. Aucune page ne peut être supprimée.",
          { min: minPages },
        )}
      </p>
    </div>
  );

  // Group pages into spreads (pairs of 2), taking into account the product offsets
  const spreads = useMemo(() => {
    const arr = [];
    const offsetBefore = product.offsets?.before ?? 0;
    const offsetAfter = product.offsets?.after ?? 0;
    const totalPages = book.pages.length + offsetBefore + offsetAfter;
    const numSpreads = Math.ceil(totalPages / 2);
    for (let i = 0; i < numSpreads; i++) {
      arr.push(getSpreadPageRefs(i, offsetBefore, offsetAfter, totalPages, book.pages));
    }
    return arr;
  }, [book.pages, product.offsets]);

  const grid = (
    <div className={styles.grid}>
      {spreads.map((spread, spreadIndex) => (
        <motion.div
          key={spreadIndex}
          layout
          transition={{ duration: 0.4 }}
          className={styles.spreadWrapper}
        >
          {/* Left Page */}
          {spread.left.kind === "empty" ? (
            <motion.div
              key={`empty-left-${spreadIndex}`}
              layout
              transition={{ duration: 0.4 }}
              className={classNames(styles.cell, styles.cell_left, styles.cell_empty)}
            >
              <span className={styles.pageLabel}>&nbsp;</span>
              <div className={styles.thumbFrame} style={{ aspectRatio }} />
            </motion.div>
          ) : (
            <motion.button
              key={getPageKey(spread.left.page)}
              layout
              layoutId={deletePageLayoutId(spread.left.page)}
              transition={{ duration: 0.4 }}
              type="button"
              className={classNames(
                styles.cell,
                styles.cell_left,
                !(selected.has(spread.left.pageIndex) || selected.size < maxDeletable) && styles.cell_unpickable
              )}
              onClick={() => toggle(spread.left.pageIndex)}
              aria-pressed={selected.has(spread.left.pageIndex)}
            >
              <span className={styles.pageLabel}>
                {t("print:book_editor.delete_pages.page_label", "Page {{number}}", { number: spread.left.pageIndex + 1 })}
              </span>
              <div
                className={classNames(styles.thumbFrame, selected.has(spread.left.pageIndex) && styles.thumbFrame_selected)}
                style={{ aspectRatio }}
              >
                <BookPageContextProvider page={spread.left.page} pageIndex={spread.left.pageIndex}>
                  <ThumbnailPageLayout />
                </BookPageContextProvider>
                {selected.has(spread.left.pageIndex) && <span className={styles.redLayer} aria-hidden />}
                {selected.has(spread.left.pageIndex) && (
                  <span className={styles.checkBadge}>
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </div>
            </motion.button>
          )}

          {/* Right Page */}
          {spread.right.kind === "empty" ? (
            <motion.div
              key={`empty-right-${spreadIndex}`}
              layout
              transition={{ duration: 0.4 }}
              className={classNames(styles.cell, styles.cell_right, styles.cell_empty)}
            >
              <span className={styles.pageLabel}>&nbsp;</span>
              <div className={styles.thumbFrame} style={{ aspectRatio }} />
            </motion.div>
          ) : (
            <motion.button
              key={getPageKey(spread.right.page)}
              layout
              layoutId={deletePageLayoutId(spread.right.page)}
              transition={{ duration: 0.4 }}
              type="button"
              className={classNames(
                styles.cell,
                styles.cell_right,
                !(selected.has(spread.right.pageIndex) || selected.size < maxDeletable) && styles.cell_unpickable
              )}
              onClick={() => toggle(spread.right.pageIndex)}
              aria-pressed={selected.has(spread.right.pageIndex)}
            >
              <span className={styles.pageLabel}>
                {t("print:book_editor.delete_pages.page_label", "Page {{number}}", { number: spread.right.pageIndex + 1 })}
              </span>
              <div
                className={classNames(styles.thumbFrame, selected.has(spread.right.pageIndex) && styles.thumbFrame_selected)}
                style={{ aspectRatio }}
              >
                <BookPageContextProvider page={spread.right.page} pageIndex={spread.right.pageIndex}>
                  <ThumbnailPageLayout />
                </BookPageContextProvider>
                {selected.has(spread.right.pageIndex) && <span className={styles.redLayer} aria-hidden />}
                {selected.has(spread.right.pageIndex) && (
                  <span className={styles.checkBadge}>
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </div>
            </motion.button>
          )}
        </motion.div>
      ))}
    </div>
  );

  // Fades the overlay chrome itself in/out over OVERLAY_FADE_MS, in sync
  // with each page's shared-layoutId fly in/out (see the grid cells above
  // and Spreads.tsx's SpreadPage). Kept mounted via isRendered (not
  // AnimatePresence — see its declaration above) so the exit actually gets
  // to play instead of vanishing instantly, on both mobile and desktop.
  const overlayMotionProps = {
    initial: { opacity: 0 },
    animate: { opacity: isOpen ? 1 : 0 },
    transition: { duration: OVERLAY_FADE_MS / 1000 },
  };

  return createPortal(
    <>
      {/* Solid (never fading) cream layer directly behind the overlay above
          — while the overlay's own opacity is animating in/out, this is
          what actually shows through it, instead of whatever the live book
          editor happens to be mid-transition (e.g. still normal-edit-styled
          for a beat before Sort mode's own styling catches up, right as
          Delete is fading out into Move). Same lifetime as the overlay
          itself (isRendered), just not part of its fade. */}
      {isRendered && (
        <div
          className={classNames(styles.solidBackdrop, isMobile && styles.solidBackdrop_mobile)}
          aria-hidden
        />
      )}

      {/* ── Mobile ── no header of its own any more: PrintBookView's own
          Move/Delete tab-bar header now stays mounted for both tabs (see
          its own doc), so this used to be a second copy of the exact same
          markup, fading in/out in lockstep with it — meant to look like
          one seamless dialog but reading as two on any dropped frame, and
          extra layout/paint work for no visual gain once the real header
          never moves. Just the content fades now. */}
      {isRendered && isMobile && (
        <motion.div className={classNames(styles.overlay, styles.overlay_mobile)} {...overlayMotionProps}>
          <div className={styles.content}>
            {countRow}
            {minPagesBanner}
            {grid}
          </div>
        </motion.div>
      )}

      {/* ── Desktop ── standalone header (Cancel/count/Delete), see
          BookEditorToolbar's separate desktop Delete button. */}
      {isRendered && !isMobile && (
        <motion.div className={styles.overlay} {...overlayMotionProps}>
          {countRow}
          {minPagesBanner}
          {grid}
        </motion.div>
      )}
      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </>,
    document.body,
  );
};
