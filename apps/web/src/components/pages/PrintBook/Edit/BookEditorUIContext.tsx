import { createContext, useContext } from "react";
import type { PageIndex, SlotInfo } from "./types";

type BookEditorUIContextType = {
  openComments: () => void;
  /** Total comment count across every page, for the "Comments" icon badge
   * — desktop header, mobile Options sheet (BookEditorToolbar), and the
   * locked-preview floating button (Spreads.tsx's PreviewCommentsButton)
   * all read this instead of each running their own count query.
   * PrintBookView resolves it from either the pro's own authenticated
   * count endpoint or (for a share-link guest, who has no account for
   * that) books.getSharedComments' own length — both sides see the
   * badge. 0/undefined render no badge. */
  commentCount: number | undefined;
  openShare: () => void;
  /** Opens PrintBookView's own ProjectActivityModal — the mobile Options
   * sheet's own Activity row (BookEditorToolbar), same pattern as
   * openComments/openShare above. Desktop shows its own header button
   * instead and never reads this. */
  openActivity: () => void;
  /** Guest-activity count, for the mobile Options sheet's own Activity row
   * badge — same query PrintBookView's desktop header button badge reads,
   * see its own comment there. Owner-only (undefined for a share-link
   * guest, who never sees this row at all — see BookEditorToolbar's own
   * !shareToken gate). */
  activityCount: number | undefined;
  /** The page whose corner-bracket "selected" affordance (BookPage's own
   * .page_beingEdited under .location_left/.location_right) should show.
   * Set on a plain click (BookPage.tsx) — kept separate from the
   * EDIT_LAYOUT/EDIT_SLOT xstate modes because a simple click on a photo
   * doesn't reliably enter either of those (the crop/options/delete
   * buttons that appear on a slot are driven by local hover state, not a
   * machine transition), so relying on the machine left this affordance
   * never showing for that path. */
  selectedPageIndex: PageIndex | null;
  setSelectedPageIndex: (pageIndex: PageIndex | null) => void;
  /** The specific slot whose delete-this-slot affordance (border + close
   * button, PrintBookPhoto.tsx) should show. Same rationale as
   * selectedPageIndex above — a plain click on a slot doesn't reliably land
   * in an xstate mode that already tracks "this slot", so this is its own,
   * always-available signal. Distinct from removePhoto/onRemoveClick
   * (PhotoControls.tsx), which only clears the photo but keeps the slot —
   * this removes the slot itself, shrinking the page's layout by one. */
  selectedSlot: SlotInfo | null;
  setSelectedSlot: (slot: SlotInfo | null) => void;
  /** Opens DeletePagesOverlay — desktop's own Delete toolbar button calls
   * this with no argument (nothing pre-selected); the mobile per-page
   * editor's "More options" → Delete calls it with that (numeric, content-
   * page-only — covers can't be deleted) page index so the overlay opens
   * with it already checked (see DeletePagesOverlay's own initialSelected
   * prop) — the user still has to pick one more page themselves (pages
   * delete in pairs), same validation as today. */
  openDelete: (pageIndex?: number) => void;
  /** Mobile per-page editor's "More options" → Move — enters Sort/Move
   * mode (same screen as the toolbar's own Reorder button) with this
   * (numeric, content-page-only — covers can't be reordered) page index
   * highlighted (see highlightedPageIndex below) so it's easy to spot
   * while scrolling to its new position. */
  openMove: (pageIndex: number) => void;
  /** The page `openMove` was called with, if any — Spreads.tsx's own
   * Sort-mode cell rendering reads this to add a highlight to whichever
   * spread currently contains it. Cleared on leaving Sort mode (see
   * PrintBookView's handleCancelSort/handleConfirmSort). */
  highlightedPageIndex: number | null;
  /** True while DeletePagesOverlay is open OR mid hand-off back to Sort
   * mode (Delete's exit animation still playing, real SORT dispatch
   * deferred until it finishes — see PrintBookView's handleMoveTab). Lets
   * BookEditorToolbar keep itself hidden through that hand-off window
   * instead of briefly un-hiding once Delete unmounts but before `isSort`
   * has caught up (see BookEditorToolbar's hideToolbar). */
  isReorderScreenOpen: boolean;
  /** True while DeletePagesOverlay is open (or animating open/closed) —
   * lets Spreads.tsx hide each live page's own wrapper (visibility, not
   * unmount) while its shared-layoutId counterpart in DeletePagesOverlay's
   * grid is what's visible, so the fly-in/out transition doesn't show both
   * at once. See Spreads.tsx's SpreadPage. */
  isDeleteOpen: boolean;
  /** The page to pulse-highlight after jumping here from a book Activity
   * feed row's own "Page N" link (ProjectActivityModal's onOpenPage →
   * PrintBookView's highlightPage) — same "scroll + brief pulse" cue as the
   * print editor's own highlightPhoto, but read by BookPage.tsx (its own
   * .page_activityHighlighted) instead of a DOM query-selector, since a
   * book page has no per-photo id the way a print card does. Cleared by
   * its own timeout (see highlightPage), not on next interaction — a one-
   * shot cue, not a sticky selection state (kept separate from
   * selectedPageIndex above for that reason). */
  activityHighlightedPageIndex: PageIndex | null;
};

const BookEditorUIContext = createContext<BookEditorUIContextType | null>(null);

/** Lets deeply-nested components (BookEditorToolbar's "Options" sheet) open
 * PrintBookView's own comments panel / share modal without threading their
 * setters down through Content/BookEditor as props. */
export const BookEditorUIProvider = BookEditorUIContext.Provider;

export function useBookEditorUI() {
  const ctx = useContext(BookEditorUIContext);
  if (!ctx) {
    throw new Error("useBookEditorUI must be used within BookEditorUIProvider");
  }
  return ctx;
}
