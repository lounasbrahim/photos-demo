import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { trpc } from "@/locales/lib/trpc";

import styles from "./AlbumCreationPage.module.css";

export const AlbumCreationPage = () => {
  const { t } = useTranslation("albums");
  const navigate = useNavigate();
  const [title, setTitle] = useState("");

  const utils = trpc.useUtils();
  const createAlbum = trpc.albums.create.useMutation({
    onSuccess: (album) => {
      utils.albums.list.invalidate();
      navigate(`/albums/${album.id}`);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    createAlbum.mutate({ title: title.trim() });
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <h1 className={styles.title}>{t("create_album", "New Album")}</h1>

        <form onSubmit={handleSubmit} className={styles.form}>
          <label className={styles.label}>
            {t("album_title", "Title")}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={styles.input}
              placeholder={t("album_title_placeholder", "My album")}
              required
              autoFocus
            />
          </label>

          <div className={styles.actions}>
            <button
              type="button"
              onClick={() => navigate("/albums")}
              className={styles.cancelBtn}
            >
              {t("cancel", "Cancel")}
            </button>
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={createAlbum.isPending || !title.trim()}
            >
              {createAlbum.isPending
                ? "..."
                : t("create", "Create")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
