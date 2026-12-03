import { useState, useEffect, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { X, ArrowRight, Pencil } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";

import styles from "./EditAlbumModal.module.css";

type Props = {
  albumId: string;
  initialTitle: string;
  onClose: () => void;
};

export const EditAlbumModal = ({ albumId, initialTitle, onClose }: Props) => {
  const { t } = useTranslation(["albums"]);
  const [title, setTitle] = useState(initialTitle);
  const utils = trpc.useUtils();

  const updateAlbum = trpc.albums.update.useMutation({
    onSuccess: () => {
      utils.albums.getById.invalidate({ id: albumId });
      utils.albums.list.invalidate();
      onClose();
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || updateAlbum.isPending) return;
    updateAlbum.mutate({ id: albumId, title: title.trim() });
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !updateAlbum.isPending) onClose();
  };

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.modal} role="dialog" aria-modal="true">
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderLeft}>
            <div className={styles.titleIcon}>
              <Pencil size={18} strokeWidth={2.5} />
            </div>
            <h2 className={styles.modalTitle}>{t("edit_modal.title", "Rename Album")}</h2>
          </div>
          <button
            className={styles.closeBtn}
            onClick={onClose}
            disabled={updateAlbum.isPending}
            aria-label={t("edit_modal.close_aria", "Close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.body}>
          <form onSubmit={handleSubmit}>
            <div className={styles.field}>
              <span className={styles.fieldLabel}>{t("edit_modal.field_label", "Album name")}</span>
              <input
                type="text"
                className={styles.input}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
                required
              />
            </div>

            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={!title.trim() || updateAlbum.isPending}
            >
              {updateAlbum.isPending ? t("edit_modal.updating", "Updating…") : t("edit_modal.save", "Save Changes")}
              <ArrowRight size={18} strokeWidth={2.5} />
            </button>
          </form>
        </div>
      </div>
    </div>,
    document.body,
  );
};
