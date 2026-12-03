import { Link } from "react-router-dom";
import type { MouseEventHandler } from "react";
import { Plus, Share2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AlbumCoverMosaic } from "@/components/pages/shared/AlbumCoverMosaic";

import styles from "./AlbumCard.module.css";

export type AlbumLinkCardAlbum = {
  id: string;
  title: string | null;
  coverPhotoId?: string | null;
  previewPhotoIds?: string[];
  photoCount?: number;
  isShared?: boolean;
};

type Props = {
  album: AlbumLinkCardAlbum;
};

/** Same one-piece white card (border + shadow around cover+meta together)
 * as this page's original design — only the cover itself changed, to
 * ProDashboardHome's own "Recent albums" mosaic (see AlbumCoverMosaic's own
 * doc comment) instead of a single flat cover photo. No per-tile rounding
 * on the mosaic: it sits inside the shared card's own overflow:hidden, same
 * as the original flat cover image did, so only the card's own top corners
 * round it — the bottom two are an internal seam before .meta, not a card
 * edge. */
export const AlbumLinkCard = ({
  album: { id, title, coverPhotoId, previewPhotoIds = [], isShared = false, photoCount },
}: Props) => {
  const { t } = useTranslation(["common", "albums"]);

  const subParts: string[] = [];
  if (typeof photoCount === "number") {
    subParts.push(
      t("common:n_photos", { count: photoCount, defaultValue: "{{count}} photos" }),
    );
  }

  return (
    <Link to={`/albums/${id}`} className={styles.album}>
      <div className={styles.cover}>
        <AlbumCoverMosaic coverPhotoId={coverPhotoId ?? null} previewPhotoIds={previewPhotoIds} roundedCorners />
        {isShared && (
          <span className={styles.sharedTag}>
            <Share2 size={11} strokeWidth={2.5} />
            {t("albums:shared", "Shared")}
          </span>
        )}
      </div>
      <div className={styles.meta}>
        <p className={styles.title}>{title || t("albums:untitled", "Untitled")}</p>
        {subParts.length > 0 && <p className={styles.sub}>{subParts.join(" · ")}</p>}
      </div>
    </Link>
  );
};

export const NewAlbumCard = ({ onClick }: { onClick?: MouseEventHandler<HTMLButtonElement> }) => {
  const { t } = useTranslation("albums");

  return (
    <button type="button" onClick={onClick} className={styles.newAlbum}>
      <div className={styles.newAlbumCover}>
        <div className={styles.newAlbumPlus}>
          <Plus size={26} strokeWidth={2.5} />
        </div>
      </div>
      <div className={styles.newAlbumMeta}>
        <span className={styles.newAlbumLabel}>{t("create_an_album", "New Album")}</span>
      </div>
    </button>
  );
};
