import { useParams, useNavigate, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/atoms";
import { trpc } from "@/locales/lib/trpc";

import styles from "./AlbumEditCoverPage.module.css";

export const AlbumEditCoverPage = () => {
  const { albumId } = useParams<{ albumId: string }>();
  const { t } = useTranslation("albums");
  const navigate = useNavigate();
  const utils = trpc.useUtils();

  const { data: album, isLoading } = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: !!albumId },
  );

  const updateAlbum = trpc.albums.update.useMutation({
    onSuccess: () => {
      utils.albums.getById.invalidate({ id: albumId! });
      utils.albums.list.invalidate();
      navigate(`/albums/${albumId}`);
    },
  });

  if (!isLoading && !album) return <div>{t("not_found", "Album not found")}</div>;

  // Most-recently-added first — same reversal (and the same reason) as
  // AlbumPage's own gallery, so this picker's order matches what the pro
  // just saw there instead of the underlying oldest-first `position` order.
  const photos = [...(album?.albumPhotos ?? [])].reverse();

  const handleSelect = (photoId: string) => {
    if (updateAlbum.isPending || !album) return;
    updateAlbum.mutate({ id: albumId!, title: album.title, coverPhotoId: photoId });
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
        <div className={styles.actions}>
          <span style={{ fontFamily: 'var(--gb-font-display)', fontWeight: 800, fontSize: 14, color: 'var(--gb-green-600)', marginRight: 8 }}>
            {t("select_cover", "Select Cover")}
          </span>
        </div>
      </div>

      {isLoading ? (
        // Same .grid the real cover-photo grid below renders into — a
        // page-shaped skeleton (square tiles where the real photos will
        // land) reads as "this content is arriving" far better than a
        // generic spinner replacing the whole grid area.
        <div className={styles.grid} aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} height="100%" style={{ aspectRatio: 1, display: "block" }} />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <div className={styles.empty}>
          {t("no_photos", "No photos in this album yet")}
        </div>
      ) : (
        <div className={styles.grid}>
          {photos.map((ap) => (
            <button
              key={ap.photo.id}
              className={`${styles.photoCard} ${album?.coverPhotoId === ap.photo.id ? styles.current : ""}`}
              onClick={() => handleSelect(ap.photo.id)}
              disabled={updateAlbum.isPending}
            >
              <CoverThumb photoId={ap.photo.id} />

              {album?.coverPhotoId === ap.photo.id ? (
                <div className={styles.currentBadge}>
                  <Check size={18} strokeWidth={3} />
                </div>
              ) : (
                <div className={styles.selectOverlay}>
                  <Check size={28} strokeWidth={2.5} className={styles.selectIcon} />
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

function CoverThumb({ photoId }: { photoId: string }) {
  const { data } = trpc.photos.getSignedUrl.useQuery({
    photoId,
    size: "thumb",
  });

  return data?.url ? (
    <img src={data.url} alt="" className={styles.photoImg} />
  ) : (
    <div className={styles.photoPlaceholder} />
  );
}
