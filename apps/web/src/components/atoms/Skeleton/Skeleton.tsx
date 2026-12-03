import type { CSSProperties } from "react";
import { classNames } from "@hubside/ui";

import styles from "./Skeleton.module.css";

type Props = {
  /** Defaults to 100% (fills its container width) — set explicitly for a
   * short line (e.g. a name) vs. a full-width block (e.g. a card). */
  width?: string | number;
  /** Defaults to 1em, matching a line of text at the surrounding font-size —
   * pass a pixel height for a block (photo tile, avatar, etc.). */
  height?: string | number;
  borderRadius?: string | number;
  /** Round avatar/icon placeholder — sets border-radius to 50% and requires
   * width/height be set to get an actual circle. */
  circle?: boolean;
  className?: string;
  style?: CSSProperties;
};

/**
 * Shimmering placeholder block for skeleton screens — used in place of a
 * page's real content while its data is still loading, so a route that
 * hasn't been visited yet (no cached data) doesn't have to render a blank
 * page (or block-loader) for the length of its first API round-trip. See
 * each page's own *Skeleton.tsx for composed, page-shaped layouts built out
 * of these.
 */
export const Skeleton = ({ width = "100%", height = "1em", borderRadius, circle, className, style }: Props) => (
  <span
    aria-hidden="true"
    className={classNames(styles.root, className)}
    style={{
      width,
      height,
      borderRadius: circle ? "50%" : borderRadius,
      ...style,
    }}
  />
);
