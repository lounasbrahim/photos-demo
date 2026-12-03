import { useState } from "react";
import { useTranslation } from "react-i18next";
import { classNames } from "@hubside/ui";
import { AnimatePresence, motion } from "framer-motion";
import { Layers, Trash2, BookOpen, X } from "lucide-react";
import { useBookActions } from "../Context";
import { useBookEditorUI } from "../BookEditorUIContext";
import type { PageIndex } from "../types";
import styles from "./MorePageOptions.module.css";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  pageIndex: PageIndex;
  /** Leaves the full-screen page/cover editor (CoverEditorScreen/
   * PageEditorScreen's own handleBack/onClosing) — called before Delete/
   * Move so the user lands on that screen instead of it fighting for
   * z-index space over the still-open editor. Clear doesn't need this: it
   * stays right where it is, nothing to navigate to. */
  onExitScreen: () => void;
};

/**
 * Mobile per-page editor's "More options" (•••, see EditSidebar's own
 * onOpenMoreOptions) — Clear / Delete / Move for whichever page is
 * currently open. Delete and Move are content-page-only (a cover can't be
 * deleted or reordered — see BookManagerContext's removePages/DeletePagesOverlay,
 * both content-index-based), so this renders just Clear for
 * "frontCover"/"backCover".
 */
export const MorePageOptions = ({ isOpen, onClose, pageIndex, onExitScreen }: Props) => {
  const { t } = useTranslation("print");
  const { clearPage } = useBookActions();
  const { openDelete, openMove } = useBookEditorUI();
  const [confirmClear, setConfirmClear] = useState(false);
  const isContentPage = typeof pageIndex === "number";

  const handleDelete = () => {
    onClose();
    onExitScreen();
    openDelete(pageIndex as number);
  };

  const handleMove = () => {
    onClose();
    onExitScreen();
    openMove(pageIndex as number);
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              key="more-options-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className={styles.sheetOverlay}
              onClick={onClose}
              aria-hidden
            />
            <motion.div
              key="more-options-sheet"
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.95 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 60 || info.velocity.y > 200) onClose();
              }}
              className={styles.sheet}
              role="dialog"
              aria-modal="true"
            >
              <div className={styles.sheetHandle} />
              <div className={styles.sheetHeader}>
                <span className={styles.sheetTitle}>
                  {t("book_sidebar.page_editor.more_options_title", "Page options")}
                </span>
                <button
                  type="button"
                  className={styles.sheetClose}
                  onClick={onClose}
                  aria-label={t("common:close", "Close")}
                >
                  <X size={18} />
                </button>
              </div>
              <div className={styles.sheetDivider} />
              <button
                type="button"
                className={styles.sheetItem}
                onClick={() => {
                  onClose();
                  setConfirmClear(true);
                }}
              >
                <Layers size={19} strokeWidth={2} />
                {t("book_sidebar.page_editor.more_options_clear", "Clear this page")}
              </button>
              {isContentPage && (
                <>
                  <button
                    type="button"
                    className={styles.sheetItem}
                    onClick={handleMove}
                  >
                    <BookOpen size={19} strokeWidth={2} />
                    {t("book_sidebar.page_editor.more_options_move", "Move this page")}
                  </button>
                  <button
                    type="button"
                    className={classNames(styles.sheetItem, styles.sheetItem_danger)}
                    onClick={handleDelete}
                  >
                    <Trash2 size={19} strokeWidth={2} />
                    {t("book_sidebar.page_editor.more_options_delete", "Delete this page")}
                  </button>
                </>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmClear && (
          <>
            <motion.div
              key="clear-confirm-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className={styles.sheetOverlay}
              onClick={() => setConfirmClear(false)}
              aria-hidden
            />
            <motion.div
              key="clear-confirm-sheet"
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.95 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 60 || info.velocity.y > 200) setConfirmClear(false);
              }}
              className={styles.sheet}
              role="dialog"
              aria-modal="true"
            >
              <div className={styles.sheetHandle} />
              <div className={styles.warningModalHeader}>
                <h2 className={styles.warningModalTitle}>
                  {t("book_sidebar.page_editor.clear_confirm_title", "Clear this page?")}
                </h2>
                <button
                  className={styles.warningModalClose}
                  onClick={() => setConfirmClear(false)}
                  aria-label={t("common:close", "Close")}
                >
                  <X size={18} />
                </button>
              </div>
              <div className={styles.sheetDivider} />
              <div className={styles.warningModalBody}>
                <p className={styles.warningModalSub}>
                  {t(
                    "book_sidebar.page_editor.clear_confirm_body",
                    "This removes every photo and text from this page. This can't be undone.",
                  )}
                </p>
                <div className={styles.warningModalActions}>
                  <button
                    className={styles.warningModalOk}
                    onClick={() => {
                      clearPage(pageIndex);
                      setConfirmClear(false);
                    }}
                  >
                    {t("book_step_selection.toolbar.empty_short", "Clear")}
                  </button>
                  <button
                    className={styles.warningModalCancel}
                    onClick={() => setConfirmClear(false)}
                  >
                    {t("common:cancel", "Cancel")}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
