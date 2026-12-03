import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { X, Link2, Link2Off, Copy, Check, RefreshCw, Share2, Pencil, ImagePlus, Trash2, CalendarClock, Bell, Heart, Lock, Eye, EyeOff } from "lucide-react";
import { classNames } from "@hubside/ui";
import { trpc } from "@/locales/lib/trpc";
import { useAuthentication } from "@/components/providers";
import { ShareSendOptions } from "../ShareSendOptions/ShareSendOptions";
import { buildShareUrl } from "@/locales/lib/shareUrl";

import styles from "./ShareAlbumModal.module.css";

type Props = {
  albumId: string;
  onClose: () => void;
};

// "never" | number of days from now — the select only offers discrete
// presets (matching the design system's expiration picker), so an existing
// custom date just gets bucketed to the nearest one below rather than
// exposing a raw date picker.
type ExpirationOption = "never" | "7" | "30" | "90";

function expirationToDate(option: ExpirationOption): Date | null {
  if (option === "never") return null;
  return new Date(Date.now() + Number(option) * 24 * 60 * 60 * 1000);
}

function dateToExpirationOption(expiresAt: Date | string | null): ExpirationOption {
  if (!expiresAt) return "never";
  const daysLeft = (new Date(expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
  const presets: ExpirationOption[] = ["7", "30", "90"];
  return presets.reduce((closest, option) =>
    Math.abs(Number(option) - daysLeft) < Math.abs(Number(closest) - daysLeft) ? option : closest,
  );
}

export const ShareAlbumModal = ({ albumId, onClose }: Props) => {
  const { t } = useTranslation(["albums"]);
  const { isPro } = useAuthentication();
  // Only pro/studio accounts share albums with actual clients — a regular
  // user sharing with friends/family shouldn't see business-y "Client"
  // wording, so this swaps to the neutral "Recipient" for them.
  const recipientLabel = isPro
    ? t("share_modal.role_client", "Client")
    : t("share_modal.role_recipient", "Recipient");
  // Same breakpoint/mobile-sheet recipe as ShareBookModal's "Share draft"
  // modal — a bottom sheet with a drag handle instead of a centered card.
  const isMobile = useMedia("(max-width: 1023px)");
  const [isClosing, setIsClosing] = useState(false);
  const dragControls = useDragControls();
  const [copied, setCopied] = useState(false);
  const [revoked, setRevoked] = useState(false);
  // Master switch — "can edit the album at all" — with add/remove as
  // independent sub-checkboxes revealed underneath once it's on (a client
  // can be allowed to remove photos regardless of whether they can also
  // add them, see the schema comment on album_shares.canRemove, so these
  // stay two separate booleans rather than one linear permission tier).
  const [canEdit, setCanEdit] = useState(false);
  // Starts false to match canEdit's own off default — handleToggleEdit
  // flips this to true the moment the pro actually turns editing on, so a
  // brand-new share created without touching any toggle still comes out
  // preview-only (matching what the master switch visually shows) instead
  // of silently defaulting to add_photos underneath it.
  const [canAdd, setCanAdd] = useState(false);
  const [canRemove, setCanRemove] = useState(false);
  // Independent of edit/remove above — a guest can pick favorites and
  // leave comments on a plain view-only link too (that's the whole point
  // of proofing), so this isn't nested under canEdit's sub-options.
  const [canComment, setCanComment] = useState(true);
  const [expiration, setExpiration] = useState<ExpirationOption>("never");
  // Stored preference only — actually emailing/notifying on each change
  // isn't implemented yet, this just persists what the pro chose.
  const [notifyOnChange, setNotifyOnChange] = useState(false);
  // Whether the link requires a password to open. The actual password is
  // never round-tripped from the server (only its hash is stored), so
  // toggling this on for an already-protected link starts from an empty
  // field — typing + blurring sets a *new* password, it can't show the
  // existing one back.
  const [passwordProtected, setPasswordProtected] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // Once a password is actually set on the link, the input/Apply pair
  // collapses into a compact "Password set" tag with a Change link —
  // otherwise the same plain bordered input would just sit there forever
  // with no indication it already did its job. Explicit "reveal" state
  // (not just "input is empty") so Change can bring the input back even
  // though a password is already set.
  const [revealPasswordInput, setRevealPasswordInput] = useState(false);
  const utils = trpc.useUtils();

  const { data: existingShare, isLoading: shareLoading } =
    trpc.albums.getShare.useQuery(
      { albumId },
      { enabled: !!albumId },
    );

  // Sync local toggle state once the existing link (if any) loads — after
  // that, the toggles themselves are the source of truth until this modal
  // closes. hasSyncedRef enforces the "once" part: every toggle here
  // (including handleSubmitPassword below) invalidates getShare and
  // triggers a refetch, which used to re-run this whole effect on *every*
  // save — for passwordProtected specifically that meant Apply immediately
  // flipping the field back to whatever the just-completed refetch
  // happened to carry, collapsing the input+button right after clicking
  // Apply. The other toggles never showed this since resyncing them to the
  // value they already held was a visual no-op; password's own visibility
  // depending on this same effect is what made it visible.
  const hasSyncedRef = useRef(false);
  useEffect(() => {
    if (!existingShare || hasSyncedRef.current) return;
    hasSyncedRef.current = true;
    const add = existingShare.permission === "add_photos";
    setCanAdd(add);
    setCanRemove(existingShare.canRemove);
    setCanEdit(add || existingShare.canRemove);
    setCanComment(existingShare.canComment);
    setExpiration(dateToExpirationOption(existingShare.expiresAt));
    setNotifyOnChange(existingShare.notifyOnChange);
    setPasswordProtected(!!existingShare.passwordHash);
  }, [existingShare]);

  const createShare = trpc.albums.createShare.useMutation({
    onSuccess: () => {
      setRevoked(false);
      utils.albums.getShare.invalidate({ albumId });
    },
    onError: () => utils.albums.getShare.invalidate({ albumId }),
  });

  const updateShare = trpc.albums.updateShare.useMutation({
    onSuccess: () => utils.albums.getShare.invalidate({ albumId }),
    onError: () => {
      if (existingShare) {
        const add = existingShare.permission === "add_photos";
        setCanAdd(add);
        setCanRemove(existingShare.canRemove);
        setCanEdit(add || existingShare.canRemove);
        setCanComment(existingShare.canComment);
        setExpiration(dateToExpirationOption(existingShare.expiresAt));
        setNotifyOnChange(existingShare.notifyOnChange);
        setPasswordProtected(!!existingShare.passwordHash);
      }
      utils.albums.getShare.invalidate({ albumId });
    },
  });

  const revokeShare = trpc.albums.revokeShare.useMutation({
    onSuccess: () => {
      createShare.reset();
      setCopied(false);
      setRevoked(true);
      setPasswordProtected(false);
      setPassword("");
      setRevealPasswordInput(false);
      utils.albums.getShare.invalidate({ albumId });
    },
  });

  const activeToken = revoked ? null : createShare.data?.token ?? existingShare?.token;
  const shareUrl = activeToken
    ? buildShareUrl(`/album/shared/${activeToken}`)
    : null;
  const isBusy = createShare.isPending || updateShare.isPending || revokeShare.isPending;
  const needsNewPassword = passwordProtected && (!shareUrl || !existingShare?.passwordHash) && !password.trim();
  const mutationError = createShare.error ?? updateShare.error ?? revokeShare.error;

  // Once a link exists, toggling updates it in place (same token — a link
  // the client already has keeps working) instead of "renew" semantics,
  // which mint a brand new token.
  const handleToggleAdd = (next: boolean) => {
    if (isBusy) return;
    setCanAdd(next);
    if (shareUrl) {
      updateShare.mutate({ albumId, permission: next ? "add_photos" : "preview" });
    }
  };

  const handleToggleRemove = (next: boolean) => {
    if (isBusy) return;
    setCanRemove(next);
    if (shareUrl) {
      updateShare.mutate({ albumId, canRemove: next });
    }
  };

  const handleToggleComment = (next: boolean) => {
    if (isBusy) return;
    setCanComment(next);
    if (shareUrl) {
      updateShare.mutate({ albumId, canComment: next });
    }
  };

  // Turning edit off collapses both sub-permissions back to view-only;
  // turning it on defaults to "can add" (the common case), leaving
  // "can remove" for the pro to opt into explicitly.
  const handleToggleEdit = (next: boolean) => {
    if (isBusy) return;
    setCanEdit(next);
    setCanAdd(next);
    if (!next) setCanRemove(false);
    if (shareUrl) {
      updateShare.mutate({
        albumId,
        permission: next ? "add_photos" : "preview",
        canRemove: next ? canRemove : false,
      });
    }
  };

  const handleChangeExpiration = (next: ExpirationOption) => {
    if (isBusy) return;
    setExpiration(next);
    if (shareUrl) {
      updateShare.mutate({ albumId, expiresAt: expirationToDate(next) });
    }
  };

  const handleToggleNotify = (next: boolean) => {
    if (isBusy) return;
    setNotifyOnChange(next);
    if (shareUrl) {
      updateShare.mutate({ albumId, notifyOnChange: next });
    }
  };

  // Turning it off clears the stored password right away (same immediate-
  // update convention as every other toggle here); turning it on just
  // reveals the input below — nothing is sent until a password is actually
  // typed (handleSubmitPassword), since an empty string isn't a valid
  // password to protect the link with.
  const handleTogglePassword = (next: boolean) => {
    if (isBusy) return;
    setPasswordProtected(next);
    setRevealPasswordInput(false);
    if (!next) {
      setPassword("");
      if (shareUrl) updateShare.mutate({ albumId, password: null });
    }
  };

  const handleSubmitPassword = () => {
    if (!password.trim() || isBusy || shareLoading) return;
    if (!shareUrl) {
      createShare.mutate({
        albumId,
        permission: canAdd ? "add_photos" : "preview",
        canRemove,
        expiresAt: expirationToDate(expiration) ?? undefined,
        notifyOnChange,
        canComment,
        password: password.trim(),
      });
      return;
    }
    updateShare.mutate(
      { albumId, password: password.trim() },
      { onSuccess: () => { setPassword(""); setRevealPasswordInput(false); } },
    );
  };

  const handleCreate = () => {
    if (isBusy || shareLoading || needsNewPassword) return;
    createShare.mutate({
      albumId,
      permission: canAdd ? "add_photos" : "preview",
      canRemove,
      expiresAt: expirationToDate(expiration) ?? undefined,
      notifyOnChange,
      canComment,
      password: passwordProtected && password.trim() ? password.trim() : undefined,
    });
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Delayed close so the mobile sheet's slide-down and the desktop
  // modal's fade-out can play before the component actually unmounts.
  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => onClose(), 240);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isBusy) handleClose();
  };

  const permissionsSection = (
    <div className={styles.permissionsSection}>
      <p className={styles.permissionsLabel}>{t("share_modal.permissions", "Permissions")}</p>
      <div className={styles.optionRow}>
        <span
          className={styles.optionLabel}
          onClick={() => !isBusy && handleToggleEdit(!canEdit)}
        >
          <Pencil size={14} className={styles.optionIcon} />
          <span className={styles.optionText}>
            {t("share_modal.allow_edit", "{{role}} can edit album", { role: recipientLabel })}
            <small>{t("share_modal.allow_edit_hint", "Change layout, cover, and album details")}</small>
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={canEdit}
          disabled={isBusy}
          className={styles.wtoggle}
          data-checked={canEdit}
          onClick={() => handleToggleEdit(!canEdit)}
        >
          <span className={styles.wtoggleKnob} />
        </button>
      </div>

      {canEdit && (
        <div className={styles.subOptions}>
          <div className={styles.optionRow}>
            <span
              className={styles.optionLabel}
              onClick={() => !shareLoading && handleToggleAdd(!canAdd)}
            >
              <ImagePlus size={14} className={styles.optionIcon} />
              <span className={styles.optionText}>
                {t("share_modal.allow_add", "{{role}} can add photos", { role: recipientLabel })}
                <small>{t("share_modal.allow_add_hint", "Upload new photos to the album")}</small>
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={canAdd}
              disabled={isBusy}
              className={styles.wtoggle}
              data-checked={canAdd}
              onClick={() => handleToggleAdd(!canAdd)}
            >
              <span className={styles.wtoggleKnob} />
            </button>
          </div>
          <div className={styles.optionRow}>
            <span
              className={styles.optionLabel}
              onClick={() => !shareLoading && handleToggleRemove(!canRemove)}
            >
              <Trash2 size={14} className={styles.optionIcon} />
              <span className={styles.optionText}>
                {t("share_modal.allow_remove", "{{role}} can remove photos", { role: recipientLabel })}
                <small>{t("share_modal.allow_remove_hint", "Delete photos from the album")}</small>
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={canRemove}
              disabled={isBusy}
              className={styles.wtoggle}
              data-checked={canRemove}
              onClick={() => handleToggleRemove(!canRemove)}
            >
              <span className={styles.wtoggleKnob} />
            </button>
          </div>
        </div>
      )}

      {/* Its own row below a divider, not nested under canEdit's
          sub-options — liking/commenting makes sense on a plain view-only
          link too, so it isn't gated behind "can edit"; the divider is
          what actually makes that independence read as such instead of
          just another row in the same edit-permissions group. */}
      <div className={styles.permissionsDivider} />
      <div className={styles.optionRow}>
        <span
          className={styles.optionLabel}
          onClick={() => !shareLoading && handleToggleComment(!canComment)}
        >
          <Heart size={14} className={styles.optionIcon} />
          <span className={styles.optionText}>
            {t("share_modal.allow_comment", "{{role}} can like and comment", { role: recipientLabel })}
            <small>{t("share_modal.allow_comment_hint", "Leave likes and comments on individual photos")}</small>
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={canComment}
          disabled={isBusy}
          className={styles.wtoggle}
          data-checked={canComment}
          onClick={() => handleToggleComment(!canComment)}
        >
          <span className={styles.wtoggleKnob} />
        </button>
      </div>
    </div>
  );

  const optionsSection = (
    <div className={styles.optionsSection}>
      <p className={styles.optionsLabel}>{t("share_modal.options", "Options")}</p>
      <div className={styles.optionRow}>
        <span className={styles.optionLabel}>
          <CalendarClock size={14} className={styles.optionIcon} />
          <span className={styles.optionText}>
            {t("share_modal.expiration", "Gallery expiration")}
            <small>{t("share_modal.expiration_hint", "Automatic reminder 7 days before")}</small>
          </span>
        </span>
        <select
          className={styles.optionSelect}
          value={expiration}
          disabled={isBusy}
          onChange={(e) => handleChangeExpiration(e.target.value as ExpirationOption)}
        >
          <option value="never">{t("share_modal.expiration_never", "Never")}</option>
          <option value="7">{t("share_modal.expiration_days", "{{count}} days", { count: 7 })}</option>
          <option value="30">{t("share_modal.expiration_days", "{{count}} days", { count: 30 })}</option>
          <option value="90">{t("share_modal.expiration_days", "{{count}} days", { count: 90 })}</option>
        </select>
      </div>
      <div className={styles.optionRow}>
        <span className={styles.optionLabel}>
          <Bell size={14} className={styles.optionIcon} />
          <span className={styles.optionText}>
            {t("share_modal.notify", "Notify on every change")}
            <small>{t("share_modal.notify_hint", "Email + in-app notification")}</small>
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={notifyOnChange}
          disabled={isBusy}
          className={styles.wtoggle}
          data-checked={notifyOnChange}
          onClick={() => handleToggleNotify(!notifyOnChange)}
        >
          <span className={styles.wtoggleKnob} />
        </button>
      </div>
      {/* May be enabled before the first link is created; handleCreate sends
          the entered password so protection is active immediately. */}
      <div className={classNames(styles.optionRow)}>
        <span
          className={styles.optionLabel}
          onClick={() => !isBusy && handleTogglePassword(!passwordProtected)}
        >
          <Lock size={14} className={styles.optionIcon} />
          <span className={styles.optionText}>
            {t("share_modal.password_protect", "Password protect")}
            <small>{t("share_modal.password_protect_hint", "Require a password to open this link")}</small>
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={passwordProtected}
          disabled={isBusy}
          className={styles.wtoggle}
          data-checked={passwordProtected}
          onClick={() => handleTogglePassword(!passwordProtected)}
        >
          <span className={styles.wtoggleKnob} />
        </button>
      </div>
      {/* Not wrapped in .subOptions (unlike canAdd/canRemove above) — that
          indented/left-bordered treatment is for options nested *under*
          another toggle's own meaning (add/remove only apply once edit is
          on). Password protect's field/badge is this toggle's own direct
          content, not a nested sub-choice — same flat placement
          ShareOrderModal/ShareBookModal's own passwordToggle uses. */}
      {passwordProtected && (
        existingShare?.passwordHash && !revealPasswordInput ? (
          <div className={styles.passwordSetRow}>
            <span className={styles.passwordSetTag}>
              <Check size={12} strokeWidth={3} />
              {t("share_modal.password_set", "Password set")}
            </span>
            <button
              type="button"
              className={styles.passwordChangeBtn}
              onClick={() => setRevealPasswordInput(true)}
            >
              {t("share_modal.password_change_cta", "Change")}
            </button>
          </div>
        ) : (
          <div className={styles.passwordFieldGroup}>
            {/* Same floating-label field recipe as the login form
                (HomePage.module.css's own .field/.fieldLabel/.fieldIcon/
                .input/.passwordToggle) — Lock icon, label notched into
                the top border, eye toggle — rather than a plain bordered
                input. */}
            <div className={styles.passwordField}>
              <Lock size={18} className={styles.passwordFieldIcon} strokeWidth={2} />
              <input
                type={showPassword ? "text" : "password"}
                name="sharePassword"
                aria-label={t("share_modal.password_label", "Share password")}
                maxLength={200}
                className={styles.passwordFieldInput}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleSubmitPassword())}
                placeholder={
                  existingShare?.passwordHash
                    ? t("share_modal.password_change_placeholder", "Enter a new password to change it")
                    : t("share_modal.password_placeholder", "Enter a password")
                }
                autoFocus={revealPasswordInput}
                disabled={isBusy}
              />
              <button
                type="button"
                className={styles.passwordFieldToggle}
                onClick={() => setShowPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showPassword ? t("share_modal.hide_password", "Hide password") : t("share_modal.show_password", "Show password")}
              >
                {showPassword ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
              </button>
            </div>
            <button
              type="button"
              className={styles.passwordApplyBtn}
              onClick={handleSubmitPassword}
              disabled={isBusy || !password.trim()}
            >
              {updateShare.isPending ? t("share_modal.password_applying", "Applying...") : t("share_modal.password_apply", "Apply")}
            </button>
          </div>
        )
      )}
    </div>
  );

  const title = t("share_album", "Share Album");
  const subtitle = t(
    "share_modal.subtitle",
    "Anyone with this link can view this album — no account needed.",
  );

  const actions = !shareUrl ? (
    <button
      className={styles.primaryBtn}
      onClick={handleCreate}
      disabled={isBusy || shareLoading || needsNewPassword}
    >
      <Link2 size={18} strokeWidth={2.5} />
      {createShare.isPending
        ? t("share_modal.creating", "Creating...")
        : revoked
          ? t("share_modal.create_new_link", "Create new share link")
          : t("create_link", "Create Share Link")}
    </button>
  ) : (
    <div className={styles.linkSection}>
      <div className={styles.linkBox}>
        <input
          type="text"
          value={shareUrl}
          readOnly
          className={styles.linkInput}
          onFocus={(e) => e.target.select()}
        />
        <button
          className={styles.copyBtn}
          onClick={handleCopy}
          aria-label={copied ? t("copied", "Copied!") : t("copy", "Copy")}
        >
          {copied ? <Check size={14} strokeWidth={2.5} /> : <Copy size={14} strokeWidth={2.5} />}
          {copied ? t("copied", "Copied!") : t("copy", "Copy")}
        </button>
      </div>

      <div className={styles.linkActions}>
        <button
          className={styles.renewBtn}
          onClick={handleCreate}
          disabled={isBusy || shareLoading || needsNewPassword}
        >
          <RefreshCw size={14} strokeWidth={2.5} className={createShare.isPending ? styles.spinning : ""} />
          {t("share_modal.generate_new_link", "Generate new link")}
        </button>
        <button
          className={styles.revokeBtn}
          onClick={() => revokeShare.mutate({ albumId })}
          disabled={revokeShare.isPending}
        >
          <Link2Off size={14} strokeWidth={2.5} />
          {revokeShare.isPending
            ? t("share_modal.revoking", "Revoking...")
            : t("share_modal.revoke_link", "Revoke link")}
        </button>
      </div>

      <ShareSendOptions shareUrl={shareUrl} shareText={t("share_modal.share_message", "Check out this photo gallery")} />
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
          onClick={() => !isBusy && handleClose()}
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
            if ((info.offset.y > 60 || info.velocity.y > 200) && !isBusy) {
              handleClose();
            }
          }}
          className={styles.mobileSheet}
          role="dialog"
          aria-modal="true"
        >
          {/* dragListener={false} + starting the drag only from here — any
              focusable control further down (the link input, toggles,
              select) could otherwise have a stray touch-move misread as a
              drag-to-dismiss on the whole sheet. */}
          <div
            className={styles.mobileSheetHandle}
            onPointerDown={(e) => dragControls.start(e)}
          />
          <div className={styles.mobileSheetHeader}>
            <span className={styles.mobileSheetTitle}>{title}</span>
            <button
              className={styles.closeBtn}
              onClick={handleClose}
              disabled={isBusy}
              aria-label={t("share_modal.close_aria", "Close")}
            >
              <X size={18} />
            </button>
          </div>
          <div className={styles.mobileSheetDivider} />

          <p className={styles.modalSub}>{subtitle}</p>
          {permissionsSection}
          {optionsSection}
          {mutationError && <p role="alert" className={styles.modalSub}>{mutationError.message}</p>}
          {actions}
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.modal} role="dialog" aria-modal="true">
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderLeft}>
            <div className={styles.shareIcon}>
              <Share2 size={18} strokeWidth={2.5} />
            </div>
            <h2 className={styles.modalTitle}>{title}</h2>
          </div>
          <button
            className={styles.closeBtn}
            onClick={handleClose}
            disabled={isBusy}
            aria-label={t("share_modal.close_aria", "Close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.body}>
          <p className={styles.modalSub}>{subtitle}</p>

          {permissionsSection}
          {optionsSection}
          {mutationError && <p role="alert" className={styles.modalSub}>{mutationError.message}</p>}
          {actions}
        </div>
      </div>
    </div>,
    document.body,
  );
};
