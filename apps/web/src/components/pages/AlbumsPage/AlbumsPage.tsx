import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Gift, X } from "lucide-react";
import { Skeleton } from "@/components/atoms";
import { AlbumsList } from "@/components/organisms";
import { NewAlbumCard, NewAlbumModal, PageHeader } from "@/components/molecules";
import type { AlbumLinkCardAlbum } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";

import styles from "./AlbumsPage.module.css";
import { albums } from "../../../../../../packages/db/schema/albums";

export const AlbumsPage = () => {
  const { t } = useTranslation("albums");
  const { data: albums, isLoading } = trpc.albums.list.useQuery();

  const [isNewAlbumOpen, setIsNewAlbumOpen] = useState(false);
  const [isPromoVisible, setIsPromoVisible] = useState(true);
  const location = useLocation();
  const navigate = useNavigate();

  // Auto-open modal when navigated here with state { openNew: true }
  useEffect(() => {
    if (location.state?.openNew) {
      setIsNewAlbumOpen(true);
      // Clear the state so refreshing doesn't re-open
      navigate("/albums", { replace: true, state: {} });
    }
  }, [location.state, navigate]);

  // Header/promo/section title render for real immediately (no data
  // dependency) — only the grid itself needs `albums`, so only it gets a
  // skeleton stand-in instead of blocking the whole page behind a loader.
  if (isLoading) {
    return (
      <>
        <PageHeader title={t("title", "My Albums")} showNotificationBell />
        <div className={styles.content}>
          {isPromoVisible && (
            <div className={styles.promo}>
              <div className={styles.promoIcon}>
                <Gift size={20} strokeWidth={2} />
              </div>
              <div>
                <p className={styles.promoTitle}>Free Delivery All Year</p>
                <p className={styles.promoText}>
                  Subscribe and get your photos printed & delivered for free!
                </p>
              </div>
              <button
                type="button"
                className={styles.promoClose}
                aria-label={t("close", "Close")}
                onClick={() => setIsPromoVisible(false)}
              >
                <X size={16} strokeWidth={2.5} />
              </button>
            </div>
          )}
          <div className={styles.skeletonGrid}>
            {/* Static and fully functional (no data dependency), so it
                renders for real immediately instead of waiting behind the
                rest of the grid — same position it holds once loaded. */}
            <NewAlbumCard onClick={() => setIsNewAlbumOpen(true)} />
            {Array.from({ length: 7 }, (_, i) => (
              <div className={styles.skeletonCard} key={i}>
                <Skeleton className={styles.skeletonCover} height="auto" borderRadius={0} />
                <div className={styles.skeletonMeta}>
                  <Skeleton height={15} width="70%" />
                  <Skeleton height={12} width="40%" style={{ marginTop: 6 }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {isNewAlbumOpen && (
          <NewAlbumModal onClose={() => setIsNewAlbumOpen(false)} />
        )}
      </>
    );
  }

  const mappedAlbums = mapAlbums(albums ?? []);

  return (
    <>
      <PageHeader
        title={t("title", "My Albums")}
        showNotificationBell
        subtitle={
          mappedAlbums.length > 0
            ? t("n_albums", {
                count: mappedAlbums.length,
                defaultValue:
                  mappedAlbums.length === 1 ? "{{count}} album" : "{{count}} albums",
              })
            : undefined
        }
      />

      <div className={styles.content}>
        {isPromoVisible && (
          <div className={styles.promo}>
            <div className={styles.promoIcon}>
              <Gift size={20} strokeWidth={2} />
            </div>
            <div>
              <p className={styles.promoTitle}>Free Delivery All Year</p>
              <p className={styles.promoText}>
                Subscribe and get your photos printed & delivered for free!
              </p>
            </div>
            <button
              type="button"
              className={styles.promoClose}
              aria-label={t("close", "Close")}
              onClick={() => setIsPromoVisible(false)}
            >
              <X size={16} strokeWidth={2.5} />
            </button>
          </div>
        )}

        <AlbumsList
          albums={mappedAlbums}
          onNewAlbum={() => setIsNewAlbumOpen(true)}
        />
      </div>

      {isNewAlbumOpen && (
        <NewAlbumModal onClose={() => setIsNewAlbumOpen(false)} />
      )}
    </>
  );
};

function mapAlbums(
  albums: Array<{
    id: string;
    title: string;
    coverPhotoId: string | null;
    previewPhotoIds: string[];
    isShared: boolean;
  }>,
): AlbumLinkCardAlbum[] {
  return albums.map((album) => ({
    id: album.id,
    title: album.title,
    coverPhotoId: album.coverPhotoId,
    previewPhotoIds: album.previewPhotoIds,
    isShared: album.isShared,
  }));
}
