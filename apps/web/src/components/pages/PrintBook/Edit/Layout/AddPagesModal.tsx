import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion } from "framer-motion";
import { X, Plus, Minus, FilePlus2 } from "lucide-react";
import { EXTRA_PAGE_PRICE_DA } from "@/locales/lib/bookCommons";

import styles from "./AddPagesModal.module.css";

type Props = {
  /** Smallest choosable count — already a multiple of `step`. */
  min: number;
  /** Largest choosable count — the book's remaining capacity, clamped down
   * to a multiple of `step`. */
  max: number;
  /** Pages are only ever added `step` at a time (spreads come in pairs). */
  step: number;
  isSubmitting: boolean;
  onConfirm: (count: number) => void;
  onClose: () => void;
};

export const AddPagesModal = ({ min, max, step, isSubmitting, onConfirm, onClose }: Props) => {
  const { t } = useTranslation("print");
  const isMobile = useMedia("(max-width: 1023px)");
  const [count, setCount] = useState(min);
  const [isClosing, setIsClosing] = useState(false);

  const handleClose = () => {
    if (isClosing || isSubmitting) return;
    setIsClosing(true);
    setTimeout(onClose, 240);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) handleClose();
  };

  const decrement = () => setCount((c) => Math.max(min, c - step));
  const increment = () => setCount((c) => Math.min(max, c + step));

  // Snaps a typed value onto the nearest valid min + k*step count, clamped
  // to [min, max] — pages only ever get added in `step`-sized spreads, a
  // typed 43 (step 2) has to land on 42 or 44, not sit at an odd count the
  // rest of this modal (and confirm's own onConfirm(count)) never expects.
  const snapCount = (value: number) => {
    const clamped = Math.min(max, Math.max(min, value));
    const snapped = min + Math.round((clamped - min) / step) * step;
    return Math.min(max, Math.max(min, snapped));
  };

  const body = (
    <>
      <p className={styles.modalSub}>
        {t(
          "book_editor.add_pages.modal_sub",
          "Choose how many pages to add, right after this spread.",
        )}
      </p>

      <div className={styles.stepper}>
        <button
          type="button"
          className={styles.stepBtn}
          onClick={decrement}
          disabled={count <= min || isSubmitting}
          aria-label={t("book_editor.add_pages.decrease_aria", "Fewer pages")}
        >
          <Minus size={15} />
        </button>
        {/* Borderless input (not a plain span) — lets a large page count be
            typed directly instead of only reachable one `step` (2) at a
            time. Digits only while typing (momentarily 0/blank mid-edit,
            same as PrintUnitEditorPage's own bulkQtyValue); snapped onto
            the nearest valid min+k*step count and clamped on blur. */}
        <span className={styles.stepValueRow}>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            className={styles.stepValue}
            value={count === 0 ? "" : count}
            disabled={isSubmitting}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "");
              setCount(digits === "" ? 0 : Math.min(max, parseInt(digits, 10)));
            }}
            onBlur={() => setCount((c) => snapCount(c))}
            aria-label={t("book_editor.add_pages.page_count_aria", "Number of pages")}
          />
          {t("book_editor.add_pages.pages_label", "pages")}
        </span>
        <button
          type="button"
          className={styles.stepBtn}
          onClick={increment}
          disabled={count >= max || isSubmitting}
          aria-label={t("book_editor.add_pages.increase_aria", "More pages")}
        >
          <Plus size={15} />
        </button>
      </div>

      <button
        type="button"
        className={styles.primaryBtn}
        onClick={() => onConfirm(snapCount(count))}
        disabled={isSubmitting}
      >
        <Plus size={18} strokeWidth={2.5} />
        {isSubmitting ? (
          t("book_editor.add_pages.adding", "Adding...")
        ) : (
          <>
            {t("book_editor.add_pages.confirm", "Add {{count}} pages", { count })}
            <span className={styles.primaryBtnPrice}>
              +{(count * EXTRA_PAGE_PRICE_DA).toLocaleString("fr-DZ")} DA
            </span>
          </>
        )}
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
            if ((info.offset.y > 60 || info.velocity.y > 200) && !isSubmitting) {
              handleClose();
            }
          }}
          className={styles.mobileSheet}
          role="dialog"
          aria-modal="true"
        >
          <div className={styles.mobileSheetHandle} />
          <div className={styles.mobileSheetHeader}>
            <span className={styles.mobileSheetTitle}>
              {t("book_editor.add_pages.modal_title", "Add pages")}
            </span>
            <button
              className={styles.closeBtn}
              onClick={handleClose}
              disabled={isSubmitting}
              aria-label={t("book_editor.add_pages.close_aria", "Close")}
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
            <div className={styles.addIcon}>
              <FilePlus2 size={18} strokeWidth={2.5} />
            </div>
            <h2 className={styles.modalTitle}>
              {t("book_editor.add_pages.modal_title", "Add pages")}
            </h2>
          </div>
          <button
            className={styles.closeBtn}
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label={t("book_editor.add_pages.close_aria", "Close")}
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
