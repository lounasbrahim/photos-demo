/**
 * Classic "justified gallery" row-packing (the technique behind Google
 * Photos / Flickr / most wedding-album layouts) — greedily fills each row
 * with photos at a target height until the row's width would exceed the
 * container, then rescales that row's height so its photos' widths sum to
 * *exactly* the container width. Landscape photos naturally end up wide
 * (often alone in a row); portrait/square photos are narrow enough that
 * several fit per row — unlike a fixed-column masonry, where a photo's
 * on-screen size is capped by its column width regardless of its own
 * resolution or orientation (a landscape shot in a narrow column renders
 * small and short even though it's the "biggest" file).
 */

export type JustifiedItem<T> = { photo: T; width: number; height: number };
export type JustifiedRow<T> = { items: JustifiedItem<T>[]; height: number };

export function computeJustifiedLayout<T>(
  photos: T[],
  getAspectRatio: (photo: T) => number,
  containerWidth: number,
  targetRowHeight: number,
  gap: number,
  // Below this, a photo is hard to make out or tap accurately (see
  // BookSidebar's own smaller-scale usage) — a run of narrow (portrait)
  // photos that would otherwise pack many-per-row instead sheds its
  // narrowest trailing items back to the next row, and the row stretches
  // taller to keep the rest above this floor. 0 (the default) disables
  // this and keeps AlbumPage/SharedAlbumPage's original width-only packing.
  minItemWidth: number = 0,
): JustifiedRow<T>[] {
  if (containerWidth <= 0 || photos.length === 0) return [];

  const items = photos.map((photo) => ({ photo, ar: getAspectRatio(photo) }));
  const rows: JustifiedRow<T>[] = [];
  // A plain organic row (minItemWidth unset) caps at 1.6x target, same as
  // ever — one extreme-aspect photo simply falls a bit short of the full
  // width instead of blowing the whole row up. minItemWidth mode raises
  // that ceiling a lot further (3x): its trimming below already keeps a
  // row from EVER needing extreme height for a realistic photo mix, so
  // this is just a true safety backstop against pathological aspect
  // ratios, not something normal rows are expected to hit.
  const maxRowHeight = targetRowHeight * (minItemWidth > 0 ? 3 : 1.6);

  let i = 0;
  while (i < items.length) {
    let current: { photo: T; ar: number }[] = [];
    let arSum = 0;
    let j = i;

    // Greedily add photos until the row would exceed the container at the
    // target height, or photos run out.
    while (j < items.length) {
      current.push(items[j]);
      arSum += items[j].ar;
      j++;
      const gapsWidth = (current.length - 1) * gap;
      if (arSum * targetRowHeight + gapsWidth >= containerWidth) break;
    }

    const gapsWidthFor = (count: number) => Math.max(0, count - 1) * gap;
    // Ran out of photos before ever reaching the container's width — a
    // genuine trailing partial row, left at the target height rather than
    // stretched to fill the width (which would read as an odd, oversized
    // last row). Anything else (this row's own width overflow, or a later
    // row still to come) means there's always "more" to justify against,
    // so it stretches like every other row.
    const isTrailingPartialRow =
      j >= items.length && arSum * targetRowHeight + gapsWidthFor(current.length) < containerWidth;

    let height = isTrailingPartialRow
      ? targetRowHeight
      : Math.min((containerWidth - gapsWidthFor(current.length)) / arSum, maxRowHeight);

    // Shed narrow trailing items back to the next row until every photo
    // left in this one clears minItemWidth — recomputing the row's own
    // stretch-to-fill height each time, since fewer/wider items need less
    // height to cover the same container width. Stops at 2 rather than 1:
    // trimming all the way down to a single very narrow photo would force
    // *that* photo alone to stretch across the entire row width, which
    // reads as an oddly gigantic single-photo row — pairing it with one
    // neighbour instead keeps row heights reasonable even if that pair
    // still lands a hair under minItemWidth.
    while (
      minItemWidth > 0 &&
      !isTrailingPartialRow &&
      current.length > 2 &&
      current.some((it) => it.ar * height < minItemWidth)
    ) {
      current.pop();
      j--;
      arSum = current.reduce((sum, it) => sum + it.ar, 0);
      height = Math.min((containerWidth - gapsWidthFor(current.length)) / arSum, maxRowHeight);
    }

    rows.push({
      items: current.map(({ photo, ar }) => ({ photo, width: ar * height, height })),
      height,
    });
    i = j;
  }

  return rows;
}
