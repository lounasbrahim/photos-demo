import styles from "./ScrollFadeEdges.module.css";

type Props = {
  /** From useHorizontalScrollEdges (components/hooks) — the fade only
   * shows on a side that actually still has content to scroll to. */
  canScrollLeft: boolean;
  canScrollRight: boolean;
  /** The carousel's own background colour (any valid CSS color) — the
   * fade blends *into* that colour, so it has to match or it reads as a
   * visible seam rather than a soft edge. Defaults to the app's own
   * white surface token. */
  color?: string;
};

/**
 * Two edge fades for a horizontal carousel — render as a sibling of the
 * scrollable element, inside a `position: relative` ancestor (the fades
 * themselves are `position: absolute`, pinned to that ancestor's own
 * edges). Pairs with useHorizontalScrollEdges, which supplies the
 * canScrollLeft/canScrollRight props and the `ref` to attach to the
 * scrollable element itself:
 *
 *   const { ref, canScrollLeft, canScrollRight } = useHorizontalScrollEdges<HTMLDivElement>();
 *   <div style={{ position: "relative" }}>
 *     <div ref={ref} className={styles.myCarousel}>...cards...</div>
 *     <ScrollFadeEdges canScrollLeft={canScrollLeft} canScrollRight={canScrollRight} color="var(--gb-cream)" />
 *   </div>
 *
 * A card cut off flush against the carousel's own edge otherwise reads as
 * a broken/clipped layout rather than an intentional "scroll for more" —
 * first introduced for PrintUnitProductEditDialog's own format picker,
 * then generalized here for every other horizontal carousel in the app.
 */
export const ScrollFadeEdges = ({ canScrollLeft, canScrollRight, color = "var(--gb-white)" }: Props) => (
  <>
    {canScrollLeft && (
      <div
        className={styles.fadeLeft}
        style={{ background: `linear-gradient(to right, ${color}, transparent)` }}
        aria-hidden
      />
    )}
    {canScrollRight && (
      <div
        className={styles.fadeRight}
        style={{ background: `linear-gradient(to left, ${color}, transparent)` }}
        aria-hidden
      />
    )}
  </>
);
