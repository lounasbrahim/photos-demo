import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil } from "lucide-react";
import {
  useBookRecordQuery,
  useBookPageMutations,
} from "../../hooks/useBookEditorApi";
import {
  getBookCatalogEntry,
  getPaperFinishEntry,
  DEFAULT_PAPER_FINISH,
  EXTRA_PAGE_PRICE_DA,
  type PaperFinish,
} from "@/locales/lib/bookCommons";
import { useBookContext } from "../Context";
import { ProductEditDialog } from "./ProductEditDialog";
import styles from "./ProductSummaryBar.module.css";

export const ProductSummaryBar = () => {
  const { t } = useTranslation("print");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const { shareToken, sharePermission } = useBookContext();
  // "add_photos" guests may not change the paper finish — the server
  // rejects sharedSetPaperFinish for anything below "edit" tier.
  const canEditStructure = !shareToken || sharePermission === "edit";

  const { data: bookData } = useBookRecordQuery();
  const { setPaperFinish, setProduct } = useBookPageMutations();

  // bookData.product.id is the catalog key (e.g. "hardcover-21x21") — not
  // bookModel.product.id, which is the internal render-model id ("2", "4", …)
  // used for layout/PDF purposes and shared across catalog entries.
  const productId = bookData?.product?.id ?? "hardcover-21x21";
  const catalogEntry = getBookCatalogEntry(productId);
  const paperFinish: PaperFinish = (bookData?.paperFinish as PaperFinish) ?? DEFAULT_PAPER_FINISH;
  const finishEntry = getPaperFinishEntry(paperFinish);
  const productName = bookData?.product?.name ?? catalogEntry?.shortName ?? "";

  if (!catalogEntry) return null;

  // The book's actual page count (and price) can differ from the catalog's
  // base numbers — pages get added either up front (shop page-count
  // stepper) or later in the editor ("+2 pages"). Reflect the live count
  // instead of always showing the product's base 24 pages/price.
  const currentPageCount = bookData?.pages.filter((p) => p.pageType === "CONTENT").length ?? catalogEntry.pages;
  const extraPages = Math.max(0, currentPageCount - catalogEntry.pages);
  const currentPriceDA = catalogEntry.priceDA + extraPages * EXTRA_PAGE_PRICE_DA;

  return (
    <div className={styles.bar}>
      <div className={styles.line1}>
        {productName} · {currentPageCount}{" "}
        {t("book_product_picker.pages", "pages")} ·{" "}
        {currentPriceDA.toLocaleString("fr-DZ")} DA
      </div>
      <div className={styles.line2}>
        <span>{catalogEntry.sizeLabel}</span>
        <span className={styles.sep}>|</span>
        <span>{catalogEntry.binding}</span>
        <span className={styles.sep}>|</span>
        <span>{t(finishEntry.nameTKey, finishEntry.nameFallback)}</span>
        {canEditStructure && (
          <button
            type="button"
            className={styles.editBtn}
            onClick={() => setIsDialogOpen(true)}
          >
            <Pencil size={13} strokeWidth={2.5} />
            {t("book_paper_finish.edit", "Edit")}
          </button>
        )}
      </div>

      <ProductEditDialog
        isOpen={canEditStructure && isDialogOpen}
        currentFinish={paperFinish}
        currentProductId={productId}
        isSaving={setPaperFinish.isPending || setProduct.isPending}
        onClose={() => setIsDialogOpen(false)}
        onValidate={({ paperFinish: finish, productId: nextProductId }) => {
          const bookId = bookData?.id;
          if (!bookId) return;

          // Only the fields actually changed get mutated — each is its own
          // request, so wait for all of them before closing the dialog.
          const tasks: Array<(onDone: () => void) => void> = [];
          if (finish !== paperFinish) {
            tasks.push((onDone) =>
              setPaperFinish.mutate({ bookId, paperFinish: finish }, { onSuccess: onDone }),
            );
          }
          if (nextProductId !== productId) {
            tasks.push((onDone) =>
              setProduct.mutate({ bookId, productId: nextProductId }, { onSuccess: onDone }),
            );
          }
          if (tasks.length === 0) {
            setIsDialogOpen(false);
            return;
          }
          let remaining = tasks.length;
          const onTaskDone = () => {
            remaining -= 1;
            if (remaining === 0) setIsDialogOpen(false);
          };
          tasks.forEach((run) => run(onTaskDone));
        }}
      />
    </div>
  );
};
