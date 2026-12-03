import { useRef, useState, lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { classNames } from "@hubside/ui";
import { Toast } from "@/components/atoms";
import { useBookContext, useBookData, useBookActions } from "../Context";
import {
  useBookRecordQuery,
  useBookPageMutations,
} from "../../hooks/useBookEditorApi";
import styles from "./AddPagesButton.module.css";

// Lazy — already only mounted while `isModalOpen` (see the call site
// below), so this was already effectively "open on demand"; making the
// import itself lazy too means the modal's own code doesn't have to be
// part of the eager editor bundle just because the button is always on
// screen.
const AddPagesModal = lazy(() =>
  import("./AddPagesModal").then((m) => ({ default: m.AddPagesModal })),
);

const PAGES_STEP = 2;

type Props = {
  /** 0-based content-page index to insert after (0 = right after the first content page). */
  insertAfterIndex: number;
  /** True while THIS button's own modal is the one currently open — lifted
   * up to PageSpreadsWithAttrs (one shared slot for every spread's button)
   * instead of local state, so at most one AddPagesModal can ever be
   * mounted at a time. Each modal is its own document.body portal with a
   * full-viewport backdrop (AddPagesModal.tsx); two mounted together used
   * to stack two backdrops on top of the whole editor, which read as the
   * entire canvas going washed-out/blank until both finished closing. */
  isModalOpen: boolean;
  /** True when no OTHER button currently owns the shared open slot — gates
   * whether clicking this button is allowed to claim it. */
  canOpen: boolean;
  /** Claims (insertAfterIndex) or releases (null) the shared open slot. */
  onOpenChange: (insertAfterIndex: number | null) => void;
};

export const AddPagesButton = ({ insertAfterIndex, isModalOpen, canOpen, onOpenChange }: Props) => {
  const { t } = useTranslation("print");
  const { orderId, bookModel } = useBookContext();
  const { book } = useBookData();
  const { insertPages } = useBookActions();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  const { data: bookData } = useBookRecordQuery();
  const { addPages, invalidate } = useBookPageMutations();

  const maxPages = bookModel.product.maxPages ?? 128;
  const currentCount = book.pages.length;
  const atLimit = currentCount >= maxPages;
  // Remaining room, clamped down to a whole number of steps — e.g. 3 pages
  // left with a step of 2 only ever offers "add 2", never a half-step.
  const maxAddable = Math.floor((maxPages - currentCount) / PAGES_STEP) * PAGES_STEP;

  const handleOpenModal = () => {
    if (!canOpen) return;
    if (atLimit || maxAddable <= 0) {
      setToastMessage(
        t("book_editor.add_pages.limit_reached", "You've reached the {{max}} page limit for this book.", { max: maxPages }),
      );
      return;
    }
    onOpenChange(insertAfterIndex);
  };

  const handleConfirm = async (count: number) => {
    if (!bookData?.id || addPages.isPending) return;

    const clampedInsertAfter = Math.min(insertAfterIndex, currentCount);
    try {
      await addPages.mutateAsync({
        bookId: bookData.id,
        count,
        insertAfterIndex: clampedInsertAfter,
      });
      insertPages(clampedInsertAfter, count);
      await invalidate();
      onOpenChange(null);

      // The new spread wrapper renders right after this button in the DOM,
      // but the wrapper itself is `display: contents` (no paintable box) —
      // target its actual rendered child for the scroll + flash to show up.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const newSpreadWrapper = btnRef.current?.nextElementSibling as HTMLElement | null;
          const newSpread = newSpreadWrapper?.firstElementChild as HTMLElement | null;
          if (!newSpread) return;
          newSpread.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
          newSpread.classList.add(styles.pageAddedFlash);
          setTimeout(() => newSpread.classList.remove(styles.pageAddedFlash), 1700);
        });
      });
    } catch {
      onOpenChange(null);
      setToastMessage(t("book_editor.add_pages.error", "Couldn't add pages. Please try again."));
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={classNames(styles.addPagesBtn, atLimit && styles.addPagesBtn_disabled)}
        onClick={handleOpenModal}
        aria-disabled={atLimit}
        disabled={addPages.isPending || (!canOpen && !isModalOpen)}
      >
        <Plus size={13} strokeWidth={2.5} />
        {t("book_editor.add_pages.button", "Add pages")}
      </button>
      {isModalOpen && (
        <Suspense fallback={null}>
          <AddPagesModal
            min={PAGES_STEP}
            max={maxAddable}
            step={PAGES_STEP}
            isSubmitting={addPages.isPending}
            onConfirm={handleConfirm}
            onClose={() => onOpenChange(null)}
          />
        </Suspense>
      )}
      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </>
  );
};
