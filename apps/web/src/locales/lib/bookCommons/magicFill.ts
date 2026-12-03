import type { LayoutDescription } from "./types";

/** Inputs the planner needs — a slice of PhotoForRender plus album order. */
export type MagicFillPhoto = {
  id: string;
  width: number;
  height: number;
  createdAt?: string | null;
  contentHash?: string | null;
  filesize?: number | null;
  filename?: string | null;
  /**
   * Internal: set by `preparePhotos` to record whether the photo arrived with
   * real stored dimensions (vs. the 4:3 fallback used for older imports).
   * Used to keep placeholder-sized photos from being chosen as the cover.
   */
  hasRealSize?: boolean;
};

export type MagicFillPagePlan = {
  layoutId: string;
  photoIds: string[];
};

export type MagicFillPlan = {
  front: MagicFillPagePlan;
  pages: MagicFillPagePlan[];
  back: MagicFillPagePlan;
  extraContentPages: number;
};

export type MagicFillOptions = {
  photos: MagicFillPhoto[];
  /** When set, only these ids are used (curated pool). Otherwise all `photos`. */
  poolIds?: string[] | null;
  /** Album order used as a tie-break after capture time. */
  albumOrder?: string[];
  layouts: Record<string, LayoutDescription>;
  frontLayouts: readonly string[];
  backLayouts: readonly string[];
  pageLayouts: readonly string[];
  contentPageCount: number;
  minPages: number;
  maxPages: number;
};

const BURST_MS = 2500;
const CLUSTER_GAP_MS = 4 * 60 * 60 * 1000;
const PANORAMA_ASPECT = 1.8;
const MAX_AUTO_SLOTS = 4;
const PAGES_STEP = 2;
const SCREENSHOT_NAME = /screenshot|screen[ _-]?shot|capture d['’ ]?écran|captura de pantalla/i;

const photoAspect = (p: MagicFillPhoto) => p.width / p.height;
const pixels = (p: MagicFillPhoto) => p.width * p.height;

export function cropWaste(photoAspectRatio: number, slotAspect: number): number {
  if (!slotAspect || !photoAspectRatio) return 1;
  if (photoAspectRatio < slotAspect) return 1 - photoAspectRatio / slotAspect;
  return 1 - slotAspect / photoAspectRatio;
}

function layoutSlotCount(layouts: Record<string, LayoutDescription>, id: string): number {
  return layouts[id]?.photos?.length ?? 0;
}

function layoutSlotAspects(layouts: Record<string, LayoutDescription>, id: string): number[] {
  return (layouts[id]?.photos ?? []).map((slot) => slot.width / slot.height);
}

function isTextLayout(id: string): boolean {
  return id.includes("text");
}

function layoutsForCount(
  possible: readonly string[],
  layouts: Record<string, LayoutDescription>,
  count: number,
): string[] {
  const atCount = possible.filter((id) => layoutSlotCount(layouts, id) === count);
  const noText = atCount.filter((id) => !isTextLayout(id));
  return (noText.length ? noText : atCount).filter((id) => id !== "empty" && id !== "1text1");
}

function permute<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  items.forEach((item, i) => {
    for (const rest of permute(items.filter((_, j) => j !== i))) {
      out.push([item, ...rest]);
    }
  });
  return out;
}

function assignmentWaste(photos: MagicFillPhoto[], slotAspects: number[]): number {
  return photos.reduce((sum, photo, i) => sum + cropWaste(photoAspect(photo), slotAspects[i] ?? 1), 0);
}

function bestPhotoOrderWithWaste(
  photos: MagicFillPhoto[],
  slots: readonly { width: number; height: number }[],
): { ordered: MagicFillPhoto[]; waste: number } {
  if (photos.length !== slots.length || photos.length === 0) {
    return { ordered: photos, waste: 0 };
  }
  const slotAspects = slots.map((s) => s.width / s.height);

  if (photos.length <= 4) {
    let best = photos;
    let bestScore = Infinity;
    for (const order of permute(photos)) {
      let score = 0;
      for (let i = 0; i < order.length; i++) {
        const p = order[i];
        const s = slots[i];
        const aspectWaste = cropWaste(photoAspect(p), s.width / s.height);
        score += aspectWaste * 10;

        // Resolution matching: reward high-resolution photos placed in larger slot areas
        const slotArea = s.width * s.height;
        const normalizedArea = slotArea / (213 * 216); // 0 to 1
        const normalizedPixels = Math.min(pixels(p), 12_000_000) / 12_000_000; // 0 to 1
        score += Math.max(0, normalizedArea - normalizedPixels) * 3.0;
      }
      if (score < bestScore) {
        bestScore = score;
        best = order;
      }
    }
    return { ordered: best, waste: bestScore };
  }

  const remaining = [...photos];
  let totalWaste = 0;
  const ordered = slotAspects.map((slotAspect, slotIdx) => {
    const s = slots[slotIdx];
    let bestI = 0;
    let bestW = Infinity;
    remaining.forEach((photo, i) => {
      const waste = cropWaste(photoAspect(photo), slotAspect);
      const slotArea = (s?.width ?? 100) * (s?.height ?? 100);
      const resBonus = (pixels(photo) / 12_000_000) * (slotArea / (213 * 216));
      const score = waste * 10 - resBonus;
      if (score < bestW) {
        bestW = score;
        bestI = i;
      }
    });
    totalWaste += bestW;
    return remaining.splice(bestI, 1)[0];
  });
  return { ordered, waste: totalWaste };
}

function pickCoverLayout(
  photo: MagicFillPhoto,
  possible: readonly string[],
  layouts: Record<string, LayoutDescription>,
): string {
  const one = layoutsForCount(possible, layouts, 1);
  if (one.length === 0) return "cover1photo1text1";
  const scored = one.map((layoutId) => {
    const slotAspects = layoutSlotAspects(layouts, layoutId);
    const waste = cropWaste(photoAspect(photo), slotAspects[0] ?? 1);
    return { layoutId, waste };
  });
  scored.sort((a, b) => a.waste - b.waste);
  return scored[0]?.layoutId ?? "cover1photo1text1";
}

function pickEmptyCoverLayout(
  possible: readonly string[],
  layouts: Record<string, LayoutDescription>,
): string {
  return (
    possible.find((id) => id === "emptyCover" || id === "coverEmpty") ??
    possible.find((id) => layoutSlotCount(layouts, id) === 0) ??
    possible[0] ??
    "emptyCover"
  );
}

function pickBestLayout(
  photos: MagicFillPhoto[],
  candidateLayoutIds: readonly string[],
  layouts: Record<string, LayoutDescription>,
  avoidId?: string,
): MagicFillPagePlan {
  const matching = layoutsForCount(candidateLayoutIds, layouts, photos.length);
  if (matching.length === 0) {
    return { layoutId: `${photos.length}photos1`, photoIds: photos.map((p) => p.id) };
  }

  const scored = matching.map((layoutId) => {
    const slots = layouts[layoutId]?.photos ?? [];
    const { ordered, waste } = bestPhotoOrderWithWaste(photos, slots);

    let totalWaste = waste;
    // For 1-photo layouts: high resolution photos (>= 3MP) get bonus for full-bleed (1photo3) or large layout
    if (photos.length === 1) {
      const p = photos[0];
      const pix = pixels(p);
      const isHighRes = pix >= 3_000_000;
      if (isHighRes && layoutId === "1photo3") {
        totalWaste -= 0.5; // Bonus for full-bleed on high-res
      } else if (!isHighRes && layoutId === "1photo3") {
        totalWaste += 0.8; // Avoid full-bleed on lower-res to prevent pixelation
      }
    }

    return { layoutId, ordered, waste: totalWaste };
  });

  scored.sort((a, b) => a.waste - b.waste);

  let chosen = scored[0];
  if (chosen.layoutId === avoidId && scored.length > 1) {
    const alternative = scored.find((s) => s.layoutId !== avoidId && s.waste <= scored[0].waste + 0.15);
    if (alternative) {
      chosen = alternative;
    }
  }

  return { layoutId: chosen.layoutId, photoIds: chosen.ordered.map((p) => p.id) };
}

function isScreenshot(photo: MagicFillPhoto): boolean {
  return !!photo.filename && SCREENSHOT_NAME.test(photo.filename);
}

function captureTime(photo: MagicFillPhoto): number {
  if (!photo.createdAt) return Number.POSITIVE_INFINITY;
  const t = new Date(photo.createdAt).getTime();
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
}

export function preparePhotos(
  photos: MagicFillPhoto[],
  poolIds: string[] | null | undefined,
  albumOrder: string[] = [],
): MagicFillPhoto[] {
  const byId = new Map(photos.map((p) => [p.id, p]));
  const pool =
    poolIds && poolIds.length > 0
      ? poolIds.map((id) => byId.get(id)).filter((p): p is MagicFillPhoto => !!p)
      : photos;

  const albumIndex = new Map(albumOrder.map((id, i) => [id, i]));
  // Keep photos even without stored dimensions (common on older imports) —
  // a 4:3 fallback is enough to pick a layout; crop is refined at apply time.
  const usable = pool.map((p) => ({
    ...p,
    hasRealSize: p.width > 0 && p.height > 0,
    width: p.width > 0 ? p.width : 1200,
    height: p.height > 0 ? p.height : 900,
  }));

  usable.sort((a, b) => {
    const ta = captureTime(a);
    const tb = captureTime(b);
    if (ta !== tb) return ta - tb;
    const ia = albumIndex.get(a.id) ?? 10_000;
    const ib = albumIndex.get(b.id) ?? 10_000;
    if (ia !== ib) return ia - ib;
    return (a.filename ?? a.id).localeCompare(b.filename ?? b.id);
  });

  return usable;
}

function thinBursts(photos: MagicFillPhoto[]): MagicFillPhoto[] {
  const out: MagicFillPhoto[] = [];
  let burst: MagicFillPhoto[] = [];

  const flush = () => {
    if (burst.length === 0) return;
    if (burst.length <= 2) {
      out.push(...burst);
    } else {
      const first = burst[0];
      const last = burst[burst.length - 1];
      const best = burst.reduce((a, b) => (pixels(b) > pixels(a) ? b : a));
      const keep = [first];
      if (best.id !== first.id) keep.push(best);
      if (last.id !== first.id && last.id !== best.id) keep.push(last);
      keep.sort((a, b) => captureTime(a) - captureTime(b));
      out.push(...keep);
    }
    burst = [];
  };

  for (const photo of photos) {
    if (burst.length === 0) {
      burst = [photo];
      continue;
    }
    const prev = burst[burst.length - 1];
    const dt = captureTime(photo) - captureTime(prev);
    // dt === 0 is almost never a camera burst: imports and missing EXIF
    // share one timestamp, which used to collapse the whole pool to ~3
    // photos (cover + two pages). Only thin real sequential bursts.
    if (Number.isFinite(dt) && dt > 0 && dt <= BURST_MS) {
      burst.push(photo);
    } else {
      flush();
      burst = [photo];
    }
  }
  flush();
  return out;
}

function clusterPhotos(photos: MagicFillPhoto[]): MagicFillPhoto[][] {
  const clusters: MagicFillPhoto[][] = [];
  let current: MagicFillPhoto[] = [];
  for (const photo of photos) {
    if (current.length === 0) {
      current = [photo];
      continue;
    }
    const prev = current[current.length - 1];
    const tCur = captureTime(photo);
    const tPrev = captureTime(prev);
    const bothDated = Number.isFinite(tCur) && Number.isFinite(tPrev);
    const dt = tCur - tPrev;
    // Only split on a day boundary when BOTH photos are actually dated.
    // Using `new Date(createdAt ?? 0)` (epoch) for an undated photo would
    // compare a real day against 1970-01-01 and split spuriously, and it
    // disagreed with captureTime()'s Infinity sentinel. Undated photos have
    // no meaningful gap, so they stay in the current cluster.
    const newDay =
      bothDated &&
      new Date(photo.createdAt as string).toDateString() !==
        new Date(prev.createdAt as string).toDateString();
    if ((Number.isFinite(dt) && dt > CLUSTER_GAP_MS) || newDay) {
      clusters.push(current);
      current = [photo];
    } else {
      current.push(photo);
    }
  }
  if (current.length) clusters.push(current);
  return clusters;
}

function planSlotCounts(numPages: number, numPhotos: number, maxSlot = 4): number[] {
  if (numPages <= 0) return [];
  if (numPhotos <= numPages) {
    return new Array(numPages).fill(1);
  }

  const counts = new Array(numPages).fill(2);
  const cycleLength = 6;

  const peaks: number[] = [];
  const troughs: number[] = [];
  const bodies: number[] = [];

  for (let i = 0; i < numPages; i++) {
    // Opener (pages 0, 1) and final pages prefer clean 1-photo or 2-photo layouts
    if (i === 0 || i === 1 || i === numPages - 1) {
      troughs.push(i);
      continue;
    }
    const pos = i % cycleLength;
    if (pos === 3 || pos === 4) {
      peaks.push(i);
    } else if (pos === 0) {
      troughs.push(i);
    } else {
      bodies.push(i);
    }
  }

  for (const t of troughs) counts[t] = 1;
  for (const p of peaks) if (maxSlot >= 3) counts[p] = 3;

  let currentSum = counts.reduce((a, b) => a + b, 0);
  let needed = numPhotos - currentSum;

  if (needed > 0) {
    if (maxSlot >= 4) {
      for (const p of peaks) {
        if (needed <= 0) break;
        if (counts[p] === 3) {
          counts[p] = 4;
          needed--;
        }
      }
    }
    if (maxSlot >= 3) {
      for (const b of bodies) {
        if (needed <= 0) break;
        if (counts[b] === 2) {
          counts[b] = 3;
          needed--;
        }
      }
    }
    for (const t of troughs) {
      if (needed <= 0) break;
      if (counts[t] === 1) {
        counts[t] = 2;
        needed--;
      }
    }
    let idx = numPages - 1;
    while (needed > 0) {
      if (counts[idx] < maxSlot) {
        counts[idx]++;
        needed--;
      }
      idx = (idx - 1 + numPages) % numPages;
    }
  } else if (needed < 0) {
    let toRemove = -needed;
    for (const p of peaks) {
      if (toRemove <= 0) break;
      if (counts[p] > 2) {
        counts[p]--;
        toRemove--;
      }
    }
    for (const b of bodies) {
      if (toRemove <= 0) break;
      if (counts[b] === 2) {
        counts[b] = 1;
        toRemove--;
      }
    }
    for (let i = 0; i < numPages; i++) {
      if (toRemove <= 0) break;
      if (counts[i] > 1) {
        counts[i]--;
        toRemove--;
      }
    }
  }

  return counts;
}

function assignPhotosToPagesByResolution(
  photos: MagicFillPhoto[],
  slotCounts: number[],
): MagicFillPhoto[][] {
  const pages: MagicFillPhoto[][] = [];
  const pool = [...photos];

  for (let i = 0; i < slotCounts.length; i++) {
    const count = slotCounts[i];
    if (count === 1 && pool.length > 0) {
      // Pick the standout highest-resolution photo from the local timeline window
      const windowSize = Math.min(pool.length, 6);
      const window = pool.slice(0, windowSize);
      let bestIdx = 0;
      let maxScore = -1;
      window.forEach((p, idx) => {
        const score = pixels(p);
        if (score > maxScore) {
          maxScore = score;
          bestIdx = idx;
        }
      });
      const [chosen] = pool.splice(bestIdx, 1);
      pages.push([chosen]);
    } else {
      let pagePhotos = pool.splice(0, count);
      if (pagePhotos.length === 0 && photos.length > 0) {
        pagePhotos = [photos[i % photos.length]];
      }
      pages.push(pagePhotos);
    }
  }

  return pages;
}

/**
 * Fits all photos into targetPages using varied 1, 2, 3, 4 photo layouts
 * arranged in harmonious pacing waves.
 */
function layoutBookPages(
  photos: MagicFillPhoto[],
  targetPages: number,
  maxPages: number,
  pageLayouts: readonly string[],
  layouts: Record<string, LayoutDescription>,
): MagicFillPagePlan[] {
  if (targetPages <= 0) return [];
  const numPages = Math.min(targetPages, maxPages);

  // Determine max slot count available in the layout catalog
  let maxSlot = 1;
  for (const id of pageLayouts) {
    const desc = layouts[id];
    if (desc?.photos?.length && desc.photos.length > maxSlot) {
      maxSlot = desc.photos.length;
    }
  }
  maxSlot = Math.min(maxSlot, MAX_AUTO_SLOTS);

  const slotCounts = planSlotCounts(numPages, photos.length, maxSlot);
  const photoBatches = assignPhotosToPagesByResolution(photos, slotCounts);

  const pages: MagicFillPagePlan[] = [];
  let lastLayoutId: string | undefined;

  for (let i = 0; i < photoBatches.length; i++) {
    const pagePhotos = photoBatches[i];
    const pagePlan = pickBestLayout(pagePhotos, pageLayouts, layouts, lastLayoutId);
    lastLayoutId = pagePlan.layoutId;
    pages.push(pagePlan);
  }

  return pages;
}

function targetContentPages(photoCount: number, current: number, minPages: number, maxPages: number): number {
  if (photoCount <= 0) return Math.max(current, minPages);
  // For small photo counts (<= minPages * 1.5), keep current or minPages (e.g. 24)
  if (photoCount <= minPages * 1.5) {
    return Math.max(current, minPages);
  }
  // For larger photo counts, scale page count by ~2.0 photos/page
  let desired = Math.round(photoCount / 2.0);
  if (desired % 2 !== 0) {
    desired += 1;
  }
  return Math.max(current, Math.max(minPages, Math.min(desired, maxPages)));
}

function extraToFit(neededPages: number, current: number, maxPages: number): number {
  if (neededPages <= current) return 0;
  const capped = Math.min(neededPages, maxPages);
  const raw = capped - current;
  const extra = Math.ceil(raw / PAGES_STEP) * PAGES_STEP;
  return Math.max(0, Math.min(extra, maxPages - current));
}

/**
 * Fits all provided photos into the exact page count of the book,
 * dynamically selecting multi-photo layouts (2, 3, 4 photos) and single-photo
 * layouts.
 */
export function planMagicFill(options: MagicFillOptions): MagicFillPlan | null {
  const prepared = preparePhotos(options.photos, options.poolIds, options.albumOrder);
  if (prepared.length === 0) return null;

  const emptyBack = pickEmptyCoverLayout(options.backLayouts, options.layouts);

  // Cover = largest landscape (or best standout)
  const realSize = prepared.filter((p) => p.hasRealSize);
  const realLandscapes = realSize.filter((p) => photoAspect(p) >= 1.05);
  const anyLandscapes = prepared.filter((p) => photoAspect(p) >= 1.05);
  const coverPool =
    realLandscapes.length > 0
      ? realLandscapes
      : realSize.length > 0
        ? realSize
        : anyLandscapes.length > 0
          ? anyLandscapes
          : prepared;
  const coverPhoto = coverPool.reduce((a, b) => (pixels(b) > pixels(a) ? b : a));
  const coverLayout = pickCoverLayout(coverPhoto, options.frontLayouts, options.layouts);
  const rest = prepared.filter((p) => p.id !== coverPhoto.id);

  const front: MagicFillPagePlan = { layoutId: coverLayout, photoIds: [coverPhoto.id] };
  const back: MagicFillPagePlan = { layoutId: emptyBack, photoIds: [] };

  const minPages = options.minPages;
  const maxPages = Math.max(minPages, options.maxPages);
  const realCurrent = Math.max(0, options.contentPageCount);
  const current = Math.max(realCurrent, minPages);
  
  const contentPhotos = rest.length > 0 ? rest : prepared;
  const targetPages = targetContentPages(contentPhotos.length, current, minPages, maxPages);

  const pages = layoutBookPages(contentPhotos, targetPages, maxPages, options.pageLayouts, options.layouts);
  const extraContentPages = extraToFit(pages.length, realCurrent, maxPages);

  return { front, pages, back, extraContentPages };
}
