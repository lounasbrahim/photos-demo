import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { UserRound, X, ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import styles from "./GuestNameModal.module.css";

type Props = {
  onSubmit: (name: string) => void;
  onClose: () => void;
  /** Whether *this* share link actually lets the guest change anything
   * (print/book: permission tier isn't "preview" and the order isn't
   * locked; album: canUpload || canRemove) — "editing" only belongs in the
   * description below when it's actually true for this link, not
   * unconditionally. Defaults false (the safe assumption for a caller that
   * hasn't been updated to pass it). */
  canEdit?: boolean;
  /** Whether this share allows commenting/liking at all (the same
   * `canComment` flag that gates both — see assertCanComment's own doc
   * comment in *.service.ts) — "commenting, and liking" only belongs in the
   * description, and the second sentence about visibility only makes sense
   * at all, when this is true. Defaults false. */
  canComment?: boolean;
};

/** One-time name prompt — shown proactively the moment a guest opens a
 * shared print/book/album (SharedPrintPage/SharedBookPage/SharedAlbumPage's
 * own identical trigger), or lazily the first time they tap a heart/leave a
 * comment before that action can go out, whichever comes first. Same
 * "name-once, then reuse silently" identity as PhotoCommentsPanel/
 * SharedCommentsPanel's own inline prompt (see guestName.ts, the storage
 * key both now share), just surfaced here as its own small modal instead —
 * a plain page-open has no existing form context to attach one to, and a
 * heart tap didn't either. Same draggable mobile bottom sheet as
 * PhotoCommentsPanel/PhotoLikersPanel below max-width:1023px — this used to
 * always be the centered card, even on the phone a guest actually opened
 * the link from. */
export const GuestNameModal = ({ onSubmit, onClose, canEdit = false, canComment = false }: Props) => {
  const { t } = useTranslation(["albums", "common"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const dragControls = useDragControls();
  const [isClosing, setIsClosing] = useState(false);
  const [name, setName] = useState("");

  // "viewing" always applies (that's the one thing every share tier allows)
  // — "editing"/"commenting, and liking" only join the list when this
  // particular share link actually grants that capability. Oxford-comma
  // joined by hand rather than Intl.ListFormat, matching how every other
  // string in this component is built (plain literals through t(), no
  // separate translation resource files backing this app yet — see this
  // component's own callers).
  const capabilities = [t("guest_name.cap_viewing", "viewing")];
  if (canEdit) capabilities.push(t("guest_name.cap_editing", "editing"));
  if (canComment) capabilities.push(t("guest_name.cap_commenting", "commenting"), t("guest_name.cap_liking", "liking"));
  const capabilityList =
    capabilities.length === 1
      ? capabilities[0]
      : capabilities.length === 2
        ? `${capabilities[0]} and ${capabilities[1]}`
        : `${capabilities.slice(0, -1).join(", ")}, and ${capabilities[capabilities.length - 1]}`;

  // Delayed close so the mobile sheet's slide-down can play before the
  // component actually unmounts — same recipe as PhotoCommentsPanel/
  // PhotoLikersPanel's own handleClose.
  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => onClose(), 240);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) handleClose();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  const header = (
    <div className={styles.header}>
      <div className={styles.headerLeft}>
        <div className={styles.iconBadge}>
          <UserRound size={18} strokeWidth={2.5} />
        </div>
        <h2 className={styles.title}>{t("guest_name.title", "What's your name?")}</h2>
      </div>
      <button
        type="button"
        className={styles.closeBtn}
        onClick={handleClose}
        aria-label={t("common:close", "Close")}
      >
        <X size={18} />
      </button>
    </div>
  );

  const body = (
    <form className={styles.body} onSubmit={handleSubmit}>
      <p className={styles.sub}>
        {t("guest_name.desc_main", "The owner will know who's {{capabilityList}}.", { capabilityList })}
        {canComment && (
          <>
            {" "}
            {t(
              "guest_name.desc_visible",
              "Your comments and likes will also be visible to everyone else with the link.",
            )}
          </>
        )}
      </p>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t("guest_name.label", "Your name")}</span>
        <input
          type="text"
          className={styles.input}
          placeholder={t("guest_name.placeholder", "ex: Sarah")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          required
        />
      </div>

      <button type="submit" className={styles.primaryBtn} disabled={!name.trim()}>
        {t("guest_name.submit", "Continue")}
        <ArrowRight size={18} strokeWidth={2.5} />
      </button>
    </form>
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
          <div className={styles.mobileSheetHandle} onPointerDown={(e) => dragControls.start(e)} />
          {header}
          {body}
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.modal} role="dialog" aria-modal="true">
        {header}
        {body}
      </div>
    </div>,
    document.body,
  );
};
