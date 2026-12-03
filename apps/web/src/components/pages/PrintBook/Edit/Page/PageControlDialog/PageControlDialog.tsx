import { memo } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Layers } from "lucide-react";

import { useBookEditorContext, useBookContext, useBookData } from "../../Context";
import { useBookPageContext } from "../../Layout/PageContext";
import { EditorPageLayout } from "../../PageLayout/EditorPageLayout";
import { pageIndexToPageType } from "../../PageLayout/pageIndexToPageType";
import styles from "./PageControlDialog.module.css";

const SHEET = { duration: 0.25 };

type Props = { isOpen: boolean; cancel: () => void };

export const PageControlDialog = memo(({ isOpen, cancel }: Props) => {
  const { t } = useTranslation("print");
  const { service } = useBookEditorContext();
  const { product, shareToken, sharePermission } = useBookContext() as any;
  const { book } = useBookData();
  const { page, pageIndex } = useBookPageContext();
  // "add_photos" guests may place/remove photos but not swap a page's
  // layout — the server rejects a layoutId change for that tier
  // (assertPhotosOnlyDiff in BooksService), so this keeps the button hidden.
  const canEditStructure = !shareToken || sharePermission === "edit";

  // Offset placeholder slots: pageIndex falls outside the valid book.pages range
  const isOffsetPage =
    typeof pageIndex === "number" &&
    (pageIndex < 0 || pageIndex >= book.pages.length);

  const pageType = pageIndexToPageType(pageIndex);
  const productPage = product?.[pageType];
  const aspectRatio = productPage
    ? `${productPage.size.width} / ${productPage.size.height}`
    : "1";

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            className={styles.backdrop}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SHEET}
            onClick={cancel}
          />

          {/* Bottom sheet */}
          <motion.div
            className={styles.sheet}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ ...SHEET, ease: "easeOut" }}
          >
            <div className={styles.handle} />

            {/* Page preview */}
            <div className={styles.pagePreview}>
              <div
                className={styles.pageContainer}
                style={{ aspectRatio }}
              >
                <EditorPageLayout />
              </div>
            </div>

            {/* Edit layout button — hidden for offset pages (no page number, fixed layout) */}
            {!isOffsetPage && canEditStructure && (
              <div className={styles.actions}>
                <button
                  className={styles.editLayoutBtn}
                  onClick={() =>
                    service.send("EDIT_LAYOUT", {
                      pageIndex,
                      layoutId: page.layout.id,
                    })
                  }
                >
                  <Layers size={18} />
                  {t("book_editor.page_controls.edit_layout_short", "Edit layout")}
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
});
PageControlDialog.displayName = "PageControlDialog";
