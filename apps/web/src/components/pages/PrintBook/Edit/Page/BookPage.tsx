import { useRef, lazy, Suspense } from "react";
import { classNames } from "@hubside/ui";
import { useTranslation } from "react-i18next";
import { useSelector } from "@xstate/react";
import { useMedia } from "react-use";
import { motion, LayoutGroup } from "framer-motion";
import { Layers } from "lucide-react";

import { useBookContext, useBookEditorContext, usePagesCount } from "../Context";
import { useBookEditorUI } from "../BookEditorUIContext";
import { EditorPageLayout } from "../PageLayout/EditorPageLayout";
import { useBookPageContext } from "../Layout/PageContext";
import { matchLayoutMode, useIsLayoutMode } from "../Context/bookEditorMachine.hooks";
import { BookEditorMode } from "../types";
import { pageIndexToPageType } from "../PageLayout/pageIndexToPageType";
import { PhotoControlsDialog } from "../PhotoControls/PhotoControlsDialog";
import styles from "./BookPage.module.css";

export { BookPageContextProvider, useBookPageContext } from "../Layout/PageContext";

// Lazy — BookPage mounts once per page in the book (many instances), each
// with its own BookEditorCropDialog, but only ever one page's own isOpen
// is true at a time ("only this page's dialog mounts, matching v1" — see
// below); it already returns null internally whenever !isOpen, with no
// AnimatePresence exit animation depending on staying mounted, so lifting
// that check out to a conditional render here (instead of always mounting
// and immediately returning null) defers the download — react-easy-crop
// included — until a page's photo is actually sent into crop mode, and
// react-easy-crop's own filmstrip/gesture code has no reason to be part
// of every page's own bundle weight otherwise. All BookPage instances
// share one `lazy()`-cached import (defined once, at module scope), so
// this doesn't refetch per page.
const BookEditorCropDialog = lazy(() =>
  import("../Editor/BookEditorCropDialog").then((m) => ({ default: m.BookEditorCropDialog })),
);

type Props = { className?: string; isActive?: boolean; hideSpine?: boolean };
const FAST = { duration: 0.25 };

export const BookPage = ({ className, isActive = true, hideSpine }: Props) => {
  const { product, shareToken, sharePermission } = useBookContext();
  const { service } = useBookEditorContext();
  // "add_photos" guests may place/remove photos in a slot (a separate click
  // target, see PhotoControls.tsx) but not swap a page's layout — the
  // server rejects a layoutId change for that tier (assertPhotosOnlyDiff),
  // so this keeps the "open layout picker" entry point from even opening.
  const canEditStructure = !shareToken || sharePermission === "edit";
  const pagesCount = usePagesCount();
  const { page, pageIndex, location } = useBookPageContext();
  const isMobile = useMedia("(max-width: 1023px)");
  const { t } = useTranslation("print");
  const { selectedPageIndex, setSelectedPageIndex, activityHighlightedPageIndex } = useBookEditorUI();
  // Sort mode's click is for dragging/reordering, not editing — without this
  // gate, a plain click (or a drag that registers as one) still fired
  // setSelectedPageIndex below, making the corner-bracket "selected"
  // affordance show up on whichever page you clicked while sorting.
  const isSort = useIsLayoutMode(service, BookEditorMode.SORT);

  // Offset placeholder slots are the empty pages adjacent to the covers (the physical
  // paste-down / flyleaf). Their pageIndex falls outside the valid book.pages range:
  // pageIndex < 0 (before the first page) or pageIndex >= book.pages.length (after the last).
  // These are NOT real user pages and must not be layout-editable.
  const isOffsetPage =
    typeof pageIndex === "number" &&
    (pageIndex < 0 || pageIndex >= pagesCount);

  const {
    isLayoutModeEdit,
    isPageBeingEditedDesktop,
    isPageSlotBeingEditedMobile,
    isSlotBeingEditedThisPage,
    isPagePhotoBeingCropped,
    isEditModeActive,
  } = useSelector(service, (state) => {
    const isEditLayoutIdle = state.matches({ [BookEditorMode.EDIT_LAYOUT]: "idle" });
    return {
      isLayoutModeEdit:           matchLayoutMode(state, BookEditorMode.EDIT),
      isPageBeingEditedDesktop:
        !isMobile && isEditLayoutIdle &&
        state.context.editLayout?.pageIndex === pageIndex,
      // Cover editing's own Remove/Replace/Filter/Crop chooser renders
      // inline in CoverEditorScreen's bottom panel instead of this sheet
      // (see its PhotoOptionsPanel) — `editLayout` staying set is the
      // signal EDIT_SLOT was entered from there, so this dialog steps
      // aside rather than stacking a second, redundant options menu on
      // top of it.
      isPageSlotBeingEditedMobile:
        isMobile &&
        !state.context.editLayout &&
        state.context.editSlot?.pageIndex === pageIndex &&
        matchLayoutMode(state, BookEditorMode.EDIT_SLOT),
      // Same condition as isPageSlotBeingEditedMobile but without the
      // isMobile gate — desktop clicks land straight on a slot (crop/
      // options/delete), never going through isPageBeingEditedDesktop's own
      // EDIT_LAYOUT path, so that flag alone missed this as a "selected"
      // page for the corner-bracket affordance below.
      isSlotBeingEditedThisPage:
        !state.context.editLayout &&
        state.context.editSlot?.pageIndex === pageIndex &&
        matchLayoutMode(state, BookEditorMode.EDIT_SLOT),
      // Per-page crop: only this page's crop dialog renders (matches v1 pattern)
      isPagePhotoBeingCropped:
        state.context.cropPhoto?.pageIndex === pageIndex &&
        matchLayoutMode(state, BookEditorMode.CROP_PHOTO),
      isEditModeActive: !isMobile && isEditLayoutIdle,
    };
  });

  const pageType = pageIndexToPageType(pageIndex);
  const productPage = (product as any)[pageType];
  if (!productPage) return null;

  const aspectRatio = `${productPage.size.width} / ${productPage.size.height}`;

  // Drives the corner-bracket "selected" affordance (BookPage.module.css's
  // own .page_beingEdited rules under .location_left/.location_right).
  // selectedPageIndex (BookEditorUIContext, set below on plain click) is the
  // primary signal — a plain click on a photo doesn't reliably enter either
  // xstate mode (its crop/options/delete buttons are local hover state, not
  // a machine transition), so isPageBeingEditedDesktop/isSlotBeingEditedThisPage
  // alone left this never showing for that path. Kept as a fallback anyway
  // for the cases that do go through EDIT_LAYOUT/CROP_PHOTO.
  //
  // !isActive: selectedPageIndex is global editor state — it doesn't know
  // or care that this particular BookPage instance is actually a passive
  // preview/thumbnail (BookCommentsView's own page-by-page comment browser,
  // a Sort-mode drag ghost, ...) rather than the live, interactive page on
  // the main canvas, so without this the brackets could show up there too
  // whenever the preview happens to land on whatever page/cover is
  // currently "selected" back on the canvas underneath.
  // !isMobile: this affordance previews the layout-picker flow entered by
  // tapping a page — mobile's own per-page editor (PageEditorScreen/
  // CoverEditorScreen) opens as its own full-screen flow instead of that
  // in-place preview, so there's nothing here for it to actually preview.
  const isPageSelected =
    isActive && !isMobile && !isSort &&
    (selectedPageIndex === pageIndex ||
      isPageBeingEditedDesktop || isSlotBeingEditedThisPage || isPagePhotoBeingCropped);

  // Scroll-to-and-pulse cue when a book Activity feed's own "Page N" link
  // is clicked (BookEditorUIContext's own doc comment on
  // activityHighlightedPageIndex) — same !isActive rationale as
  // isPageSelected above (a passive preview instance shouldn't pulse just
  // because it happens to render whatever page is globally highlighted).
  // Unlike isPageSelected, shown on mobile and during Sort too — there's no
  // per-mode reason to suppress a one-shot "here it is" cue the way the
  // persistent corner-bracket affordance is.
  const isActivityHighlighted = isActive && activityHighlightedPageIndex === pageIndex;

  return (
    <LayoutGroup>
      {/* Corner brackets (location_left/location_right below) hang partly
          outside the page's own box (see BookPage.module.css) — .page itself
          needs overflow:hidden to clip its photo content, so the brackets
          live on this separate, unclipped outer wrapper instead of as
          .page's own ::before/::after. */}
      <div
        className={classNames(
          styles.pageOuter,
          location && styles[`location_${location}`],
          isPageSelected && styles.page_beingEdited,
          isSort && styles.page_sort,
          isActivityHighlighted && styles.page_activityHighlighted,
        )}
      >
        <div
          className={classNames(
            styles.page, "book-page", className,
            isPageSelected && styles.page_beingEdited,
            isEditModeActive && !isPageBeingEditedDesktop && styles.unselectedPage,
          )}
          onClick={() => {
            if (isSort) return;
            // Offset pages (the blank flyleaf/paste-down slots adjacent to
            // the covers — no page number, never layout-editable, see
            // isOffsetPage's own comment above) aren't real user pages, so
            // they shouldn't pick up the corner-bracket "selected" affordance
            // either.
            if (isOffsetPage) return;
            setSelectedPageIndex(pageIndex);
            if (!isPageBeingEditedDesktop && isEditModeActive && !isOffsetPage && canEditStructure) {
              service.send("EDIT_LAYOUT", { pageIndex, layoutId: page.layout.id });
            }
          }}
        >
          {/* Desktop: small layout-edit button on hover (hidden for offset pages) */}
          {!isMobile && isActive && isLayoutModeEdit && !isOffsetPage && canEditStructure && (
            <button
              className={styles.layoutButton}
              onClick={() => service.send("EDIT_LAYOUT", { pageIndex, layoutId: page.layout.id })}
              title={t("book_editor.page_controls.edit_layout", "Edit layout")}
            >
              <Layers size={16} />
            </button>
          )}

          <motion.div
            transition={FAST}
            style={{ aspectRatio, position: "relative" }}
          >
            {/* Hide layout when a mobile dialog is open for this page */}
            {!isPageSlotBeingEditedMobile && <EditorPageLayout hideSpine={hideSpine} />}
          </motion.div>

          {/* Mobile: invisible full-page tap target — skips straight to the
              full-screen EDIT_LAYOUT flow (CoverEditorScreen for a cover,
              PageEditorScreen for a regular page — see BookSidebar.tsx),
              same as desktop's own click handler above. There's no
              intermediate "preview + Edit layout button" dialog step
              anymore (that used to be PageControlDialog, now removed) for
              either page type. */}
          {isMobile && !isOffsetPage && canEditStructure && (
            <button
              className={styles.editPageMobileButton}
              onClick={() => service.send("EDIT_LAYOUT", { pageIndex, layoutId: page.layout.id })}
            />
          )}
        </div>
      </div>

      {/* Mobile dialogs — only rendered/visible for the tapped page */}
      <PhotoControlsDialog
        isOpen={isPageSlotBeingEditedMobile}
        cancel={() => service.send("CANCEL_EDIT_SLOT_MODE")}
      />
      {/* Per-page crop dialog — only this page's dialog mounts, matching v1 */}
      {isPagePhotoBeingCropped && (
        <Suspense fallback={null}>
          <BookEditorCropDialog
            isOpen={isPagePhotoBeingCropped}
            cancel={() => service.send("CANCEL_CROP_PHOTO_MODE")}
          />
        </Suspense>
      )}
    </LayoutGroup>
  );
};
