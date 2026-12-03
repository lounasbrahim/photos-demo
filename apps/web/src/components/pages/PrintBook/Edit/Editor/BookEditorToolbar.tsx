import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { classNames } from "@hubside/ui";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, Layers, MoreHorizontal, MessageCircleHeart, Share2, X, BookOpen, ArrowUpDown, Trash2, AlertTriangle, History } from "lucide-react";
import { useBookContext, useBookEditorContext, useBookData, useBookActions } from "../Context";
import { useBookEditorUI } from "../BookEditorUIContext";
import { BookEditorMode } from "../types";
import { useIsLayoutMode } from "../Context/bookEditorMachine.hooks";
import styles from "./BookEditor.module.css";

export const BookEditorToolbar = () => {
  const { book } = useBookData();
  const { emptyBook, clearPage, fillBook } = useBookActions();
  const { service } = useBookEditorContext();
  const { bookModel, shareToken, sharePermission, shareCanComment } = useBookContext() as any;
  // An "add_photos" guest may add/remove/place photos but not restructure
  // the book — the server rejects Fill/Clear/Sort/Delete for that tier
  // anyway (assertPhotosOnlyDiff / edit-only *ByShare routes), hiding them
  // here just avoids a guest losing pending photo edits to a rejected
  // batched save (see BooksService.updateAllPagesByShare).
  const canEditStructure = !shareToken || sharePermission === "edit";
  const isMobile = useMedia("(max-width: 1023px)");
  const { t } = useTranslation("print");
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [showOptionsSheet, setShowOptionsSheet] = useState(false);
  // Desktop only — mobile's Delete lives inside the Move/Delete reorder
  // screen instead, which shows a banner rather than pre-blocking (see
  // DeletePagesOverlay's minPagesBanner).
  const [showMinPagesModal, setShowMinPagesModal] = useState(false);
  const { openComments, commentCount, openShare, openActivity, activityCount, openDelete, isReorderScreenOpen, selectedPageIndex } = useBookEditorUI();

  const minPages = bookModel.product.minPages ?? 24;

  // Mobile: enters the reorder screen straight into its "Move" (drag) tab
  // — the "Delete" tab lives inside that same screen too (see
  // PrintBookView's reorderTabs), reached from there instead of a toolbar
  // choice. Desktop keeps Sort/Delete as independent toolbar buttons, no
  // shared tab system — same as before that mobile redesign.
  const openSort = () => service.send(isMobile ? "SORT_NO_TRANSITION" : "SORT");

  const handleDesktopDelete = () => {
    if (book.pages.length <= minPages) {
      setShowMinPagesModal(true);
    } else {
      openDelete();
    }
  };

  const isBookFilled =
    book.frontCoverPage.photos.length > 0 ||
    book.pages.some((p) => p.photos.length > 0);

  // All hooks called before any early return
  const [isSort, isPreview, isEditPage, isEditLayout, isEditSlot, isCrop, isFilter] = useIsLayoutMode(service, [
    BookEditorMode.SORT,
    BookEditorMode.PREVIEW,
    BookEditorMode.EDIT_PAGE,
    BookEditorMode.EDIT_LAYOUT,
    BookEditorMode.EDIT_SLOT,
    BookEditorMode.CROP_PHOTO,
    BookEditorMode.ADD_FILTER,
  ]);

  const fillClearItem = canEditStructure
    ? isBookFilled
      ? {
          label: t("book_step_selection.toolbar.empty_short", "Clear"),
          icon: <Layers size={18} />,
          onClick: () => setConfirmEmpty(true),
        }
      : {
          label: t("book_step_selection.toolbar.fill_short", "Auto-fill"),
          icon: <Layers size={18} />,
          onClick: () => fillBook(),
        }
    : null;

  // Early return AFTER all hooks — sort/preview provide their own navigation.
  // isReorderScreenOpen covers the Delete→Move hand-off window where isSort
  // is momentarily still false (see BookEditorUIContext).
  const hideToolbar =
    isSort || isPreview || isEditPage || isEditLayout || isEditSlot || isCrop || isFilter || isReorderScreenOpen;

  return (
    <>
      <div className={styles.toolbarWrapper}>
        <AnimatePresence>
          {!hideToolbar && (
            <motion.div
              key="toolbar"
              // `y: "100%"` alone only covers the bar's own height — on
              // desktop .toolbarWrapper sits at `bottom: 16px`, not flush
              // with the viewport edge, so that translate left a 16px-tall
              // sliver of the bar's (rounded, shadowed) top edge still
              // inside the viewport once "fully" hidden. The extra 24px
              // clears that gap with room to spare; it's a no-op on mobile
              // (bottom: 0) since it's already well past the fold there.
              initial={{ y: "calc(100% + 24px)", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "calc(100% + 24px)", opacity: 0.95 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              className={styles.toolbar}
              aria-label={t("book_step_selection.toolbar.label", "Toolbar")}
            >
              {fillClearItem && (
                <button className={styles.toolbarItem} onClick={fillClearItem.onClick}>
                  {fillClearItem.icon}
                  <span className={styles.toolbarLabel}>{fillClearItem.label}</span>
                </button>
              )}

              {canEditStructure && (
                isMobile ? (
                  // Sort + Delete merged into one "Reorder" entry (open-book
                  // icon) that opens the reorder screen directly, where a
                  // Move/Delete tab bar switches between the two (see
                  // PrintBookView.tsx's reorderTabs).
                  <button type="button" className={styles.toolbarItem} onClick={openSort}>
                    <BookOpen size={18} />
                    <span className={styles.toolbarLabel}>
                      {t("book_step_selection.toolbar.reorder_short", "Reorder")}
                    </span>
                  </button>
                ) : (
                  <>
                    <button type="button" className={styles.toolbarItem} onClick={openSort}>
                      <ArrowUpDown size={18} />
                      <span className={styles.toolbarLabel}>
                        {t("book_step_selection.toolbar.sort_short", "Sort")}
                      </span>
                    </button>
                    <button type="button" className={styles.toolbarItem} onClick={handleDesktopDelete}>
                      <Trash2 size={18} />
                      <span className={styles.toolbarLabel}>
                        {t("book_step_selection.toolbar.delete_short", "Delete")}
                      </span>
                    </button>
                  </>
                )
              )}

              <button
                type="button"
                className={styles.toolbarItem}
                onClick={() => service.send("PREVIEW", { initialSpread: 0 })}
              >
                <Eye size={18} />
                <span className={styles.toolbarLabel}>
                  {t("book_step_selection.toolbar.preview_short", "Preview")}
                </span>
              </button>

              {/* Options (Share/Comments) is a mobile-only toolbar entry —
                  desktop shows both as their own header buttons instead (see
                  PrintBookView), same as before this mobile redesign.
                  Available to a share-link guest too (the sheet itself
                  hides just the Share item for them below) — this used to
                  be gated behind !shareToken outright, which left guests
                  with literally no way to reach Comments on mobile. Hidden
                  entirely, though, for a guest whose share has comments
                  turned off (shareCanComment === false) — Share is already
                  always hidden for a shareToken session (see below), so
                  Comments being hidden too would otherwise leave this
                  button opening a genuinely empty sheet. */}
              {isMobile && !(shareToken && shareCanComment === false) && (
                <>
                  <span className={styles.toolbarDivider} aria-hidden />
                  <button
                    type="button"
                    className={styles.toolbarItem}
                    onClick={() => setShowOptionsSheet(true)}
                  >
                    <span className={styles.toolbarIconWrap}>
                      <MoreHorizontal size={18} />
                      {/* Same signal as the sheet's own Comments row badge
                          (optionsSheetItemBadge below) — so there's
                          already something to notice before even opening
                          it, not just once inside. */}
                      {!!commentCount && (
                        <span className={styles.toolbarItemBadge}>
                          {commentCount > 99 ? "99+" : commentCount}
                        </span>
                      )}
                    </span>
                    <span className={styles.toolbarLabel}>
                      {t("book_step_selection.toolbar.options_short", "Options")}
                    </span>
                  </button>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {showOptionsSheet && (
          <>
            <motion.div
              key="options-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className={styles.optionsSheetOverlay}
              onClick={() => setShowOptionsSheet(false)}
              aria-hidden
            />
            <motion.div
              key="options-sheet"
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.95 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 60 || info.velocity.y > 200) {
                  setShowOptionsSheet(false);
                }
              }}
              className={styles.optionsSheet}
              role="dialog"
              aria-modal="true"
            >
              <div className={styles.optionsSheetHandle} />
              <div className={styles.optionsSheetHeader}>
                <span className={styles.optionsSheetTitle}>
                  {t("book_step_selection.toolbar.options_title", "Options")}
                </span>
                <button
                  type="button"
                  className={styles.optionsSheetClose}
                  onClick={() => setShowOptionsSheet(false)}
                  aria-label={t("common:close", "Close")}
                >
                  <X size={18} />
                </button>
              </div>
              <div className={styles.optionsSheetDivider} />
              {/* Guarded the same way as the "..." trigger itself (see its
                  own doc) — belt and suspenders for the sheet having
                  already been open when shareCanComment resolved to false. */}
              {!(shareToken && shareCanComment === false) && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowOptionsSheet(false);
                    openComments();
                  }}
                >
                  <MessageCircleHeart size={19} strokeWidth={2} />
                  {t("book_step_selection.toolbar.options_comments", "Comments & Likes")}
                  {!!commentCount && (
                    <span className={styles.optionsSheetItemBadge}>
                      {commentCount > 99 ? "99+" : commentCount}
                    </span>
                  )}
                </button>
              )}
              {/* Owner only — orders.getActivity (ProjectActivityModal's own
                  query) is a protectedProcedure, no share-link guest can
                  call it. Same button/badge recipe as Comments above, and
                  as PrintUnitEditorPage's own identical mobile Options row. */}
              {!shareToken && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowOptionsSheet(false);
                    openActivity();
                  }}
                >
                  <History size={19} strokeWidth={2} />
                  {t("book_step_selection.toolbar.options_activity", "Activity")}
                  {!!activityCount && (
                    <span className={styles.optionsSheetItemBadge}>
                      {activityCount > 99 ? "99+" : activityCount}
                    </span>
                  )}
                </button>
              )}
              {/* Re-sharing a share link makes no sense from inside that
                  same shared session — matches PrintBookView's own header,
                  where Share stays !shareToken-gated while Comments
                  doesn't. */}
              {!shareToken && (
                <button
                  type="button"
                  className={styles.optionsSheetItem}
                  onClick={() => {
                    setShowOptionsSheet(false);
                    openShare();
                  }}
                >
                  <Share2 size={19} strokeWidth={2} />
                  {t("book_step_selection.toolbar.options_share", "Share")}
                </button>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Mobile always clears the whole book here (never a per-page choice
          — see the doc comment below), so it gets the same drag-to-dismiss
          bottom sheet as the Options sheet above instead of desktop's
          centred modal, which still needs that modal's own 3-way choice
          (selected page / all pages / cancel) when a page is selected. */}
      {!hideToolbar && isMobile ? (
        <AnimatePresence>
          {confirmEmpty && (
            <>
              <motion.div
                key="confirm-empty-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25, ease: "easeInOut" }}
                className={styles.optionsSheetOverlay}
                onClick={() => setConfirmEmpty(false)}
                aria-hidden
              />
              <motion.div
                key="confirm-empty-sheet"
                initial={{ y: "100%", opacity: 0.95 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "100%", opacity: 0.95 }}
                transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
                drag="y"
                dragConstraints={{ top: 0 }}
                dragElastic={{ top: 0, bottom: 0.5 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 60 || info.velocity.y > 200) setConfirmEmpty(false);
                }}
                className={styles.optionsSheet}
                role="dialog"
                aria-modal="true"
              >
                <div className={styles.optionsSheetHandle} />
                <div className={styles.warningModalHeader}>
                  <h2 className={styles.warningModalTitle}>
                    {t("book_step_selection.toolbar.empty_confirm_title_all", "Clear the whole book?")}
                  </h2>
                  <button
                    className={styles.warningModalClose}
                    onClick={() => setConfirmEmpty(false)}
                    aria-label={t("common:close", "Close")}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className={styles.optionsSheetDivider} />
                <div className={styles.warningModalBody}>
                  <p className={styles.warningModalSub}>
                    {t(
                      "book_step_selection.toolbar.empty_confirm",
                      "This removes every photo and text from the whole book. This can't be undone.",
                    )}
                  </p>
                  <div className={styles.warningModalActions}>
                    <button
                      className={styles.warningModalOk}
                      onClick={() => {
                        emptyBook();
                        setConfirmEmpty(false);
                      }}
                    >
                      {t("book_step_selection.toolbar.empty_short", "Clear")}
                    </button>
                    <button
                      className={styles.warningModalCancel}
                      onClick={() => setConfirmEmpty(false)}
                    >
                      {t("common:cancel", "Cancel")}
                    </button>
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      ) : (
        !hideToolbar &&
        confirmEmpty && (
          <div className={styles.confirmOverlay}>
            <div className={styles.warningModal} role="dialog" aria-modal="true">
              <div className={styles.warningModalHeader}>
                <div className={styles.warningModalHeaderLeft}>
                  <div className={styles.warningIcon}>
                    <AlertTriangle size={18} strokeWidth={2.5} />
                  </div>
                  <h2 className={styles.warningModalTitle}>
                    {selectedPageIndex != null
                      ? t("book_step_selection.toolbar.empty_confirm_title", "Clear this page?")
                      : t("book_step_selection.toolbar.empty_confirm_title_all", "Clear the whole book?")}
                  </h2>
                </div>
                <button
                  className={styles.warningModalClose}
                  onClick={() => setConfirmEmpty(false)}
                  aria-label={t("common:close", "Close")}
                >
                  <X size={18} />
                </button>
              </div>
              <div className={styles.warningModalBody}>
                <p className={styles.warningModalSub}>
                  {selectedPageIndex != null
                    ? t(
                        "book_step_selection.toolbar.empty_confirm_choice",
                        "Clear just the selected page, or every page in the book?",
                      )
                    : t(
                        "book_step_selection.toolbar.empty_confirm",
                        "This removes every photo and text from the whole book. This can't be undone.",
                      )}
                </p>
                <div className={styles.warningModalActions}>
                  {selectedPageIndex != null ? (
                    <>
                      <button
                        className={classNames(styles.warningModalOk, styles.warningModalOk_soft)}
                        onClick={() => {
                          clearPage(selectedPageIndex);
                          setConfirmEmpty(false);
                        }}
                      >
                        {t("book_step_selection.toolbar.empty_this_page", "Selected page")}
                      </button>
                      <button
                        className={styles.warningModalOk}
                        onClick={() => {
                          emptyBook();
                          setConfirmEmpty(false);
                        }}
                      >
                        {t("book_step_selection.toolbar.empty_all_pages", "All pages")}
                      </button>
                      <button
                        className={styles.warningModalCancel}
                        onClick={() => setConfirmEmpty(false)}
                      >
                        {t("common:cancel", "Cancel")}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className={styles.warningModalOk}
                        onClick={() => {
                          emptyBook();
                          setConfirmEmpty(false);
                        }}
                      >
                        {t("book_step_selection.toolbar.empty_short", "Clear")}
                      </button>
                      <button
                        className={styles.warningModalCancel}
                        onClick={() => setConfirmEmpty(false)}
                      >
                        {t("common:cancel", "Cancel")}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      )}

      {!hideToolbar && showMinPagesModal && (
        <div className={styles.confirmOverlay}>
          <div className={styles.warningModal} role="dialog" aria-modal="true">
            <div className={styles.warningModalHeader}>
              <div className={styles.warningIcon}>
                <AlertTriangle size={18} strokeWidth={2.5} />
              </div>
            </div>
            <div className={styles.warningModalBody}>
              <h2 className={styles.warningModalTitle}>
                {t(
                  "book_editor.delete_pages.blocked_title",
                  "Vous ne pouvez pas supprimer des pages",
                )}
              </h2>
              <p className={styles.warningModalSub}>
                {t(
                  "book_editor.delete_pages.blocked_body",
                  "Cet album compte {{min}} pages, soit le minimum requis. Aucune page ne peut être supprimée.",
                  { min: minPages },
                )}
              </p>
              <button
                className={styles.warningModalOk}
                onClick={() => setShowMinPagesModal(false)}
              >
                {t("common:ok", "OK")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
