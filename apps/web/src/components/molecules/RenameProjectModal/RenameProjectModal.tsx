import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { X, Pencil } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";

import styles from "./RenameProjectModal.module.css";

type Props = {
  orderId: string;
  initialTitle: string;
  onClose: () => void;
};

export const RenameProjectModal = ({ orderId, initialTitle, onClose }: Props) => {
  const { t } = useTranslation("pro");
  const [title, setTitle] = useState(initialTitle);
  const utils = trpc.useUtils();

  const rename = trpc.pro.projects.rename.useMutation({
    onSuccess: () => {
      utils.pro.projects.list.invalidate();
      onClose();
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || rename.isPending) return;
    rename.mutate({ orderId, title: title.trim() });
  };

  return createPortal(
    <div
      className={styles.backdrop}
      onClick={(e) => e.target === e.currentTarget && !rename.isPending && onClose()}
      role="presentation"
    >
      <div className={styles.modal} role="dialog" aria-modal="true">
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.headerIcon}>
              <Pencil size={18} strokeWidth={2} />
            </div>
            <h2 className={styles.title}>{t("rename_project_title", "Rename project")}</h2>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={rename.isPending}
            aria-label={t("close", "Close")}
          >
            <X size={18} />
          </button>
        </div>

        <form className={styles.body} onSubmit={handleSubmit}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t("project_title_label", "Project title")}</span>
            <input
              type="text"
              className={styles.input}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              autoFocus
              required
            />
          </div>

          <div className={styles.actions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose} disabled={rename.isPending}>
              {t("cancel", "Cancel")}
            </button>
            <button type="submit" className={styles.saveBtn} disabled={rename.isPending || !title.trim()}>
              {rename.isPending ? t("saving", "Saving...") : t("save", "Save")}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
