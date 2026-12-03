import { Image as ImageIcon, Star } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";

/** Fills a mini-card's cover slot for a plain album (no OrderCoverThumb
 * equivalent — an album isn't necessarily linked to any book/order) — a
 * clean, straight-edged 2x2 grid of up to 4 of the album's own photos
 * (deliberately NOT PrintStackThumb's scattered/rotated pile — that's
 * already this app's own visual shorthand for "a bunch of loose prints",
 * and reused as-is here just read as a print thumbnail, not an album).
 * Falls back to coverPhotoId alone for an older/empty album with nothing in
 * previewPhotoIds yet. The designated cover (coverPhotoId) always leads —
 * its tile gets a star badge — regardless of where it falls in
 * previewPhotoIds' own position order. Shared between ProDashboardHome's
 * "Recent albums" rail, ProClientDetailPage's "Albums" rail, and
 * AlbumsPage's own grid so all three render identically. */
export function AlbumCoverMosaic({
  coverPhotoId,
  previewPhotoIds,
  roundedCorners = false,
}: {
  coverPhotoId: string | null;
  previewPhotoIds: string[];
  /** Rounds the mosaic's own 4 outer-corner tiles to match the cover
   * frame's border-radius — the frame's own overflow:hidden clips to that
   * radius too, but the tiles' own matching radius avoids relying on that
   * clip alone (it also cuts off the mosaic's own drop shadow). Opt-in,
   * AlbumsPage's own AlbumLinkCard only for now, not the dashboard/
   * client-detail rails which keep their square-tile look. */
  roundedCorners?: boolean;
}) {
  // The designated cover always leads — previewPhotoIds is just the
  // album's first 4 photos by position, which won't include (or won't
  // lead with) whichever photo was actually picked as the cover unless it
  // also happens to be the very first photo added. Capped back to 4 after
  // prepending, same as the backend's own previewPhotoIds limit.
  const orderedIds = coverPhotoId
    ? [coverPhotoId, ...previewPhotoIds.filter((id) => id !== coverPhotoId)]
    : previewPhotoIds;
  const photoIds = orderedIds.slice(0, 4);

  const signedUrlQueries = trpc.useQueries((t) =>
    photoIds.map((id) => t.photos.getSignedUrl({ photoId: id, size: "thumb" })),
  );
  const photoUrls = signedUrlQueries
    .map((q) => q.data?.url)
    .filter((url): url is string => !!url);

  // Matched by URL, not position — photoUrls drops any query that hasn't
  // resolved yet, which can shift indices out from under a position-based
  // "index 0 is the cover" assumption while thumbnails are still loading.
  const coverIndex = coverPhotoId ? photoIds.indexOf(coverPhotoId) : -1;
  const coverUrl = coverIndex >= 0 ? signedUrlQueries[coverIndex]?.data?.url : undefined;
  const coverBadge = (
    <span
      style={{
        position: "absolute",
        top: 6,
        left: 6,
        zIndex: 1,
        width: 20,
        height: 20,
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--gb-pastel-mint)",
        border: "var(--gb-stroke) solid var(--gb-outline)",
        color: "var(--gb-ink-900)",
      }}
    >
      <Star size={11} strokeWidth={2.5} fill="currentColor" />
    </span>
  );

  if (photoUrls.length === 0) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--gb-ink-300)",
          borderRadius: roundedCorners ? "18px" : undefined,
        }}
      >
        <ImageIcon size={26} strokeWidth={1.5} />
      </div>
    );
  }

  // 1 photo: full-bleed cover — nothing to lay out. 2+: two columns, each
  // photo's tile a different height than its neighbours (a genuine masonry
  // brick pattern, not an even 2x2 grid) — odd-indexed photos go in the
  // left column, even-indexed in the right, each column's own tiles sized
  // from MASONRY_SPLITS so the two columns' seams never land on the same
  // row, which is what actually reads as masonry instead of a lopsided grid.
  if (photoUrls.length === 1) {
    return (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          backgroundImage: `url(${photoUrls[0]})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          borderRadius: roundedCorners ? "18px" : undefined,
        }}
      >
        {photoUrls[0] === coverUrl && coverBadge}
      </div>
    );
  }
  const columns = [
    photoUrls.filter((_, i) => i % 2 === 0),
    photoUrls.filter((_, i) => i % 2 === 1),
  ];
  return (
    <div style={{ display: "flex", gap: 2, width: "100%", height: "100%", background: "var(--gb-white)", padding: "3px", boxShadow: "rgba(20, 20, 20, 0.32) 0px 4px 12px, rgba(20, 20, 20, 0.2) 0px 1px 4px" }}>
      {columns.map((columnUrls, colIndex) => (
        <div
          key={colIndex}
          style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}
        >
          {columnUrls.map((url, tileIndex) => {
            // Column 0 starts tall-then-short, column 1 starts short-then-
            // tall — the offset that makes it read as masonry.
            const isLong = (tileIndex + colIndex) % 2 === 0;
            // Only the 4 outer-corner tiles get rounded — the first/last
            // tile of each column, matching whichever corner of the
            // mosaic they actually sit in.
            const isTop = tileIndex === 0;
            const isBottom = tileIndex === columnUrls.length - 1;
            const isLeft = colIndex === 0;
            const isRight = colIndex === columns.length - 1;
            return (
              <div
                key={tileIndex}
                style={{
                  position: "relative",
                  minHeight: 0,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  backgroundColor: "var(--gb-cream)",
                  backgroundImage: `url(${url})`,
                  flex: isLong ? 1.6 : 1,
                  borderTopLeftRadius: roundedCorners && isTop && isLeft ? "18px" : undefined,
                  borderTopRightRadius: roundedCorners && isTop && isRight ? "18px" : undefined,
                  borderBottomLeftRadius: roundedCorners && isBottom && isLeft ? "18px" : undefined,
                  borderBottomRightRadius: roundedCorners && isBottom && isRight ? "18px" : undefined,
                }}
              >
                {url === coverUrl && coverBadge}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
