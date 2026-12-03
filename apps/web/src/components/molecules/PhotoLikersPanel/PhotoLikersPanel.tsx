import { useState } from "react";
import { createPortal } from "react-dom";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Heart, X } from "lucide-react";

import styles from "./PhotoLikersPanel.module.css";

export type PhotoLiker = {
  guestId: string;
  guestName: string | null;
  createdAt: string | Date;
};

type Props = {
  likers: PhotoLiker[] | undefined;
  isLoading: boolean;
  /** This browser's own anonymous guestId (getOrCreateGuestId) — when it
   * matches a row's own guestId, that row gets a "(you)" suffix so a guest
   * can spot their own like in the list. Omitted on the pro's own
   * (read-only, no guest identity of its own) instances. */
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

/** Read-only list of who favorited a photo — same centered-card chrome as
 * PhotoCommentsPanel's own desktop layout, minus the reply input (there's
 * nothing to reply to here), and the same draggable mobile bottom sheet
 * below max-width:1023px (see PhotoCommentsPanel's own identical recipe —
 * this used to only ever render the centered card, even on a guest's own
 * phone, which read as a stray desktop-modal on a surface every other
 * guest-facing dialog here already treats as a sheet). Guests who
 * favorited before guestName existed, or who dismissed the name prompt,
 * show as "Guest" — see photoFeedback.ts's guestName column. */
export const PhotoLikersPanel = ({ likers, isLoading, currentGuestId, onClose }: Props) => {
  const { t } = useTranslation(["albums", "common"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const dragControls = useDragControls();
  const [isClosing, setIsClosing] = useState(false);
  const count = likers?.length ?? 0;

  // Delayed close so the mobile sheet's slide-down (and the desktop
  // modal's own exit) can play before the component actually unmounts —
  // same recipe as PhotoCommentsPanel/ShareAlbumModal's own handleClose.
  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => onClose(), 240);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) handleClose();
  };

  const list = (
    <div className={styles.list}>
      {isLoading ? (
        <p className={styles.emptyHint}>{t("likers.loading", "Loading…")}</p>
      ) : count > 0 ? (
        likers!.map((liker) => {
          const name = liker.guestName?.trim() || t("likers.anonymous", "Guest");
          const isMe = !!currentGuestId && liker.guestId === currentGuestId;
          return (
            <div key={liker.guestId} className={styles.liker}>
              <div className={styles.avatar}>{getInitials(name)}</div>
              <div className={styles.likerBody}>
                <span className={styles.likerName}>
                  {name}
                  {isMe && ` ${t("likers.you_suffix", "(you)")}`}
                </span>
                <span className={styles.likerDate}>{formatDate(new Date(liker.createdAt))}</span>
              </div>
            </div>
          );
        })
      ) : (
        <p className={styles.emptyHint}>{t("likers.empty", "No likes yet.")}</p>
      )}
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
          aria-label={t("likers.title", "Likes")}
        >
          <div className={styles.mobileSheetHandle} onPointerDown={(e) => dragControls.start(e)} />
          <div className={styles.mobileSheetHeader}>
            <span className={styles.headerTitle}>
              <Heart size={16} strokeWidth={2} fill="currentColor" />
              {t("likers.title", "Likes")}
            </span>
            <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label={t("common:close", "Close")}>
              <X size={17} />
            </button>
          </div>
          {list}
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label={t("likers.title", "Likes")}>
        <div className={styles.header}>
          <span className={styles.headerTitle}>
            <Heart size={16} strokeWidth={2} fill="currentColor" />
            {t("likers.title", "Likes")}
          </span>
          <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label={t("common:close", "Close")}>
            <X size={17} />
          </button>
        </div>
        {list}
      </div>
    </div>,
    document.body,
  );
};
