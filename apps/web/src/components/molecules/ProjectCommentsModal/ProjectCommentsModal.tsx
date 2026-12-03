import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { X, MessageCircle, MessageCircleHeart, Heart } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";

import styles from "./ProjectCommentsModal.module.css";

type Props = {
  orderId: string;
  onClose: () => void;
  /** PHOTO_PRINT/BOOK only — gates the Likes tab below (orders.getActivity
   * is order-scoped; a project this modal opens for that isn't backed by
   * one of those two product types, e.g. a standalone album, has no
   * meaningful "likes" query to run here — see ProProjectsPage's own
   * identical gate on its Activity item). Undefined keeps this exactly the
   * single-thread "Comments" modal it always was — no tabs, no extra
   * query. */
  productType?: "PHOTO_PRINT" | "BOOK";
};

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ProjectCommentsModal = ({ orderId, onClose, productType }: Props) => {
  const { t } = useTranslation(["pro"]);
  // Same breakpoint/mobile-sheet recipe as ShareBookModal/ShareAlbumModal's
  // own share modals — a bottom sheet with a drag handle instead of a
  // centered card, which a comment thread (unbounded-length content, a
  // keyboard about to open under the input) needs even more than those do.
  const isMobile = useMedia("(max-width: 1023px)");
  const [isClosing, setIsClosing] = useState(false);
  const dragControls = useDragControls();
  // "Comments" here always means the general, project-wide notes below
  // (orders.getComments, pageIndex-less) — a different, simpler concept
  // than the per-photo/page guest comments the print/book editor's own
  // Comments & Likes panel shows (see PrintCommentsView/BookCommentsView).
  // "Likes" (new) reuses orders.getActivity's own "favorite" entries
  // instead — every guest like across the whole project, print-photo- or
  // book-page-scoped, same source ProjectActivityModal reads, just
  // filtered down to one type and shown without its own "Print N"/
  // "Page N" resolution (this modal has no per-target browsing to jump
  // into, so a precise reference isn't actionable here the way it is
  // there). Read-only on both tabs — no input row, no createComment
  // mutation — this quick-access modal is for glancing at guest feedback,
  // not for the pro to add their own; leaving a note for the client still
  // goes through the real editor's own Comments panel instead.
  const [threadView, setThreadView] = useState<"comments" | "likes">("comments");

  const { data: comments, isLoading } = trpc.orders.getComments.useQuery({ orderId });

  // Fetched as soon as the modal has a productType (not gated on threadView
  // === "likes") — the Likes tab's own count badge needs this before it's
  // ever been clicked, same as the Comments tab's badge already has its
  // count on load.
  const { data: activity, isLoading: activityLoading } = trpc.orders.getActivity.useQuery(
    { orderId },
    { enabled: !!productType },
  );
  const likes = (activity ?? []).filter((entry) => entry.type === "favorite");

  // Delayed close so the mobile sheet's slide-down (and, on desktop, a
  // fade-out) can play before the component actually unmounts — same
  // pattern as ShareBookModal's own handleClose.
  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => onClose(), 240);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) handleClose();
  };

  const thread = (
    <div className={styles.thread}>
      {isLoading ? (
        <p className={styles.emptyHint}>{t("project_comments.loading", "Loading…")}</p>
      ) : comments && comments.length > 0 ? (
        comments.map((comment) => (
          <div key={comment.id} className={styles.comment}>
            <div
              className={`${styles.avatar} ${
                comment.authorRole === "pro" ? styles.avatar_pro : styles.avatar_client
              }`}
            >
              {getInitials(comment.authorName)}
            </div>
            <div className={styles.commentBody}>
              <div className={styles.commentMeta}>
                <span className={styles.commentName}>{comment.authorName}</span>
                <span className={styles.commentDate}>
                  {formatDate(new Date(comment.createdAt))}
                </span>
              </div>
              <p className={styles.commentText}>{comment.content}</p>
            </div>
          </div>
        ))
      ) : (
        <p className={styles.emptyHint}>
          {t("project_comments.empty", "No comments yet — share this project to get feedback.")}
        </p>
      )}
    </div>
  );

  const likeItemLabel =
    productType === "BOOK"
      ? t("project_comments.liked_a_page", "liked a page")
      : t("project_comments.liked_a_print", "liked a print");

  const likesThread = (
    <div className={styles.thread}>
      {activityLoading ? (
        <p className={styles.emptyHint}>{t("project_comments.loading", "Loading…")}</p>
      ) : likes.length > 0 ? (
        likes.map((entry, i) => {
          const name = entry.guestName?.trim() || t("project_comments.anonymous_guest", "A guest");
          return (
            <div key={`${entry.type}-${entry.photoId ?? entry.pageIndex ?? ""}-${entry.createdAt}-${i}`} className={styles.comment}>
              <div className={`${styles.avatar} ${styles.avatar_client}`}>{getInitials(name)}</div>
              <div className={styles.commentBody}>
                <div className={styles.commentMeta}>
                  <span className={styles.commentName}>{name}</span>
                  <span className={styles.commentDate}>{formatDate(new Date(entry.createdAt))}</span>
                </div>
                <p className={styles.commentText}>{likeItemLabel}</p>
              </div>
            </div>
          );
        })
      ) : (
        <p className={styles.emptyHint}>
          {t("project_comments.no_likes", "No likes yet — share this project to get feedback.")}
        </p>
      )}
    </div>
  );

  // Only when there's actually a Likes tab to switch to (productType set) —
  // otherwise this stays the single plain "Comments & Likes"-titled header
  // it always was, no tab row at all. Same design-system primary-tabs
  // language as SidebarTabs.tsx's own default variant (the book editor's
  // Layout/Background/Text tabs) — one edge-to-edge bordered strip, square
  // corners, a border-right divider between segments (not gapped rounded
  // pills), the active segment solid-filled instead of picked out by a
  // floating highlight.
  const tabsRow = productType && (
    <div className={styles.threadTabs}>
      <button
        type="button"
        className={`${styles.threadTab} ${threadView === "comments" ? styles.threadTab_active : ""}`}
        onClick={() => setThreadView("comments")}
      >
        <MessageCircle
          size={14}
          className={styles.commentIcon}
          fill={threadView === "comments" ? "currentColor" : "none"}
        />
        {t("project_comments.tab_comments", "Comments")}
        {comments && comments.length > 0 && <span className={styles.threadTabBadge}>{comments.length}</span>}
      </button>
      <button
        type="button"
        className={`${styles.threadTab} ${threadView === "likes" ? styles.threadTab_active : ""}`}
        onClick={() => setThreadView("likes")}
      >
        <Heart
          size={14}
          className={styles.heartIcon}
          fill={threadView === "likes" ? "currentColor" : "none"}
        />
        {t("project_comments.tab_likes", "Likes")}
        {likes.length > 0 && <span className={styles.threadTabBadge}>{likes.length}</span>}
      </button>
    </div>
  );

  if (isMobile) {
    return createPortal(
      <>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: isClosing ? 0 : 1 }}
          transition={{ duration: 0.24, ease: "easeInOut" }}
          className={styles.mobileSheetOverlay}
          onClick={handleClose}
          aria-hidden
        />
        <motion.div
          initial={{ y: "100%", opacity: 0.95 }}
          animate={isClosing ? { y: "100%", opacity: 0.95 } : { y: 0, opacity: 1 }}
          transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
          drag="y"
          dragListener={false}
          dragControls={dragControls}
          dragConstraints={{ top: 0 }}
          dragElastic={{ top: 0, bottom: 0.5 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 60 || info.velocity.y > 200) handleClose();
          }}
          className={styles.mobileSheet}
          role="dialog"
          aria-modal="true"
        >
          {/* dragListener={false} + starting the drag only from here — the
              thread's own vertical scroll, and the input row's keyboard
              focus, could otherwise have a stray touch-move misread as a
              drag-to-dismiss on the whole sheet. */}
          <div
            className={styles.mobileSheetHandle}
            onPointerDown={(e) => dragControls.start(e)}
          />
          <div className={styles.header}>
            <span className={styles.headerTitle}>
              <MessageCircleHeart size={17} strokeWidth={2} />
              {t("project_comments.title", "Comments & Likes")}
            </span>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={handleClose}
              aria-label={t("close", "Close")}
            >
              <X size={18} />
            </button>
          </div>
          {tabsRow}
          {threadView === "comments" ? thread : likesThread}
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.modal} role="dialog" aria-modal="true">
        <div className={styles.header}>
          <span className={styles.headerTitle}>
            <MessageCircleHeart size={17} strokeWidth={2} />
            {t("project_comments.title", "Comments & Likes")}
          </span>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={handleClose}
            aria-label={t("close", "Close")}
          >
            <X size={18} />
          </button>
        </div>
        {tabsRow}
        {threadView === "comments" ? thread : likesThread}
      </div>
    </div>,
    document.body,
  );
};
