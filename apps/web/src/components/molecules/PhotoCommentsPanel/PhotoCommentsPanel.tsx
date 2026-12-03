import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { MessageCircle, X, Send } from "lucide-react";
import { getSavedGuestName, saveGuestName } from "@/locales/lib/guestName";

import styles from "./PhotoCommentsPanel.module.css";

export type PhotoFeedbackComment = {
  id: string;
  authorName: string;
  authorRole: "pro" | "client";
  content: string;
  createdAt: string | Date;
  /** Null for the pro's own comments and for rows predating this column
   * (comments.ts's own doc comment) — compared against currentGuestId
   * below to tag a guest's own comment "(you)". */
  guestId?: string | null;
};

type Props = {
  comments: PhotoFeedbackComment[] | undefined;
  isLoading: boolean;
  /** Guest instances pass true (a name-once + input row renders); the
   * pro's own (read-only, v1) instances pass false and only the thread
   * itself shows. */
  canReply: boolean;
  isSubmitting?: boolean;
  onSubmit?: (authorName: string, content: string) => void;
  /** Fired the first time this guest's name gets saved (first-ever
   * comment) — the caller's own like/favorite flow keeps a *separate*
   * guestName state of its own (seeded from localStorage once, at mount),
   * so without this it never learns a name saved from in here, and still
   * prompts for one again on the next like. Omit for the pro's own
   * (canReply=false) read-only instances, which have no such flow. */
  onGuestNameSaved?: (name: string) => void;
  /** This browser's own anonymous guestId (getOrCreateGuestId) — a
   * comment whose own guestId matches gets a "(you)" suffix. Omitted on
   * the pro's own (canReply=false) instances, which have no guest
   * identity of their own to compare against. */
  currentGuestId?: string;
  onClose: () => void;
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

/** Per-photo comment thread — a centered card on desktop, a draggable
 * bottom sheet on mobile, same split (and same drag-to-dismiss recipe) as
 * ShareAlbumModal. Name-capture/submit logic mirrors SharedCommentsPanel's
 * own proven pattern (visitor typed once, cached in localStorage, reused
 * silently after). */
export const PhotoCommentsPanel = ({
  comments,
  isLoading,
  canReply,
  isSubmitting = false,
  onSubmit,
  onGuestNameSaved,
  currentGuestId,
  onClose,
}: Props) => {
  const isMobile = useMedia("(max-width: 1023px)");
  const dragControls = useDragControls();
  const [isClosing, setIsClosing] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [content, setContent] = useState("");

  useEffect(() => {
    if (!canReply) return;
    setSavedName(getSavedGuestName());
  }, [canReply]);

  // Delayed close so the mobile sheet's slide-down (and the desktop
  // modal's own exit) can play before the component actually unmounts —
  // same recipe as ShareAlbumModal's handleClose.
  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => onClose(), 240);
  };

  const handleSend = () => {
    const trimmedContent = content.trim();
    if (!trimmedContent || isSubmitting) return;

    const authorName = savedName ?? nameDraft.trim();
    if (!authorName) return;

    if (!savedName) {
      saveGuestName(authorName);
      setSavedName(authorName);
      onGuestNameSaved?.(authorName);
    }

    onSubmit?.(authorName, trimmedContent);
    setContent("");
  };

  const count = comments?.length ?? 0;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) handleClose();
  };

  const thread = (
    <div className={styles.thread}>
      {isLoading ? (
        <p className={styles.emptyHint}>Loading…</p>
      ) : count > 0 ? (
        comments!.map((comment) => (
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
                <span className={styles.commentName}>
                  {comment.authorName}
                  {!!currentGuestId && comment.guestId === currentGuestId && " (you)"}
                </span>
                <span className={styles.commentDate}>{formatDate(new Date(comment.createdAt))}</span>
              </div>
              <p className={styles.commentText}>{comment.content}</p>
            </div>
          </div>
        ))
      ) : (
        <p className={styles.emptyHint}>
          {canReply ? "No comments yet — leave the first one." : "No comments yet."}
        </p>
      )}
    </div>
  );

  const inputArea = canReply && (
    <div className={styles.inputArea}>
      {!savedName && (
        <input
          type="text"
          className={styles.nameInput}
          placeholder="Your name"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
        />
      )}
      <div className={styles.inputRow}>
        <input
          type="text"
          className={styles.input}
          placeholder="Love this one! Let's use it for the album cover!"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSend();
          }}
          autoFocus
        />
        <button
          type="button"
          className={styles.sendBtn}
          onClick={handleSend}
          disabled={!content.trim() || isSubmitting || (!savedName && !nameDraft.trim())}
          aria-label="Send"
        >
          <Send size={16} strokeWidth={2.5} />
        </button>
      </div>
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
          aria-label="Comments"
        >
          {/* dragListener={false} + starting the drag only from here — the
              text input/send button further down could otherwise have a
              stray touch-move misread as a drag-to-dismiss on the sheet. */}
          <div className={styles.mobileSheetHandle} onPointerDown={(e) => dragControls.start(e)} />
          <div className={styles.mobileSheetHeader}>
            <span className={styles.headerTitle}>
              <MessageCircle size={16} strokeWidth={2} />
              Comments
            </span>
            <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label="Close">
              <X size={17} />
            </button>
          </div>
          {thread}
          {inputArea}
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label="Comments">
        <div className={styles.header}>
          <span className={styles.headerTitle}>
            <MessageCircle size={16} strokeWidth={2} />
            Comments
          </span>
          <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        {thread}
        {inputArea}
      </div>
    </div>,
    document.body,
  );
};
