import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@/components/atoms";
import { trpc } from "@/locales/lib/trpc";

import styles from "./AlbumEditPage.module.css";

export const AlbumEditPage = () => {
  const { albumId } = useParams<{ albumId: string }>();
  const { t } = useTranslation("albums");
  const navigate = useNavigate();
  const utils = trpc.useUtils();

  const { data: album, isLoading } = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: !!albumId },
  );

  const [title, setTitle] = useState("");

  // Initialise form once data arrives — avoids setState-during-render anti-pattern
  useEffect(() => {
    if (album) setTitle(album.title);
  }, [album]);

  const updateAlbum = trpc.albums.update.useMutation({
    onSuccess: () => {
      utils.albums.getById.invalidate({ id: albumId! });
      utils.albums.list.invalidate();
      navigate(`/albums/${albumId}`);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    updateAlbum.mutate({ id: albumId!, title: title.trim() });
  };

  if (!isLoading && !album) return <div>{t("not_found", "Album not found")}</div>;

  return (
    <div className={styles.container}>
      <h2 className={styles.heading}>{t("edit_album", "Edit Album")}</h2>
      <form onSubmit={handleSubmit} className={styles.form}>
        <label className={styles.label}>
          {t("album_title", "Title")}
          {isLoading ? (
            <Skeleton height={44} style={{ marginTop: 6 }} />
          ) : (
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={styles.input}
              required
              autoFocus
            />
          )}
        </label>
        <div className={styles.actions}>
          <button
            type="button"
            onClick={() => navigate(`/albums/${albumId}`)}
            className={styles.cancelBtn}
          >
            {t("cancel", "Cancel")}
          </button>
          <button
            type="submit"
            className={styles.saveBtn}
            disabled={isLoading || updateAlbum.isPending || !title.trim()}
          >
            {updateAlbum.isPending ? "…" : t("save", "Save")}
          </button>
        </div>
      </form>
    </div>
  );
};
