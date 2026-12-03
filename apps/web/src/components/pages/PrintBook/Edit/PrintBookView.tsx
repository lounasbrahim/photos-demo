import * as React from "react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { classNames } from "@hubside/ui";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Check, CircleAlert, X, AlertTriangle, Share2, Save, Lock, MessageCircleHeart, ArrowUp, History } from "lucide-react";
import { useMedia } from "react-use";
import { useSelector } from "@xstate/react";
import { AnimatePresence, LayoutGroup } from "framer-motion";

import { useBookEditorContext, useBookContext } from "./Context";
import { useBookData, useBookStatus, useBookActions } from "./Context/BookManagerContext";
import { BookEditor } from "./Editor/BookEditor";
import { BookSidebar } from "./Sidebar/BookSidebar";
import { BookCommentsPanel } from "./BookCommentsPanel";
import { SharedBookCommentsPanel } from "./SharedBookCommentsPanel";
import { BookEditorUIProvider } from "./BookEditorUIContext";
import { PhotoSelectionModal, ShareBookModal, ProjectActivityModal } from "@/components/molecules";
import { FillModeModal } from "./FillModeModal";
import { Loader, Toast } from "@/components/atoms";
import { ProductSummaryBar } from "./PaperFinish/ProductSummaryBar";
import { PaperFinishDialog } from "./PaperFinish/PaperFinishDialog";
import { DeletePagesOverlay } from "./Layout/DeletePagesOverlay";
import { BookEditorMode } from "./types";
import type { PageIndex, SlotInfo } from "./types";
import styles from "./PrintBook.module.css";
import { useIsLayoutMode, useLayoutMode } from "./Context/bookEditorMachine.hooks";
import { bookSortState } from "./Layout/bookSortState";
import {
  getPhotoResolutionLevel,
  getEffectivePhotoDimensions,
  DEFAULT_PAPER_FINISH,
  type PaperFinish,
} from "@/locales/lib/bookCommons";
import { bookPageDomId } from "./Layout/Spreads.hooks";
import { usePrintBookEditorBackUrl } from "@/locales/lib/printFlowBack";
import { trpc } from "@/locales/lib/trpc";
import {
  useBookRecordQuery,
  useBookPageMutations,
  useBookOrderStatus,
} from "../hooks/useBookEditorApi";

type LowResPage = { label: string; targetId: string };

const useLowResPages = () => {
  const { bookModel, photosById } = useBookContext();
  const { book } = useBookData();
  return useMemo(() => {
    const affectedPages: LowResPage[] = [];

    const checkPage = (page: typeof book.frontCoverPage, label: string, targetId: string) => {
      const layout = bookModel.getLayoutDescription(page.layout.id);
      for (const [i, photoDesc] of (layout.photos ?? []).entries()) {
        const pagePhoto = page.photos?.[i];
        if (!pagePhoto?.photoId) continue;
        const photo = photosById[pagePhoto.photoId];
        if (!photo?.metadata?.width || !photo?.metadata?.height) continue;
        const effective = getEffectivePhotoDimensions(photo.metadata.width, photo.metadata.height, pagePhoto.cropInfo);
        if (getPhotoResolutionLevel(effective.width, effective.height, photoDesc.width, photoDesc.height) !== "ok") {
          affectedPages.push({ label, targetId });
          return;
        }
      }
    };

    checkPage(book.frontCoverPage, "Couverture avant", bookPageDomId("frontCover"));
    book.pages.forEach((page, i) => checkPage(page, `Page ${i + 1}`, bookPageDomId(i + 1)));
    checkPage(book.backCoverPage, "Couverture arrière", bookPageDomId("backCover"));

    return affectedPages;
  }, [book, bookModel, photosById]);
};

// ─── Content ──────────────────────────────────────────────────────────────────

type ContentProps = {
  showComments: boolean;
  onCloseComments: () => void;
  // Seeds BookCommentsPanel/BookCommentsView's own initialTargetKey/
  // initialView when a book Activity feed row's own "Page N"/"the front
  // cover" link is clicked for a comment/like entry
  // (handleOpenPageFromActivity below) — both null the rest of the time, so
  // the header/toolbar's own Comments entry (no specific target to jump to)
  // still opens wherever the view was last left, as before.
  commentsJumpTargetKey: string | null;
  commentsJumpView: "comments" | "likes" | null;
  // Scoped to .bookSection (not rendered by PrintBookView itself, above
  // this whole .layout) so the banner only ever pushes BookEditor's own
  // canvas down, never BookSidebar — see .bookSection/.bookCanvas's own
  // comment for why. isAtTop only actually changes value (and so only
  // actually re-renders this otherwise-scroll-oblivious memoized
  // component) on the rare crossings of CHROME_REVEAL_SCROLL_TOP_PX, not
  // continuously per scroll pixel — React bails out of a setState when
  // the new boolean equals the old one.
  showLowResBanner: boolean;
  isAtTop: boolean;
  lowResPages: LowResPage[];
  onDismissLowResBanner: () => void;
};

const Content = memo(({ showComments, onCloseComments, commentsJumpTargetKey, commentsJumpView, showLowResBanner, isAtTop, lowResPages, onDismissLowResBanner }: ContentProps) => {
  const { service } = useBookEditorContext();
  const { orderId, shareToken, shareCanComment } = useBookContext();
  const layoutMode          = useLayoutMode(service);
  const isLayoutSortMode    = useIsLayoutMode(service, BookEditorMode.SORT);
  const isLayoutPreviewMode = useIsLayoutMode(service, BookEditorMode.PREVIEW);

  return (
    <div
      className={classNames(
        styles.layout,
        `layout layout_${layoutMode}`,
        isLayoutSortMode    && `${styles.layout_sort} layout_sort`,
        isLayoutPreviewMode && `${styles.layout_preview} layout_preview`,
      )}
    >
      <aside className={styles.side} aria-hidden={isLayoutSortMode || isLayoutPreviewMode}>
        <BookSidebar className={styles.sidebar} />
      </aside>
      <section className={styles.bookSection}>
        <Check size={16} style={{ display: 'none' }} />
        {showLowResBanner && (
          <div className={classNames(styles.warningBannerCompact, !isAtTop && styles.warningBannerCompact_hidden)} role="alert">
            <CircleAlert size={16} className={styles.warningBannerCompactIcon} />
            <span className={styles.warningBannerCompactText}>
              Certaines photos ont une faible résolution et peuvent s'imprimer avec une qualité réduite&nbsp;:{" "}
              {lowResPages.map((p, i) => (
                <React.Fragment key={p.targetId}>
                  {i > 0 && ", "}
                  <button
                    type="button"
                    className={styles.warningBannerCompactLink}
                    onClick={() =>
                      document.getElementById(p.targetId)?.scrollIntoView({ behavior: "smooth", block: "center" })
                    }
                  >
                    {p.label}
                  </button>
                </React.Fragment>
              ))}
            </span>
            <button
              className={styles.warningBannerCompactClose}
              onClick={onDismissLowResBanner}
              aria-label="Fermer"
            >
              <X size={14} />
            </button>
          </div>
        )}
        <div className={styles.bookCanvas}>
          <BookEditor className={styles.bookEditor} />
          <div className={styles.shadow} />
        </div>
      </section>
      {orderId && (
        shareToken ? (
          // Hidden entirely (not just its input) when this share disallows
          // commenting — books.getSharedComments/createSharedComment both
          // reject with FORBIDDEN in that case (BooksService.assertCanComment),
          // same "hide the whole feature for a guest, never gated for the
          // owner" pattern as PhotoFeedbackBadges' own showLikeComment.
          shareCanComment !== false && (
            <SharedBookCommentsPanel token={shareToken} isOpen={showComments} onClose={onCloseComments} />
          )
        ) : (
          <BookCommentsPanel
            orderId={orderId}
            isOpen={showComments}
            onClose={onCloseComments}
            initialTargetKey={commentsJumpTargetKey ?? undefined}
            initialView={commentsJumpView ?? undefined}
          />
        )
      )}
    </div>
  );
});
Content.displayName = "PrintBookViewContent";

// ─── Main view ────────────────────────────────────────────────────────────────

type PrintBookViewProps = {
  /**
   * Set by the owner's editor (PrintBook.tsx) when a background poll of
   * `books.getByOrderId` detects the book changed since this session
   * loaded it — e.g. a share-link guest edited it. Never auto-merged into
   * the live local edit state (that risks clobbering an in-flight
   * optimistic save); this just prompts a manual refresh.
   */
  hasRemoteUpdate?: boolean;
  onDismissRemoteUpdate?: () => void;
  /**
   * Called whenever the book canvas's own scroll position crosses the
   * near-top threshold. This view fills the viewport and scrolls
   * internally (`.bookEditor`, `overflow: auto`) rather than the window —
   * SharedBookPage.tsx uses this to collapse/restore its title header as
   * the guest scrolls through pages, since a window scroll listener there
   * would never fire.
   */
  onScrollTopChange?: (isAtTop: boolean) => void;
  /** Called whenever the Comments view opens/closes — SharedBookPage.tsx
   * uses this to also collapse its own title header while Comments is
   * open on mobile, where the full-screen Comments overlay (it only
   * covers .layout, not this outer header) would otherwise leave that
   * header eating vertical space for no reason. */
  onCommentsOpenChange?: (isOpen: boolean) => void;
  /** SharedBookPage.tsx's own locked/preview view already has its own
   * title+subtitle header above this whole component — this one's own
   * (Back/steps/title/Continue) duplicated it, reading as two stacked
   * "Photo book" headers. Only passed true for that locked case: the
   * editable guest-review case still needs this header's own Continue/
   * Save, which that outer header doesn't provide. */
  hideHeader?: boolean;
};

// .pageHeader/the warning banners/mobile summary bar reappear once
// .bookEditor's own scrollTop drops back below this — see isAtTop's own
// comment. Same threshold as PrintUnitEditorPage's own
// CHROME_REVEAL_SCROLL_TOP_PX, for the same reveal-a-bit-before-the-very-
// top feel on both editors.
const CHROME_REVEAL_SCROLL_TOP_PX = 200;

export const PrintBookView = ({ hasRemoteUpdate, onDismissRemoteUpdate, onScrollTopChange, onCommentsOpenChange, hideHeader }: PrintBookViewProps = {}) => {
  const { t }              = useTranslation(["common", "print"]);
  const { albumId, orderId, shareToken, sharePermission, shareCanComment } = useBookContext();
  const { curatedPhotoIds, setCuratedPhotoIds, photosById } = useBookContext();
  const { service }        = useBookEditorContext();
  const { book } = useBookData();
  const { fillBook } = useBookActions();
  const { isDirty, isSaving, save, flushPendingSave } = useBookStatus();
  const { product } = useBookContext() as any;
  const isNarrow           = useMedia("(max-width: 1023px)");
  const navigate           = useNavigate();
  const lowResPages        = useLowResPages();
  // Once submitted, the book is locked server-side for owner and share
  // link alike (BooksService.assertBookEditable) — this mirrors that here
  // so both sides see a clear reason instead of edits silently failing.
  const { status: orderStatus } = useBookOrderStatus();
  const isLocked           = !!orderStatus && orderStatus !== "CREATING";
  // "preview"-tier share links must never be able to leave PREVIEW mode —
  // unlike isLocked (order submitted), this is purely a permission choice,
  // so it's kept separate: isLocked alone still drives the "book was
  // submitted" banner/copy below, which shouldn't fire just because someone
  // has a view-only link on a book that's still a live draft.
  const isReadOnly         = isLocked || sharePermission === "preview";
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [showLowResConfirm, setShowLowResConfirm] = useState(false);
  const [showPaperFinishConfirm, setShowPaperFinishConfirm] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showComments, setShowComments] = useState(false);
  // Tooltips for the header's own icon-only buttons (Comments, Activity,
  // Share) — portaled to <body> and positioned from the trigger button's
  // own rect on hover/focus, same recipe (and for the same reason) as
  // PrintUnitEditorPage's own headerTooltip: .pageHeader has its own
  // overflow: hidden, which would otherwise clip a plain CSS-pseudo-
  // element tooltip the moment it opened past the header's own box.
  // Cleared on click too (not just mouseleave/blur) — clicking Comments
  // swaps the whole header into its own comments-mode chrome, unmounting
  // this button without ever firing mouseleave, which left an earlier,
  // non-portaled attempt of this same idea stuck open indefinitely.
  const [headerTooltip, setHeaderTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showHeaderTooltip = (target: HTMLElement, label: string) => {
    const rect = target.getBoundingClientRect();
    setHeaderTooltip({ label, top: rect.bottom + 8, left: rect.left + rect.width / 2 });
  };
  const hideHeaderTooltip = () => setHeaderTooltip(null);
  // Owner-only entry point into the project's own whole-history activity
  // feed — ProjectActivityModal itself, reused as-is, same recipe as
  // PrintUnitEditorPage's own identical showActivity/activityCount pair.
  const [showActivity, setShowActivity] = useState(false);
  const { data: activityCount } = trpc.orders.getActivityCount.useQuery(
    { orderId },
    { enabled: !shareToken && !!orderId, refetchInterval: 20000 },
  );
  // ProjectActivityModal's own onOpenPage (only passed when mounted from
  // inside this editor) — book counterpart of PrintUnitEditorPage's own
  // highlightPhoto/activityJumpTarget pair, split the same 3-way
  // "highlight vs. comments vs. likes" way onOpenPrint is: "highlight"
  // scrolls the grid to the referenced page and pulses it (BookPage.tsx's
  // own .page_activityHighlighted, driven by activityHighlightedPageIndex
  // below); "comments"/"likes" both open the Comments panel browsed
  // straight to that target, just landing on a different tab
  // (BookCommentsPanel/BookCommentsView's own initialTargetKey/initialView,
  // seeded from commentsJumpTargetKey/commentsJumpView below).
  const [activityHighlightedPageIndex, setActivityHighlightedPageIndex] = useState<PageIndex | null>(null);
  const activityHighlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightPage = (pageIndex: PageIndex) => {
    const domId =
      pageIndex === "frontCover" || pageIndex === "backCover"
        ? bookPageDomId(pageIndex)
        : bookPageDomId(pageIndex + 1);
    document.getElementById(domId)?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (activityHighlightTimeoutRef.current) clearTimeout(activityHighlightTimeoutRef.current);
    // Cleared then re-set on a short delay (not set directly) so re-
    // clicking the same page's own link still restarts the pulse from
    // scratch — a no-op state change wouldn't re-trigger the CSS animation.
    setActivityHighlightedPageIndex(null);
    activityHighlightTimeoutRef.current = setTimeout(() => {
      setActivityHighlightedPageIndex(pageIndex);
      activityHighlightTimeoutRef.current = setTimeout(() => setActivityHighlightedPageIndex(null), 2400);
    }, 400);
  };
  // Seeds BookCommentsPanel/BookCommentsView's own initialTargetKey/
  // initialView when a ProjectActivityModal row's own "Page N"/"the front
  // cover" link is clicked for a comment/like entry (handleOpenPageFromActivity
  // below) — both null the rest of the time, so the header/toolbar's own
  // Comments entry (no specific target to jump to) still opens wherever the
  // view was last left, same as before. Cleared on close (closeComments
  // below) so a later plain open doesn't re-jump to a stale target/tab.
  const [commentsJumpTargetKey, setCommentsJumpTargetKey] = useState<string | null>(null);
  const [commentsJumpView, setCommentsJumpView] = useState<"comments" | "likes" | null>(null);
  const closeComments = () => {
    setShowComments(false);
    setCommentsJumpTargetKey(null);
    setCommentsJumpView(null);
  };
  const handleOpenPageFromActivity = (pageIndex: string, action: "highlight" | "comments" | "likes") => {
    setShowActivity(false);
    if (action === "highlight") {
      highlightPage(
        pageIndex === "frontCover" || pageIndex === "backCover" ? pageIndex : Number(pageIndex),
      );
    } else {
      setCommentsJumpTargetKey(pageIndex);
      setCommentsJumpView(action);
      setShowComments(true);
    }
  };
  useEffect(() => {
    onCommentsOpenChange?.(showComments);
  }, [showComments, onCommentsOpenChange]);
  // Comment-count badge (see BookEditorUIContext's own doc) — the pro's
  // own authenticated count endpoint needs an account, which a share-link
  // guest doesn't have, so guests instead reuse books.getSharedComments
  // (already public, already fetched by SharedBookCommentsPanel once the
  // panel itself is open) and just take its length; running the same
  // query here too costs nothing extra, react-query dedupes by key and
  // shares the one cached result. Both poll lazily (not on every
  // keystroke) since the other side's reply arrives from an entirely
  // separate session with no other signal to invalidate this cache on.
  const { data: proCommentCount } = trpc.orders.getCommentCount.useQuery(
    { orderId },
    { enabled: !shareToken && !!orderId, refetchInterval: 20000 },
  );
  const { data: sharedComments } = trpc.books.getSharedComments.useQuery(
    { token: shareToken ?? "" },
    { enabled: !!shareToken && shareCanComment !== false, refetchInterval: 20000 },
  );
  const commentCount = shareToken ? sharedComments?.length : proCommentCount;
  // Reorder screen: "Move" (drag, the SORT layout mode) and "Delete"
  // (DeletePagesOverlay's select-to-delete grid) are two different existing
  // implementations, presented as one screen with a tab switcher — see
  // the Move/Delete tabs below the header, only shown while either is
  // active. Lives here (not BookEditorToolbar) so the tab bar in this
  // component's own header area can read/drive both sides of the switch.
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const isReorderScreenOpen = isDeleteOpen;
  // Front cover selected (corner-bracket affordance, BookPage.tsx) from the
  // moment the editor opens, matching it always being the first thing shown
  // — rather than nothing being selected until the user's first click.
  const [selectedPageIndex, setSelectedPageIndex] = useState<PageIndex | null>("frontCover");
  const [selectedSlot, setSelectedSlot] = useState<SlotInfo | null>(null);
  // Set by openDelete(pageIndex) (mobile per-page editor's "More options" →
  // Delete) — forwarded to DeletePagesOverlay as initialSelected so it opens
  // with that page already checked. null for the toolbar's own plain Delete
  // button (nothing pre-picked). Not reset on close: DeletePagesOverlay only
  // reads it on the false→true open edge, so a stale value here is inert
  // until the next openDelete call overwrites it anyway.
  const [deleteSeedIndex, setDeleteSeedIndex] = useState<number | null>(null);
  // Set by openMove(pageIndex) (mobile per-page editor's "More options" →
  // Move) — read by Spreads.tsx's Sort-mode cells to highlight whichever
  // spread currently holds this page. Cleared on leaving Sort mode
  // (handleCancelSort/handleConfirmSort below) so it doesn't linger into a
  // later, unrelated Move entry via the toolbar's own Reorder button.
  const [highlightedPageIndex, setHighlightedPageIndex] = useState<number | null>(null);
  // openMoveWithPage's own deferred-entry flag (see its own comment) — the
  // page to highlight once the machine actually lands back in plain EDIT.
  const [pendingMoveIndex, setPendingMoveIndex] = useState<number | null>(null);
  // SORT/SORT_NO_TRANSITION only have a handler while the machine is in
  // plain EDIT (see bookEditor.machine.ts's own `[BookEditorMode.EDIT].on`)
  // — sending either while still anywhere under EDIT_LAYOUT/EDIT_PAGE (the
  // mobile per-page editor's own xstate modes) is simply dropped, with no
  // error. openMoveWithPage below waits for this before calling
  // sendEnterSort, instead of assuming its caller's own "close the editor
  // first" already landed by the time it runs.
  const isPlainEdit = useSelector(service, (s) => s.matches(BookEditorMode.EDIT));
  // isSort itself isn't computed until further down (useIsLayoutMode, near
  // showBanner) — openDeleteWithPage below is memoized and needs it, but
  // can't list it as a useCallback dependency without moving that
  // declaration above this point (a much bigger reshuffle of this already
  // very long component). Mirrors BookManagerContext.tsx's own bookRef
  // pattern instead: a stable ref, written once isSort actually exists
  // (see the `isSortRef.current = isSort` line below), read from inside
  // the memoized callback rather than closed over directly.
  const isSortRef = useRef(false);
  // Moved up from its old spot next to handleConfirmSort — openDeleteWithPage
  // below (fed into the memoized BookEditorUIProvider value) needs it as a
  // useCallback dependency, which requires it to already be initialized at
  // this point in the render.
  const handleCancelSort = useCallback(() => {
    bookSortState.exitSort(() => {
      setHighlightedPageIndex(null);
      service.send("CANCEL_SORT_MODE");
    });
  }, [service]);
  const sendEnterSort = useCallback(
    () => service.send(isNarrow ? "SORT_NO_TRANSITION" : "SORT"),
    [service, isNarrow],
  );
  // Move/Delete tabs switch directly into one another — both flip their
  // respective state in the same tick (isDeleteOpen off, sort mode on, or
  // vice versa in handleDeleteTab) rather than waiting for one screen to
  // fully close before opening the other. That direct overlap is what lets
  // each page's shared layoutId (see Spreads.tsx's SpreadPage) FLIP straight
  // from Sort's grid position into Delete's grid position (or back) — no
  // gap where neither screen is showing, no "normal edit view" flash
  // in between.
  const handleMoveTab = () => {
    if (isDeleteOpen) setIsDeleteOpen(false);
    sendEnterSort();
  };
  const handleDeleteTab = () => {
    if (isSort) handleCancelSort();
    // Not the "More options" → Delete entry point — nothing pre-picked,
    // and clears any stale seed a previous such entry left behind.
    setDeleteSeedIndex(null);
    setIsDeleteOpen(true);
  };
  // openDelete/openMove (BookEditorUIContext) — the mobile per-page editor's
  // "More options" sheet calls these with its own page's index, unlike the
  // tab bar above (no page in hand) or the toolbar's own bare openDelete.
  const openDeleteWithPage = useCallback(
    (pageIndex?: number) => {
      setDeleteSeedIndex(pageIndex ?? null);
      if (isSortRef.current) handleCancelSort();
      setIsDeleteOpen(true);
    },
    [handleCancelSort],
  );
  // Called from the mobile per-page editor's own "More options" sheet, right
  // after that screen's onExitScreen (handleBack/onClosing) — which doesn't
  // close synchronously: it only *starts* CoverEditorScreen/PageEditorScreen's
  // slide-out, and the machine doesn't actually leave EDIT_LAYOUT/EDIT_PAGE
  // for plain EDIT until that animation finishes and BookSidebar's own
  // onExitComplete hand-off runs (see its own long comment). Calling
  // sendEnterSort() immediately here used to race that — SORT_NO_TRANSITION
  // has no handler while still under EDIT_LAYOUT, so it was silently
  // dropped, and the already-in-flight close just... closed, landing back
  // on the plain book editor instead of Move. Deferring to the isPlainEdit
  // effect below instead of a hardcoded delay means this can't drift out of
  // sync with however long that close sequence actually takes.
  const openMoveWithPage = useCallback(
    (pageIndex: number) => {
      if (!isPlainEdit) {
        setPendingMoveIndex(pageIndex);
        return;
      }
      setHighlightedPageIndex(pageIndex);
      if (isDeleteOpen) setIsDeleteOpen(false);
      sendEnterSort();
    },
    [isPlainEdit, isDeleteOpen, sendEnterSort],
  );
  useEffect(() => {
    if (isPlainEdit && pendingMoveIndex != null) {
      setPendingMoveIndex(null);
      setHighlightedPageIndex(pendingMoveIndex);
      if (isDeleteOpen) setIsDeleteOpen(false);
      sendEnterSort();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlainEdit, pendingMoveIndex]);
  const [shareToast, setShareToast] = useState<{ message: string; variant: "success" | "warning" } | null>(null);
  // Shared by the header's Save button and the "leave without saving?"
  // modal below — returns whether it actually persisted, so callers that
  // also need to navigate afterward (handleSaveAndLeave) know whether it's
  // safe to.
  const trySave = async (): Promise<boolean> => {
    try {
      await save();
      return true;
    } catch (err) {
      // "add_photos"-tier links can only touch which photo sits in which
      // slot — the server rejects anything else (reorder, add/delete
      // pages, layout swap, paper finish) with FORBIDDEN. Without this,
      // the Save button just silently stops spinning with no explanation.
      const code = (err as { data?: { code?: string } } | undefined)?.data?.code;
      setShareToast({
        message:
          code === "FORBIDDEN"
            ? t(
                "print:book_share.save_failed_forbidden",
                "This link can only add/remove photos and reword text — page layout, order, fonts, colours, and paper finish can't be changed here.",
              )
            : t(
                "print:book_share.save_failed_generic",
                "Couldn't save your changes. Please try again.",
              ),
        variant: "warning",
      });
      return false;
    }
  };
  const handleSaveShared = async () => {
    const ok = await trySave();
    if (ok) {
      setShareToast({
        message: t(
          "print:book_share.saved_toast",
          "Saved. The person who shared this book with you can now see your changes.",
        ),
        variant: "success",
      });
    }
  };

  // Guests reach this editor from an outside link (email/message), not
  // from anywhere within the app, so there's no in-app "back" destination
  // for them the way the owner's `backUrl` is — leaving just goes back to
  // wherever the browser came from. Gated behind a confirm modal whenever
  // there's a pending pool/page edit, since a guest link never auto-saves
  // (see BookManagerContext's isDirty/save).
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const handleGuestBack = () => {
    if (isDirty) {
      setShowLeaveConfirm(true);
    } else {
      navigate(-1);
    }
  };
  const handleSaveAndLeave = async () => {
    const ok = await trySave();
    setShowLeaveConfirm(false);
    if (ok) navigate(-1);
  };
  const handleLeaveWithoutSaving = () => {
    setShowLeaveConfirm(false);
    navigate(-1);
  };

  // Covers the exits a custom modal can't intercept (closing the tab,
  // refreshing, typing a new URL) — browsers only allow their own generic
  // prompt here for security reasons, not a styled one, but it's the same
  // safety net either way: don't lose an unsaved edit silently.
  useEffect(() => {
    if (!shareToken) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [shareToken, isDirty]);
  // Lets the user curate which photos populate the sidebar instead of
  // dumping the whole library in there. Shown automatically the first time
  // this book's editor is opened, and again any time the resulting pool
  // is empty (nothing ever added, or everything got removed since) — an
  // empty sidebar with no way back in isn't useful, so re-prompt on
  // reload. Once there's actually something in the pool, it stays closed
  // until the user reopens it from the sidebar's "Add photos" button.
  // Tracked separately from curatedPhotoIds so "seen but still empty"
  // (skipped, or removed everything) can be told apart from "never asked".
  const photoSelectionSeenKey = `book-photo-selection-seen-${orderId}`;
  const wasSeenBeforeRef = useRef((() => {
    try {
      return localStorage.getItem(photoSelectionSeenKey) === "1";
    } catch {
      return false;
    }
  })());
  const [showPhotoSelection, setShowPhotoSelection] = useState(() => {
    if (shareToken || isLocked) return false;
    const poolIsEmpty = curatedPhotoIds
      ? curatedPhotoIds.length === 0
      : Object.keys(photosById).length === 0;
    return poolIsEmpty || !wasSeenBeforeRef.current;
  });

  // isLocked resolves async (order status query) so it isn't known yet at
  // the lazy useState initializer above — this catches the case where the
  // modal already opened before that landed.
  useEffect(() => {
    if (isLocked) setShowPhotoSelection(false);
  }, [isLocked]);

  // `.bookEditor` (rendered by <Content>/<BookEditor> below) is the actual
  // scroll container in this view — not the window — so reacting to scroll
  // position needs it surfaced via a DOM query, since CSS module class
  // names are unique per build and there's always exactly one of these
  // mounted per view. isAtTop drives collapsing .pageHeader, the warning
  // banners, and the mobile product summary bar — hidden as soon as the
  // user scrolls down past a small threshold, reappearing once they've
  // scrolled back to near the top (CHROME_REVEAL_SCROLL_TOP_PX, not
  // scrollTop 0 itself) — and is forwarded to onScrollTopChange for
  // SharedBookPage's own title header, so both stay in sync off the one
  // listener. Collapsing these (all flex siblings of .layout, itself
  // flex:1) hands that freed height straight to .layout — and so to
  // BookSidebar's own height:100% — with no extra CSS needed for "sidebar
  // grows to fill the viewport" beyond that.
  const [isAtTop, setIsAtTop] = useState(true);
  // Reused by scrollToTop below (the "Back to top" FAB) — same element the
  // effect already queried for the scroll listener, kept around instead of
  // re-querying the DOM again on every click.
  const bookEditorElRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(`.${styles.bookEditor}`);
    bookEditorElRef.current = el;
    if (!el) return;
    const handleScroll = () => {
      const atTop = el.scrollTop <= CHROME_REVEAL_SCROLL_TOP_PX;
      setIsAtTop(atTop);
      onScrollTopChange?.(atTop);
    };
    handleScroll();
    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
  }, [onScrollTopChange]);

  // Same FAB pattern as SharedAlbumPage's own "Back to top" button — here
  // scrolling .bookEditor itself (not window, unlike that page, which has
  // no internal scroll container of its own) rather than a second scroll
  // listener duplicating isAtTop above.
  const scrollToTop = () => bookEditorElRef.current?.scrollTo({ top: 0, behavior: "smooth" });

  const dismissPhotoSelection = () => {
    setShowPhotoSelection(false);
    try {
      localStorage.setItem(photoSelectionSeenKey, "1");
    } catch {
      // ignore storage errors (private browsing, quota, etc.)
    }
  };

  // Holds the confirmed photoIds while FillModeModal asks Smart fill vs
  // manual — null means the modal isn't showing. Only ever set for a
  // brand-new (empty) book; a book that already has photos placed just
  // keeps the curated pool without prompting (see PhotoSelectionModal's
  // onConfirm below).
  const [pendingFillPhotoIds, setPendingFillPhotoIds] = useState<string[] | null>(null);

  const { data: bookData } = useBookRecordQuery();
  const { setPaperFinish: setPaperFinishMutation } = useBookPageMutations();
  const setPaperFinish = setPaperFinishMutation;
  const paperFinish: PaperFinish = (bookData?.paperFinish as PaperFinish) ?? DEFAULT_PAPER_FINISH;
  const needsPaperFinishConfirm = !shareToken && bookData ? !bookData.paperFinishConfirmed : false;

  // All hooks before any JSX logic
  const [isSort, isPreview] = useIsLayoutMode(service, [
    BookEditorMode.SORT,
    BookEditorMode.PREVIEW,
  ]);
  isSortRef.current = isSort;

  const showBanner = lowResPages.length > 0 && !bannerDismissed && !isSort && !isPreview;

  // Back returns to client work for pro projects, otherwise the format picker.
  const backUrl = usePrintBookEditorBackUrl({ orderId, albumId: albumId ?? undefined });
  const deliveryUrl = albumId ? `/print/${orderId}/book/delivery?albumId=${albumId}` : `/print/${orderId}/book/delivery`;

  // Every edit (setPageText, etc.) auto-saves fire-and-forget — leaving for
  // checkout is a full route change (BookManagerContext, and any in-flight
  // save promise a caller could otherwise hold onto, gets torn down with
  // it), so without explicitly waiting here, a save still in flight when
  // "Continue" is clicked can lose the race: the order gets confirmed on
  // whatever the server had *before* that last edit landed. isLeavingEditor
  // just blocks a double-click while this settles — normally near-instant,
  // since the save is usually already done by the time someone clicks.
  const [isLeavingEditor, setIsLeavingEditor] = useState(false);
  const goToDelivery = async () => {
    if (isLeavingEditor) return;
    setIsLeavingEditor(true);
    try {
      await flushPendingSave();
      navigate(deliveryUrl);
    } finally {
      setIsLeavingEditor(false);
    }
  };

  // Runs after the low-res warning (if any) has been cleared — the paper
  // finish prompt comes next, then the actual navigation.
  const proceedPastLowRes = () => {
    if (needsPaperFinishConfirm) {
      setShowPaperFinishConfirm(true);
    } else {
      void goToDelivery();
    }
  };

  // ── Left button action ─────────────────────────────────────────────────────
  // All modes: "< Back" styled with headerBack — only the target/action differs
  // (handleCancelSort itself moved up next to isSortRef — see its own comment)
  const handleCancelPreview = () =>
    bookSortState.exitPreview(() => service.send("CANCEL_PREVIEW_MODE"));

  // ── Right button action ────────────────────────────────────────────────────
  const handleConfirmSort = () => {
    const { spreads, offsetBefore, offsetAfter, totalPages } = bookSortState;
    const newIndices = spreads
      .flatMap((i) => {
        const idx = Number(i) * 2 - offsetBefore;
        return [`${idx}`, `${idx + 1}`];
      })
      .slice(offsetBefore, totalPages - offsetAfter);

    bookSortState.exitSort(() => {
      setHighlightedPageIndex(null);
      service.send("RESOLVE_SORT_MODE", { newIndices });
    });
  };

  // Was an inline `value={{...}}` object literal — rebuilt on every render
  // of this (very high in the tree, re-renders on every book edit)
  // component, which re-rendered every consumer of useBookEditorUI()
  // anywhere in the editor (BookPage.tsx, EditorPageLayout.tsx,
  // PrintBookPhoto.tsx — one instance per page/slot) on every keystroke,
  // completely bypassing the Context-scoping work in BookManagerContext.tsx/
  // Spreads.tsx (a Context value change re-renders every consumer
  // regardless of memoization further down the tree). Confirmed live via
  // Chrome DevTools: typing one character into a title re-rendered every
  // single page's BookPage/EditorPageLayout, not just the edited one, until
  // this was memoized.
  const bookEditorUIValue = useMemo(
    () => ({
      openComments: () => setShowComments(true),
      commentCount,
      openShare: () => setShowShareModal(true),
      openActivity: () => setShowActivity(true),
      activityCount,
      openDelete: openDeleteWithPage,
      openMove: openMoveWithPage,
      highlightedPageIndex,
      activityHighlightedPageIndex,
      isReorderScreenOpen,
      isDeleteOpen,
      selectedPageIndex,
      setSelectedPageIndex,
      selectedSlot,
      setSelectedSlot,
    }),
    [
      commentCount,
      activityCount,
      openDeleteWithPage,
      openMoveWithPage,
      highlightedPageIndex,
      activityHighlightedPageIndex,
      isReorderScreenOpen,
      isDeleteOpen,
      selectedPageIndex,
      setSelectedPageIndex,
      selectedSlot,
      setSelectedSlot,
    ],
  );

  return (
    <BookEditorUIProvider
      value={bookEditorUIValue}
    >
    <LayoutGroup>
    <div className={classNames(styles.root, shareToken && styles.root_embedded)}>
      {/* Reorder screen: the Move/Delete tab bar replaces the normal app
          header entirely (rather than showing both stacked) — same white
          header bar, just with the tabs standing in for the title, and its
          own back button on the left instead of the header's usual one.
          Mobile only — desktop keeps the original header (with its own
          Cancel/Confirm) and independent Sort/Delete toolbar buttons, no
          shared tab system (see BookEditorToolbar). */}
      {!hideHeader && ((isSort || isDeleteOpen) && isNarrow ? (
        // One header shared by both Move and Delete now (was two separate
        // copies — this one here, plus an identical one fading in/out
        // inside DeletePagesOverlay — that only ever looked like the same
        // screen when every frame of that fade actually landed; a dropped
        // one on a slow device read as switching to a different dialog).
        // Just this header's own onClick/active-tab now depend on which of
        // the two is open — DeletePagesOverlay no longer renders any
        // header of its own, mobile or otherwise.
        <header className={styles.pageHeader}>
          <button
            className={styles.headerBack}
            onClick={isDeleteOpen ? () => setIsDeleteOpen(false) : handleCancelSort}
            aria-label={t("common:close", "Close")}
          >
            <X size={20} />
          </button>
          <div className={styles.reorderTabs}>
            <button
              type="button"
              className={classNames(styles.reorderTab, !isDeleteOpen && styles.reorderTab_active)}
              onClick={handleMoveTab}
            >
              {t("print:book_step_selection.toolbar.reorder_move_tab", "Move")}
            </button>
            <button
              type="button"
              className={classNames(styles.reorderTab, isDeleteOpen && styles.reorderTab_active)}
              onClick={handleDeleteTab}
            >
              {t("print:book_step_selection.toolbar.reorder_delete_tab", "Delete")}
            </button>
          </div>
          {isDeleteOpen ? (
            // Delete confirms via its own count/Delete row inside the
            // content below instead of a header button — this just keeps
            // the tabs centred the same way Move's own Confirm button
            // does, rather than the whole row shifting left without it.
            <span className={styles.headerBack} aria-hidden style={{ visibility: "hidden" }} />
          ) : (
            <button className={styles.headerContinue} onClick={handleConfirmSort}>
              <Check size={16} />
              <span>{t("print:book_step_selection.modes.sort.confirm", "Confirm")}</span>
            </button>
          )}
        </header>
      ) : showComments ? (
        // Same "swap the whole header's chrome out" treatment as the print
        // unit editor's own comments mode (PrintUnitEditorPage.tsx) — the
        // normal title/steps/Continue read wrong while the comments panel
        // covers the rest of the page below this header. Desktop and mobile
        // alike now: BookCommentsView is a "full view" takeover on both
        // (see its own doc comment), not just a small docked panel, so the
        // normal header reads wrong there too, not only on mobile.
        <header className={classNames(styles.pageHeader, !isAtTop && styles.pageHeader_hidden)}>
          <button
            type="button"
            className={styles.headerBack}
            onClick={closeComments}
            aria-label={t("common:close", "Close")}
          >
            <X size={20} />
          </button>
          <div className={styles.headerContent}>
            <h1 className={styles.headerTitle}>
              {t("print:editor.comments_title", "Comments & likes")}
            </h1>
          </div>
          <div className={styles.headerRight} />
        </header>
      ) : isSort ? (
        // Desktop only reaches this — mobile's own Sort/Delete combined
        // header is the very first branch above (isSort && isNarrow).
        // Same "swap the whole header's chrome out" treatment as Comments
        // & Likes just above: a plain close/title/action row instead of
        // the normal title/steps/Continue, which read wrong while the
        // reorder screen covers the canvas below.
        <header className={classNames(styles.pageHeader, !isAtTop && styles.pageHeader_hidden)}>
          <button
            type="button"
            className={styles.headerBack}
            onClick={handleCancelSort}
            aria-label={t("common:close", "Close")}
          >
            <X size={20} />
          </button>
          <div className={styles.headerContent}>
            <h1 className={styles.headerTitle}>
              {t("print:book_step_selection.modes.sort.title", "Sort pages")}
            </h1>
          </div>
          <div className={styles.headerRight}>
            <button className={styles.headerContinue} onClick={handleConfirmSort}>
              <Check size={16} />
              <span>{t("print:book_step_selection.modes.sort.confirm", "Confirm")}</span>
            </button>
          </div>
        </header>
      ) : isPreview && !isReadOnly ? (
        // Same treatment again — the normal title/steps/actions read wrong
        // while actively previewing (nothing to continue to, no steps left
        // to show). headerRight stays empty, same as Comments & Likes —
        // isLocked (the only case that would keep any of the normal
        // header's own headerRight buttons alive during isPreview) can
        // never be true here: isReadOnly is isLocked || sharePermission
        // === "preview", so !isReadOnly already rules isLocked out.
        <header className={classNames(styles.pageHeader, !isAtTop && styles.pageHeader_hidden)}>
          <button
            type="button"
            className={styles.headerBack}
            onClick={handleCancelPreview}
            aria-label={t("print:book_step_selection.modes.preview.close", "Close preview")}
          >
            <X size={20} />
          </button>
          <div className={styles.headerContent}>
            <h1 className={styles.headerTitle}>
              {t("print:book_step_selection.modes.preview.title", "Preview")}
            </h1>
          </div>
          <div className={styles.headerRight} />
        </header>
      ) : (
      <header className={classNames(styles.pageHeader, !isAtTop && styles.pageHeader_hidden)}>

        {/* ── Left: Back ──
            Locked books are always in preview mode (see PrintBook.tsx's
            initialBookMode), reaching here (not the dedicated isPreview
            header above, which requires !isReadOnly) since isReadOnly is
            true for a locked book — there's no edit mode underneath to
            "cancel" back into, so this stays a normal back link/spacer
            even though isPreview is still true. */}
        {shareToken ? (
          <button className={styles.headerBack} onClick={handleGuestBack} aria-label={t("common:back")}>
            <ChevronLeft size={20} />
          </button>
        ) : (
          <Link to={backUrl} className={styles.headerBack} aria-label={t("common:back")}>
            <ChevronLeft size={20} />
          </Link>
        )}

        {/* ── Centre: title + steps ──
            Three tiers, all CSS-driven off .headerContent_main/
            .mainHeaderDivider's own media queries (see each's comment) —
            mobile (<1024px) stays the normal in-flow centered layout;
            1024–1395px goes left-aligned right next to the back button
            (a real .mainHeaderDivider marks that boundary there);
            ≥1396px centers on the *page's own* full width instead
            (position:absolute), wide enough there that the back button/
            headerRight no longer crowd a truly centered title the way
            they would at the narrower desktop tier. Rendered
            unconditionally — the divider is invisible outside its own
            1024–1395px range, no JS gate needed. */}
        <span className={classNames(styles.actionsDivider, styles.mainHeaderDivider)} />
        <div className={classNames(styles.headerContent, styles.headerContent_main)}>
          {!shareToken && !isLocked && (
            <div className={styles.steps}>
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={classNames(
                    styles.stepDot,
                    i === 1 && styles.stepDot_active,
                  )}
                />
              ))}
            </div>
          )}
          <h1 className={styles.headerTitle}>
            {shareToken
              ? t("print:book_share.editor_header", "Photo book")
              : t("print:book_step_selection.modes.edit.title", "Photo Book")}
          </h1>
        </div>

        {/* ── Right: Share / Continue ──
            isSort has its own dedicated header above now — nothing left
            here needs to branch on it. */}
        <div className={styles.headerRight}>
          <>
              {/* Comments are available to both the pro and a share-link
                      guest (any valid share may comment, even preview-only
                      — see BooksService.listSharedComments), unless this
                      particular share has commenting turned off entirely
                      (shareCanComment === false) — the pro's own session is
                      never gated by this, only a guest's. Unlike Share, not
                      gated behind !shareToken otherwise. Mobile: just Share
                      here — Comments already lives in the bottom toolbar's
                      Options sheet on mobile (openComments there has the
                      same shareCanComment gate), so it isn't duplicated in
                      this header. Desktop keeps both as their own header
                      buttons (no bottom-toolbar Options there).
                      isReadOnly, not isLocked, in the isPreview override
                      below — a "view only" share permission also forces
                      isPreview permanently (SharedBookPage's own
                      initialBookMode), same as an actually-submitted order
                      does, but isLocked alone only covers the submitted
                      case; using it here left a still-draft book shared as
                      preview-only with no way to reach this button at all
                      (isPreview true, isLocked false ⇒ condition false). */}
                  {(!isPreview || isReadOnly) && bookData?.id && !isNarrow && shareCanComment !== false && (
                    <button
                      type="button"
                      className={styles.headerShareBtn}
                      onClick={() => {
                        if (showComments) {
                          closeComments();
                        } else {
                          setShowComments(true);
                        }
                        hideHeaderTooltip();
                      }}
                      onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("print:book_editor.open_comments", "Comments & Likes"))}
                      onMouseLeave={hideHeaderTooltip}
                      onFocus={(e) => showHeaderTooltip(e.currentTarget, t("print:book_editor.open_comments", "Comments & Likes"))}
                      onBlur={hideHeaderTooltip}
                      aria-label={t("print:book_editor.open_comments", "Comments & Likes")}
                    >
                      <MessageCircleHeart size={21} strokeWidth={2} />
                      {!!commentCount && (
                        <span className={styles.headerCommentBadge}>
                          {commentCount > 99 ? "99+" : commentCount}
                        </span>
                      )}
                    </button>
                  )}
                  {/* Owner only — orders.getActivity (ProjectActivityModal's
                      own query) is a protectedProcedure, no share-link guest
                      can call it. Same button reused by ProProjectsPage's
                      own Activity menu item and PrintUnitEditorPage's own
                      header — the project's whole guest-activity history,
                      not just this session's own. Desktop only, same as
                      Comments/Share here — the mobile equivalent lives in
                      BookEditorToolbar's own Options sheet. */}
                  {!shareToken && (!isPreview || isLocked) && bookData?.id && !isNarrow && (
                    <button
                      type="button"
                      className={styles.headerShareBtn}
                      onClick={() => {
                        setShowActivity(true);
                        hideHeaderTooltip();
                      }}
                      onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("print:book_editor.open_activity", "Activity"))}
                      onMouseLeave={hideHeaderTooltip}
                      onFocus={(e) => showHeaderTooltip(e.currentTarget, t("print:book_editor.open_activity", "Activity"))}
                      onBlur={hideHeaderTooltip}
                      aria-label={t("print:book_editor.open_activity", "Activity")}
                    >
                      <History size={18} strokeWidth={2.5} />
                      {!!activityCount && (
                        <span className={styles.headerCommentBadge}>
                          {activityCount > 99 ? "99+" : activityCount}
                        </span>
                      )}
                    </button>
                  )}
                  {!shareToken && (!isPreview || isLocked) && bookData?.id && (
                    <button
                      type="button"
                      className={styles.headerShareBtn}
                      onClick={() => {
                        setShowShareModal(true);
                        hideHeaderTooltip();
                      }}
                      onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("print:book_share.open_modal", "Share draft"))}
                      onMouseLeave={hideHeaderTooltip}
                      onFocus={(e) => showHeaderTooltip(e.currentTarget, t("print:book_share.open_modal", "Share draft"))}
                      onBlur={hideHeaderTooltip}
                      aria-label={t("print:book_share.open_modal", "Share draft")}
                    >
                      <Share2 size={18} strokeWidth={2.5} />
                    </button>
                  )}
                  {/* Same grouping recipe as AlbumPage's header: separates
                      the utility icons (Comments/Share) from the primary
                      Continue action instead of three same-row buttons with
                      no visual break between them. Only when both sides are
                      actually rendered — icons alone (isLocked, no Continue)
                      or Continue alone (isPreview, no icons) get no orphan
                      divider. */}
                  {!shareToken && !isPreview && !isLocked && bookData?.id && (
                    <span className={styles.actionsDivider} />
                  )}
                  {!shareToken && !isLocked && !isPreview && (
                    <button
                      type="button"
                      className={styles.headerContinue}
                      disabled={isLeavingEditor}
                      onClick={() => {
                        if (lowResPages.length > 0) {
                          setShowLowResConfirm(true);
                        } else {
                          proceedPastLowRes();
                        }
                      }}
                    >
                      <span>{t("print:book_step_selection.modes.edit.continue", "Continue")}</span>
                      <ChevronRight size={20} />
                    </button>
                  )}
                  {shareToken && !isReadOnly && !isPreview && (
                    // Shared review links don't auto-save — edits stay local
                    // until this is pressed (see BookManagerContext's
                    // isDirty/save). Disabled once there's nothing new to
                    // send. Hidden entirely once locked, rather than shown
                    // disabled — there's nothing left to save.
                    <button
                      type="button"
                      className={styles.headerContinue}
                      onClick={() => void handleSaveShared()}
                      disabled={!isDirty || isSaving}
                    >
                      {isSaving ? (
                        <Loader />
                      ) : (
                        <>
                          <Save size={16} />
                          <span>
                              {t("print:book_share.save", "Save")}
                          </span>
                        </>
                      )}
                    </button>
                  )}
            </>
        </div>

      </header>
      ))}

      {headerTooltip && createPortal(
        <div
          className={styles.headerTooltipBubble}
          style={{ position: "fixed", top: headerTooltip.top, left: headerTooltip.left }}
        >
          {headerTooltip.label}
        </div>,
        document.body,
      )}

      {!isSort && !isPreview && !showComments && (
        <div
          className={classNames(
            styles.summaryBarMobileOnly,
            !isAtTop && styles.summaryBarMobileOnly_hidden,
          )}
        >
          <ProductSummaryBar />
        </div>
      )}

      {isLocked && (
        <div className={classNames(styles.lockedBanner, !isAtTop && styles.lockedBanner_hidden)} role="status">
          <Lock size={16} className={styles.lockedBannerIcon} />
          <span className={styles.lockedBannerText}>
            {t("print:book_share.locked_title", "This book has been submitted")}
            {" : "}
            {t(
              "print:book_share.locked_sub",
              "It can still be shared and viewed, but no further changes can be made.",
            )}
          </span>
        </div>
      )}

      {hasRemoteUpdate && (
        <div className={classNames(styles.warningBannerCompact, !isAtTop && styles.warningBannerCompact_hidden)} role="alert">
          <AlertTriangle size={16} className={styles.warningBannerCompactIcon} />
          <span className={styles.warningBannerCompactText}>
            {t("print:book_editor.remote_update_title", "This book was updated elsewhere")}
            {" : "}
            {t(
              "print:book_editor.remote_update_sub",
              "Someone with a share link made changes. Refresh to see the latest version.",
            )}{" "}
            <button
              type="button"
              className={styles.warningBannerCompactLink}
              onClick={() => window.location.reload()}
            >
              {t("print:book_editor.remote_update_refresh", "Refresh")}
            </button>
          </span>
          <button
            className={styles.warningBannerCompactClose}
            onClick={onDismissRemoteUpdate}
            aria-label={t("common:close", "Close")}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Rendered inside <Content>/.bookSection now, not here — see
          ContentProps's own comment on why (so it only ever pushes
          BookEditor's canvas down, never BookSidebar). */}

      <DeletePagesOverlay
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        isMobile={isNarrow}
        initialSelected={deleteSeedIndex != null ? [deleteSeedIndex] : undefined}
      />

      {showLowResConfirm && (
        <div className={styles.confirmOverlay}>
          <div className={styles.warningModal} role="dialog" aria-modal="true">
            <div className={styles.warningModalHeader}>
              <div className={styles.warningIcon}>
                <AlertTriangle size={18} strokeWidth={2.5} />
              </div>
            </div>
            <div className={styles.warningModalBody}>
              <h2 className={styles.warningModalTitle}>
                Attention, certaines photos sont floues
              </h2>
              <p className={styles.warningModalSub}>
                {lowResPages.length > 1
                  ? `${lowResPages.length} photos risquent d'être floues à l'impression (${lowResPages.map((p) => p.label).join(", ")}). Vous pouvez continuer quand même ou revenir les modifier.`
                  : `Une photo risque d'être floue à l'impression (${lowResPages[0]?.label}). Vous pouvez continuer quand même ou revenir la modifier.`}
              </p>
              <div className={styles.warningModalActions}>
                <button
                  className={styles.warningModalCancel}
                  onClick={() => setShowLowResConfirm(false)}
                >
                  Revenir
                </button>
                <button
                  className={styles.warningModalOk}
                  onClick={() => {
                    setShowLowResConfirm(false);
                    proceedPastLowRes();
                  }}
                >
                  Continuer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showLeaveConfirm && (
        <div className={styles.confirmOverlay}>
          <div className={styles.warningModal} role="dialog" aria-modal="true">
            <div className={styles.warningModalHeader}>
              <div className={styles.warningIcon}>
                <AlertTriangle size={18} strokeWidth={2.5} />
              </div>
            </div>
            <div className={styles.warningModalBody}>
              <h2 className={styles.warningModalTitle}>
                {t("print:book_share.leave_confirm_title", "You have unsaved changes")}
              </h2>
              <p className={styles.warningModalSub}>
                {t(
                  "print:book_share.leave_confirm_sub",
                  "If you leave now, the photographer won't see the changes you just made.",
                )}
              </p>
              <div className={styles.leaveModalActions}>
                <button
                  className={styles.leaveSaveBtn}
                  onClick={() => void handleSaveAndLeave()}
                  disabled={isSaving}
                >
                  {isSaving ? <Loader /> : t("print:book_share.leave_save", "Save and leave")}
                </button>
                <button
                  className={styles.leaveDiscardBtn}
                  onClick={handleLeaveWithoutSaving}
                  disabled={isSaving}
                >
                  {t("print:book_share.leave_discard", "Leave without saving")}
                </button>
                <button
                  className={styles.warningModalCancel}
                  onClick={() => setShowLeaveConfirm(false)}
                  disabled={isSaving}
                >
                  {t("common:cancel", "Cancel")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <PaperFinishDialog
        isOpen={showPaperFinishConfirm}
        currentFinish={paperFinish}
        isSaving={setPaperFinish.isPending}
        onClose={() => setShowPaperFinishConfirm(false)}
        onValidate={(finish) => {
          if (!bookData?.id) return;
          setPaperFinish.mutate(
            { bookId: bookData.id, paperFinish: finish },
            {
              onSuccess: () => {
                setShowPaperFinishConfirm(false);
                if (!shareToken) void goToDelivery();
              },
            },
          );
        }}
      />

      <AnimatePresence>
        {showPhotoSelection && (
          <PhotoSelectionModal
            initialSelectedIds={curatedPhotoIds ?? Object.keys(photosById)}
            onConfirm={(photoIds) => {
              setCuratedPhotoIds(photoIds);
              dismissPhotoSelection();
              const bookIsEmpty =
                (book.frontCoverPage.photos?.filter(Boolean).length ?? 0) === 0 &&
                book.pages.every((p) => (p.photos?.filter(Boolean).length ?? 0) === 0);
              // Ask Smart fill vs manual instead of silently committing
              // every photo to a Magic Fill layout — see FillModeModal's
              // own doc.
              if (bookIsEmpty && photoIds.length > 0) setPendingFillPhotoIds(photoIds);
            }}
            onRemove={(photoIds) => {
              const base = curatedPhotoIds ?? Object.keys(photosById);
              const toRemove = new Set(photoIds);
              setCuratedPhotoIds(base.filter((id) => !toRemove.has(id)));
            }}
            onSkip={() => {
              // Skip means "I'm not selecting anything right now" — leave
              // the pool empty rather than falling back to the whole
              // library. The user picks via "Add photos" whenever they're
              // ready.
              setCuratedPhotoIds([]);
              dismissPhotoSelection();
            }}
            albumId={albumId ?? undefined}
          />
        )}
      </AnimatePresence>

      {pendingFillPhotoIds && (
        <FillModeModal
          photoCount={pendingFillPhotoIds.length}
          onSmartFill={() => {
            fillBook(pendingFillPhotoIds);
            setPendingFillPhotoIds(null);
          }}
          onManualFill={() => setPendingFillPhotoIds(null)}
          onClose={() => setPendingFillPhotoIds(null)}
        />
      )}

      {showShareModal && bookData?.id && (
        <ShareBookModal
          bookId={bookData.id}
          onClose={() => setShowShareModal(false)}
          isLocked={isLocked}
        />
      )}

      {showActivity && !shareToken && orderId && (
        <ProjectActivityModal
          orderId={orderId}
          productType="BOOK"
          onClose={() => setShowActivity(false)}
          onOpenPage={handleOpenPageFromActivity}
          desktopLayout="panel"
        />
      )}

      {shareToken && (
        <Toast
          message={shareToast?.message ?? null}
          onDismiss={() => setShareToast(null)}
          variant={shareToast?.variant ?? "success"}
        />
      )}

      {/* Same "Back to top" FAB as SharedAlbumPage's own — scrolls
          .bookEditor (this view's real scroll container) instead of
          window. Gated the same way as .summaryBarMobileOnly above: sort/
          preview don't scroll .bookEditor the normal way (its own track is
          display:none there), and Comments covers the canvas entirely. */}
      {!isSort && !isPreview && !showComments && (
        <button
          type="button"
          className={classNames(styles.scrollTopFab, !isAtTop && styles.scrollTopFab_visible)}
          onClick={scrollToTop}
          aria-label={t("common:scroll_to_top", "Back to top")}
        >
          <ArrowUp size={20} />
        </button>
      )}

      <Content
        showComments={showComments}
        onCloseComments={closeComments}
        commentsJumpTargetKey={commentsJumpTargetKey}
        commentsJumpView={commentsJumpView}
        showLowResBanner={showBanner}
        isAtTop={isAtTop}
        lowResPages={lowResPages}
        onDismissLowResBanner={() => setBannerDismissed(true)}
      />
    </div>
    </LayoutGroup>
    </BookEditorUIProvider>
  );
};
