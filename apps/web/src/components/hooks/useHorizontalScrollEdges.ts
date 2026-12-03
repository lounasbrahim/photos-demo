import { useEffect, useRef, useState } from "react";

/**
 * Tracks whether a horizontally-scrollable element (attach the returned
 * `ref` to it) has more content to scroll to on the left/right — drives
 * the edge fades and prev/next arrows shared across the app's horizontal
 * carousels (PrintUnitProductEditDialog's own format-picker carousel
 * originally shipped this pattern first).
 *
 * The internal effect has no dependency array on purpose — it re-attaches
 * to whatever `ref.current` currently is after *every* render, rather
 * than once on mount. A carousel can mount into the DOM well after this
 * hook itself first runs (behind a still-closed dialog, an inactive tab,
 * a step that isn't showing yet), and an effect keyed to specific props
 * needs the caller to remember every one of them that could cause that —
 * easy to miss (this exact hook's own first version shipped with a wheel-
 * scroll bug from precisely that gap: an effect on `[step]` alone never
 * re-ran when `isOpen` was what actually changed). Re-running unconditionally
 * sidesteps having to enumerate those dependencies at all.
 */
export function useHorizontalScrollEdges<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      setCanScrollLeft(el.scrollLeft > 1);
      setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 1);
    };
    update();

    el.addEventListener("scroll", update, { passive: true });
    // Content can resize without ever firing a scroll event (a filter/
    // format list re-populating, images loading in, a tab switch changing
    // how many cards fit) — keeps the edges correct for that too, not
    // just actual scrolling.
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(el);

    return () => {
      el.removeEventListener("scroll", update);
      resizeObserver.disconnect();
    };
  });

  return { ref, canScrollLeft, canScrollRight };
}
