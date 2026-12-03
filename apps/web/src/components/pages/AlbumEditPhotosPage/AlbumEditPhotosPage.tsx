import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Trash2, ArrowLeft } from "lucide-react";
import { classNames } from "@hubside/ui";
import { Skeleton } from "@/components/atoms";
import { ConfirmDeleteModal } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";

import styles from "./AlbumEditPhotosPage.module.css";

export const AlbumEditPhotosPage = () => {
  const { albumId } = useParams<{ albumId: string }>();
  const { t } = useTranslation("albums");
  const utils = trpc.useUtils();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removingBulk, setRemovingBulk] = useState(false);

  const { data: album, isLoading } = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: !!albumId },
  );

  const removePhoto = trpc.albums.removePhoto.useMutation({
    onSuccess: () => utils.albums.getById.invalidate({ id: albumId! }),
  });

  if (!isLoading && !album) return <div>{t("not_found", "Album not found")}</div>;

  // Most-recently-added first — same reversal (and the same reason) as
  // AlbumPage's own gallery, so this picker's order matches what the pro
  // just saw there instead of the underlying oldest-first `position` order.
  const albumPhotos = [...(album?.albumPhotos ?? [])].reverse();

  const toggleSelect = (photoId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
  };

  const confirmRemoveSelected = async () => {
    setRemovingBulk(true);
    for (const photoId of selected) {
      try {
        await removePhoto.mutateAsync({ albumId: albumId!, photoId });
      } catch (err) {
        console.error("Album photo delete failed:", photoId, err);
      }
    }
    setRemovingBulk(false);
    setConfirmOpen(false);
    setSelected(new Set());
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <Link to={`/albums/${albumId}`} className={styles.backBtn} aria-label={t("back", "Back")}>
          <ArrowLeft size={20} />
        </Link>
        {isLoading ? (
          <Skeleton height={20} width={140} />
        ) : (
          <h1 className={styles.title}>{album?.title}</h1>
        )}
        <button
          type="button"
          className={styles.removeBtn}
          onClick={() => setConfirmOpen(true)}
          disabled={selected.size === 0}
        >
          <Trash2 size={18} strokeWidth={2.5} />
          {selected.size > 0
            ? t("remove_n", "Remove ({{count}})", { count: selected.size })
            : t("remove", "Remove")}
        </button>
      </div>

      {isLoading ? (
        // Same .grid the real photo grid below renders into — a page-
        // shaped skeleton (square tiles where the real photos will land)
        // reads as "this content is arriving" far better than a generic
        // spinner replacing the whole grid area.
        <ul className={styles.grid} aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <li key={i}>
              <Skeleton height="100%" style={{ aspectRatio: 1, display: "block" }} />
            </li>
          ))}
        </ul>
      ) : albumPhotos.length === 0 ? (
        <div className={styles.empty}>
          {t("no_photos", "No photos in this album yet")}
        </div>
      ) : (
        // Same "tap to mark, red ring + red fill overlay + checkmark badge"
        // interaction as the book editor's own RemovablePhotoCell (and
        // SharedAlbumPage's guest-facing remove mode it was itself copied
        // from) — the badge sits in every tile's corner even unselected, so
        // it reads as "tap to pick" without needing a separate hint banner.
        <ul className={styles.grid}>
          {albumPhotos.map((ap) => {
            const isSelected = selected.has(ap.photo.id);
            return (
              <li key={ap.photo.id}>
                <button
                  type="button"
                  className={classNames(styles.photoSelectBtn, isSelected && styles.photoSelectBtn_selected)}
                  onClick={() => toggleSelect(ap.photo.id)}
                  aria-pressed={isSelected}
                >
                  <PhotoThumb photoId={ap.photo.id} />
                  {isSelected && <span className={styles.redLayer} />}
                  <span className={classNames(styles.checkBadge, isSelected && styles.checkBadge_on)}>
                    {isSelected && <Check size={12} strokeWidth={3} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {confirmOpen && (
        <ConfirmDeleteModal
          title={t("delete_photos_title", "Remove {{count}} photo{{suffix}}?", {
            count: selected.size,
            suffix: selected.size === 1 ? "" : "s",
          })}
          description={t(
            "delete_photos_desc",
            "These photos will be removed from the album. This cannot be undone.",
          )}
          confirmLabel={t("remove_n", "Remove ({{count}})", { count: selected.size })}
          isPending={removingBulk}
          onConfirm={confirmRemoveSelected}
          onClose={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
};

function PhotoThumb({ photoId }: { photoId: string }) {
  const { data } = trpc.photos.getSignedUrl.useQuery({
    photoId,
    size: "thumb",
  });
  return data?.url ? (
    <img src={data.url} alt="" className={styles.photoImg} loading="lazy" decoding="async" />
  ) : (
    <div className={styles.photoPlaceholder} />
  );
}
