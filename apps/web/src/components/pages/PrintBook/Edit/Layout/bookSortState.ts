/**
 * Module-level singleton that BookLayout writes to so the PrintBookView header
 * can read current sort state without needing a React context or prop-drilling.
 *
 * Safe because there is only ever one book editor rendered at a time.
 */
import type { UniqueIdentifier } from "@dnd-kit/core";

export const bookSortState = {
  spreads:       [] as UniqueIdentifier[],
  offsetBefore:  0,
  offsetAfter:   0,
  totalPages:    0,
  exitSort:    (_cb: () => void) => _cb(),
  exitPreview: (_cb: () => void) => _cb(),
};
