import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion } from "framer-motion";
import { Sparkles, X } from "lucide-react";

import styles from "./FillModeModal.module.css";

type Props = {
  /** Number of photos about to be placed — shown in the copy so the choice
   * feels concrete ("12 photos") rather than abstract. */
  photoCount: number;
  onSmartFill: () => void;
  onManualFill: () => void;
  onClose: () => void;
};

/** Shown right after "Choose your photos" is confirmed for a brand-new
 * (empty) book — lets the user pick between letting Magic Fill lay every
 * photo out automatically (planMagicFill, see BookManagerContext's
 * fillBook) or placing them by hand from the sidebar pool. Previously
 * fillBook ran unconditionally whenever the book was empty, silently
 * committing every photo to a layout the user never asked for. */
export const FillModeModal = ({ photoCount, onSmartFill, onManualFill, onClose }: Props) => {
  const { t } = useTranslation("print");
  const isMobile = useMedia("(max-width: 1023px)");
  const [isClosing, setIsClosing] = useState(false);

  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(onClose, 240);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) handleClose();
  };

  const body = (
    <>
      <p className={styles.modalSub}>
        {t(
          "book_editor.fill_mode.modal_sub",
          "We can lay out your {{count}} photos across the book instantly, or you can place them yourself.",
          { count: photoCount },
        )}
      </p>

      <button type="button" className={styles.smartFillBtn} onClick={onSmartFill}>
        <Sparkles size={18} strokeWidth={2.5} />
        {t("book_editor.fill_mode.smart_fill", "Smart fill")}
      </button>

      <button type="button" className={styles.manualFillBtn} onClick={onManualFill}>
        {t("book_editor.fill_mode.manual_fill", "Fill manually")}
      </button>
    </>
  );

  if (isMobile) {
    return createPortal(
      <>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: isClosing ? 0 : 1 }}
          transition={{ duration: 0.24, ease: "easeInOut" }}
          className={styles.mobileSheetOverlay}
          onClick={handleClose}
          aria-hidden
        />
        <motion.div
          initial={{ y: "100%", opacity: 0.95 }}
          animate={isClosing ? { y: "100%", opacity: 0.95 } : { y: 0, opacity: 1 }}
          transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
          drag="y"
          dragConstraints={{ top: 0 }}
          dragElastic={{ top: 0, bottom: 0.5 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 60 || info.velocity.y > 200) handleClose();
          }}
          className={styles.mobileSheet}
          role="dialog"
          aria-modal="true"
        >
          <div className={styles.mobileSheetHandle} />
          <div className={styles.mobileSheetHeader}>
            <span className={styles.mobileSheetTitle}>
              {t("book_editor.fill_mode.modal_title", "Fill your book")}
            </span>
            <button
              className={styles.closeBtn}
              onClick={handleClose}
              aria-label={t("book_editor.fill_mode.close_aria", "Close")}
            >
              <X size={18} />
            </button>
          </div>
          <div className={styles.mobileSheetDivider} />
          {body}
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: isClosing ? 0 : 1 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className={styles.backdrop}
      onClick={handleBackdropClick}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={isClosing ? { scale: 0.95, opacity: 0 } : { scale: 1, opacity: 1 }}
        transition={{ duration: 0.2, ease: "easeInOut" }}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
      >
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderLeft}>
            <div className={styles.sparkleIcon}>
              <Sparkles size={18} strokeWidth={2.5} />
            </div>
            <h2 className={styles.modalTitle}>
              {t("book_editor.fill_mode.modal_title", "Fill your book")}
            </h2>
          </div>
          <button
            className={styles.closeBtn}
            onClick={handleClose}
            aria-label={t("book_editor.fill_mode.close_aria", "Close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.body}>
          {body}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
};
