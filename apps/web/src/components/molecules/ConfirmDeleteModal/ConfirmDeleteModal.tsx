import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { X, Trash2, AlertTriangle } from "lucide-react";
import styles from "./ConfirmDeleteModal.module.css";

type Props = {
  title: string;
  description: string;
  confirmLabel?: string;
  mobileConfirmLabel?: string;
  cancelLabel?: string;
  isPending?: boolean;
  confirmDisabled?: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
};

export const ConfirmDeleteModal = ({
  title,
  description,
  confirmLabel,
  mobileConfirmLabel,
  cancelLabel,
  isPending = false,
  confirmDisabled = false,
  error,
  onConfirm,
  onClose,
}: Props) => {
  const { t } = useTranslation(["common"]);
  const resolvedConfirmLabel = confirmLabel ?? t("delete", "Delete");
  const resolvedCancelLabel = cancelLabel ?? t("cancel", "Cancel");

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isPending) onClose();
  };

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.modal} role="dialog" aria-modal="true">
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderLeft}>
            <div className={styles.warningIcon}>
              <AlertTriangle size={18} strokeWidth={2.5} />
            </div>
            <h2 className={styles.modalTitle}>{title}</h2>
          </div>
          <button
            className={styles.closeBtn}
            onClick={onClose}
            disabled={isPending}
            aria-label={t("confirm_delete_modal.close_aria", "Close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.body}>
          <p className={styles.modalSub}>{description}</p>
          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.actions}>
            <button
              className={styles.cancelBtn}
              onClick={onClose}
              disabled={isPending}
            >
              {resolvedCancelLabel}
            </button>
            <button
              className={styles.deleteBtn}
              onClick={onConfirm}
              disabled={isPending || confirmDisabled}
            >
              {isPending ? (
                t("confirm_delete_modal.deleting", "Deleting...")
              ) : (
                <>
                  <span className={styles.desktopLabel}>{resolvedConfirmLabel}</span>
                  {mobileConfirmLabel && (
                    <span className={styles.mobileLabel}>{mobileConfirmLabel}</span>
                  )}
                  {!mobileConfirmLabel && (
                    <span className={styles.mobileLabel}>{resolvedConfirmLabel}</span>
                  )}
                  <Trash2 size={18} strokeWidth={2.5} className={styles.trashIcon} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
