import { createPortal } from "react-dom";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { AlertTriangle, Crop, X } from "lucide-react";
import styles from "./PrintUnitFormatChangeConfirmDialog.module.css";

const FADE = { duration: 0.2 };
const SHEET_SPRING = { type: "spring", damping: 32, stiffness: 340, mass: 0.85 } as const;

type Props = {
  isOpen: boolean;
  isPending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

/** Confirms losing every photo's own crop before a format change actually
 * applies (see PrintUnitEditorPage's own applyFormatChange) — a mobile
 * bottom sheet here, same as every other panel in this editor, rather than
 * the desktop-style centered card the app's generic ConfirmDeleteModal
 * always renders regardless of viewport. */
export const PrintUnitFormatChangeConfirmDialog = ({ isOpen, isPending = false, onConfirm, onClose }: Props) => {
  const { t } = useTranslation(["print", "common"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const dragControls = useDragControls();

  const title = t("print:editor.format_change_title", "Changer le format ?");
  const description = t(
    "print:editor.format_change_desc",
    "Vos photos et modifications resteront, mais le cadrage de chaque photo sera réinitialisé pour s'adapter à la nouvelle taille.",
  );
  const cancelLabel = t("common:cancel", "Annuler");
  const confirmLabel = isPending
    ? t("print:editor.format_change_pending", "Application...")
    : t("print:editor.format_change_confirm", "Changer le format");

  const header = (
    <div className={styles.header}>
      <div className={styles.headerLeft}>
        <div className={styles.warningIcon}>
          <AlertTriangle size={18} strokeWidth={2.5} />
        </div>
        <h2 id="format-change-confirm-title" className={styles.title}>{title}</h2>
      </div>
      {!isMobile && (
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          disabled={isPending}
          aria-label={t("common:close", "Close")}
        >
          <X size={18} />
        </button>
      )}
    </div>
  );

  const body = (
    <div className={styles.body}>
      <p className={styles.description}>{description}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.cancelBtn} onClick={onClose} disabled={isPending}>
          {cancelLabel}
        </button>
        <button type="button" className={styles.confirmBtn} onClick={onConfirm} disabled={isPending}>
          {confirmLabel}
          {!isPending && <Crop size={18} strokeWidth={2.5} />}
        </button>
      </div>
    </div>
  );

  if (isMobile) {
    return createPortal(
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              className={styles.mobileSheetOverlay}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: "easeInOut" }}
              onClick={isPending ? undefined : onClose}
              aria-hidden
            />
            <motion.div
              className={styles.mobileSheet}
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.95 }}
              transition={SHEET_SPRING}
              drag="y"
              dragListener={false}
              dragControls={dragControls}
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (!isPending && (info.offset.y > 60 || info.velocity.y > 200)) onClose();
              }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="format-change-confirm-title"
            >
              <div className={styles.mobileSheetHandle} onPointerDown={(e) => dragControls.start(e)} />
              {header}
              {body}
            </motion.div>
          </>
        )}
      </AnimatePresence>,
      document.body,
    );
  }

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className={styles.backdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={FADE}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isPending) onClose();
          }}
        >
          <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="format-change-confirm-title">
            {header}
            {body}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
