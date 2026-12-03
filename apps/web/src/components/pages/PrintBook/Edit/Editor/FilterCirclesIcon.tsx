type Props = {
  size?: number;
  className?: string;
};

/**
 * No lucide-react icon matches the "3 overlapping circles" filters glyph
 * (closest candidates — Blend, CirclePile, Bubbles — are 2 circles, a
 * scattered 6-dot cluster, and mismatched-size bubbles respectively), so
 * this is a small hand-drawn stand-in kept visually consistent with
 * lucide's own icon conventions (24x24 viewBox, 2px stroke, round caps).
 * Duplicated from PrintUnit/Editor's own copy rather than cross-imported —
 * same "small self-contained thing, not a cross-feature dependency" call
 * already made for printUnitFilters.ts/photoFilters.module.css.
 */
export const FilterCirclesIcon = ({ size = 16, className }: Props) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="8" r="6" />
    <circle cx="8" cy="15" r="6" />
    <circle cx="16" cy="15" r="6" />
  </svg>
);
