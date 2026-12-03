import { useState, useEffect, useId } from "react";
import { classNames } from "@hubside/ui";

import styles from "./SectionLoader.module.css";

type Props = {
  className?: string;
  /** Absolutely fills (and covers) its nearest positioned ancestor, same as
   * Loader's own `expanded` — use for a full page/section block, not inline
   * text. */
  expanded?: boolean;
  /** Skips the 250ms debounce below. That debounce exists to avoid a flash
   * over content that's already on screen — but when this loader IS the
   * entire screen (a route just navigated to a page with nothing to show
   * until its data arrives, e.g. the print flow entry points reached from
   * DraftOrdersPage), withholding it for 250ms just leaves a blank
   * background instead, which reads as a hang rather than "loading". */
  immediate?: boolean;
};

/**
 * Design System: "HikayaBook Section Loader" (design/Design System/app/
 * HikayaBook Section Loader.html) — the animated icon badge (ring spinner +
 * cross-fading icon set) only, ported from that file's own
 * section-loader.css. Deliberately drops that design's own label text,
 * bouncing-dot row, and "HikayaBook." brand mark (hb-sload__lbl/
 * hb-sload__bar/hb-sload__brand) — this is meant to sit inside whatever
 * container is already communicating what's loading (a page header, a card
 * title), not repeat it.
 *
 * For a full page/section replacing its previous content while data loads —
 * plain Loader (small circular spinner) is still what belongs inline in a
 * button or other tight space.
 */
export const SectionLoader = ({ className, expanded, immediate }: Props) => {
  const [isVisible, setIsVisible] = useState(!!immediate);
  // Uniques the <clipPath> id used by icon B below — a plain hardcoded id
  // would collide if two SectionLoaders ever render at once (this is a
  // broadly-reused atom, not a one-per-page singleton), silently breaking
  // whichever one's clip-path got shadowed by the other's same id.
  const clipId = useId();

  // Same "don't show for <250ms" debounce as Loader — most section loads
  // resolve fast enough that flashing this in and immediately back out
  // would read as more distracting than just not showing it at all.
  // Skipped entirely when `immediate` (see its own doc comment above).
  useEffect(() => {
    if (immediate) return;
    const timeout = setTimeout(() => setIsVisible(true), 250);
    return () => clearTimeout(timeout);
  }, [immediate]);

  return (
    <div
      className={classNames(
        styles.root,
        expanded && styles.expanded,
        isVisible && styles.visible,
        className,
      )}
      role="progressbar"
      aria-busy="true"
      aria-live="polite"
    >
      <div className={styles.badge}>
        {/* A framed landscape photo, its own printed border. */}
        <svg className={classNames(styles.icon, styles.iconA)} viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2.5" y="2.5" width="19" height="19" fill="#fff" stroke="currentColor" strokeWidth="1.6" />
          <rect x="4.1" y="4.1" width="15.8" height="15.8" fill="var(--gb-pastel-blue)" />
          <path
            d="M4.1 16.2l4.2-4a1.5 1.5 0 0 1 2.1 0l4.1 4.1 1.5-1.5a1.5 1.5 0 0 1 2.1 0l2 2"
            fill="var(--gb-green-500)"
            stroke="none"
          />
          <circle cx="15.5" cy="7.5" r="1.2" fill="var(--gb-pastel-yellow)" stroke="none" />
        </svg>
        {/* A photo book, spine on the right, its own photo peeking through
            the cover's own cutout window (clipped to that window's own
            rect — clipId keeps this unique per instance, see its own
            comment above). */}
        <svg className={classNames(styles.icon, styles.iconB)} viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <defs>
            <clipPath id={clipId}>
              <rect x="5.5" y="4.3" width="9.4" height="16.1" />
            </clipPath>
          </defs>
          <rect x="17.3" y="2.3" width="2.2" height="19.4" fill="#fff" stroke="currentColor" strokeWidth="1.3" />
          <rect x="3" y="1.3" width="15.3" height="21.4" fill="var(--gb-pastel-blue)" stroke="currentColor" strokeWidth="1.6" />
          <rect x="4.6" y="3.4" width="11.2" height="17.9" fill="#fff" stroke="currentColor" strokeWidth="1.3" />
          <rect x="5.5" y="4.3" width="9.4" height="16.1" fill="var(--gb-pastel-mint)" />
          <g clipPath={`url(#${clipId})`}>
            <path
              d="M5.5 17.4l2.8-2.6a1.5 1.5 0 0 1 2.1 0l2.7 2.8 1.3-1.3a1.5 1.5 0 0 1 2.1 0l.9.9"
              fill="var(--gb-green-500)"
              stroke="none"
            />
          </g>
          <circle cx="7.9" cy="7.4" r="1.1" fill="var(--gb-pastel-yellow)" stroke="none" />
        </svg>
        {/* A square framed landscape photo. */}
        <svg className={classNames(styles.icon, styles.iconC)} viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="2.5" width="18" height="19" fill="#fff" stroke="currentColor" strokeWidth="1.6" />
          <rect x="4.8" y="4.3" width="14.4" height="13" fill="var(--gb-pastel-mint)" />
          <path
            d="M4.8 13.8l3.6-3.4a1.5 1.5 0 0 1 2.1 0l3.9 3.9 1.3-1.3a1.5 1.5 0 0 1 2.1 0l1.4 1.4"
            fill="var(--gb-green-500)"
            stroke="none"
          />
          <circle cx="14.5" cy="7.4" r="1.2" fill="var(--gb-pastel-yellow)" stroke="none" />
        </svg>
      </div>
    </div>
  );
};
