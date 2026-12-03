import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { X, Link2, Link2Off, Copy, Check, RefreshCw, Share2, Heart, Eye, ImagePlus, Pencil, Lock, EyeOff } from "lucide-react";
import { classNames } from "@hubside/ui";
import { trpc } from "@/locales/lib/trpc";
import { ShareSendOptions } from "../ShareSendOptions/ShareSendOptions";
import { buildShareUrl } from "@/locales/lib/shareUrl";

import styles from "./ShareOrderModal.module.css";

type Props = {
  orderId: string;
  onClose: () => void;
  /** Once a print order is submitted, editing is blocked server-side for
   * everyone (OrdersService.assertOrderEditable) — the owner included. Any
   * link shared from then on can only ever behave as view-only, so there's
   * nothing real for the permission picker to offer: hide it and always
   * create "preview" links instead of showing a choice that wouldn't do
   * anything. Same convention as ShareBookModal's own isLocked prop. */
  isLocked?: boolean;
};

// Same locally-declared convention as PrintUnitEditorPage.tsx's own
// SharePermission — the web app has no direct dependency on @photos/db to
// import the real enum type from.
type SharePermission = "preview" | "add_photos" | "edit";

export const ShareOrderModal = ({ orderId, onClose, isLocked }: Props) => {
  const { t } = useTranslation(["print"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const [copied, setCopied] = useState(false);
  const [revoked, setRevoked] = useState(false);
  // Defaults to "preview" — unlike ShareBookModal's own "edit" default,
  // this is a brand-new capability on an existing feature: safer for a new
  // link to start view-only until the pro explicitly raises it.
  const [permission, setPermission] = useState<SharePermission>("preview");
  // Same "own independent toggle, not folded into the permission tier"
  // pattern as ShareBookModal/ShareAlbumModal's own canComment. Starts true
  // to match the schema's own default for a link that doesn't exist yet.
  const [canComment, setCanComment] = useState(true);
  // Whether the link requires a password. There's no updateShare for order
  // shares — every toggle here (permission, comment, this one) recreates
  // the link via createShare — so unlike ShareAlbumModal, the password
  // itself has to be resent on *every* recreate to survive it, since the
  // server never returns the plaintext back. passwordSeeded below makes
  // sure that only happens once, from the first load — otherwise the
  // refetch after each recreate would re-run this effect and, if the user
  // hadn't retyped anything, wipe passwordProtected/password back out from
  // under whatever they'd just set two toggles ago.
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
  const passwordSeeded = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const dragControls = useDragControls();
  const utils = trpc.useUtils();

  const { data: existingShare, isLoading: shareLoading } = trpc.orders.getShare.useQuery(
    { orderId },
    { enabled: !!orderId },
  );

  // Once the existing share loads, reflect its actual tier/toggle instead
  // of the defaults above — otherwise the selector would silently disagree
  // with the link that's already live.
  useEffect(() => {
    if (existingShare?.permission) setPermission(existingShare.permission as SharePermission);
    if (existingShare) setCanComment(existingShare.canComment);
    if (existingShare && !passwordSeeded.current) {
      setPasswordProtected(!!existingShare.passwordHash);
      passwordSeeded.current = true;
    }
  }, [existingShare]);

  // Included in every createShare.mutate call below — see passwordProtected's
  // own comment for why this can't just be re-derived from the server.
  const passwordPayload = passwordProtected && password.trim() ? password.trim() : undefined;

  const createShare = trpc.orders.createShare.useMutation({
    onSuccess: () => {
      setRevoked(false);
      utils.orders.getShare.invalidate({ orderId });
    },
    onError: () => {
      if (existingShare) {
        setPermission(existingShare.permission as SharePermission);
        setCanComment(existingShare.canComment);
        setPasswordProtected(!!existingShare.passwordHash);
      }
      utils.orders.getShare.invalidate({ orderId });
    },
  });

  const revokeShare = trpc.orders.revokeShare.useMutation({
    onSuccess: () => {
      createShare.reset();
      setCopied(false);
      setRevoked(true);
      setPasswordProtected(false);
      setPassword("");
      setRevealPasswordInput(false);
      passwordSeeded.current = false;
      utils.orders.getShare.invalidate({ orderId });
    },
  });

  const activeToken = revoked
    ? null
    : createShare.data?.token ?? existingShare?.token;
  const shareUrl = activeToken
    ? buildShareUrl(`/print/shared/${activeToken}`)
    : null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isBusy = shareLoading || createShare.isPending || revokeShare.isPending;
  const effectivePermission: SharePermission = isLocked ? "preview" : permission;
  const needsNewPassword = passwordProtected && (!shareUrl || !existingShare?.passwordHash) && !password.trim();
  const mutationError = createShare.error ?? revokeShare.error;

  const handleCreate = () => {
    if (isBusy || shareLoading || needsNewPassword) return;
    createShare.mutate({ orderId, permission: effectivePermission, canComment, password: passwordPayload });
  };

  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      onClose();
    }, 240);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isBusy) handleClose();
  };

  // Picking a tier while a link is already live regenerates it right away —
  // "create/renew" already always regenerates the token, so this just folds
  // the permission change into that same action instead of requiring a
  // separate confirm step.
  const handleSelectPermission = (next: SharePermission) => {
    setPermission(next);
    if (shareUrl && !isBusy) createShare.mutate({ orderId, permission: next, canComment, password: passwordPayload });
  };

  // Same "takes effect immediately" behavior as handleSelectPermission.
  const handleToggleComment = (next: boolean) => {
    setCanComment(next);
    if (shareUrl && !isBusy) {
      createShare.mutate({ orderId, permission: effectivePermission, canComment: next, password: passwordPayload });
    }
  };

  // Turning protection off recreates the link right away with no password;
  // turning it on just reveals the input — nothing happens until a
  // password is actually typed and submitted (handleSubmitPassword).
  const handleTogglePassword = (next: boolean) => {
    setPasswordProtected(next);
    setRevealPasswordInput(false);
    if (!next) {
      setPassword("");
      if (shareUrl && !isBusy) {
        createShare.mutate({ orderId, permission: effectivePermission, canComment, password: null });
      }
    }
  };

  const handleSubmitPassword = () => {
    if (!password.trim() || isBusy || shareLoading) return;
    createShare.mutate(
      { orderId, permission: effectivePermission, canComment, password: password.trim() },
      { onSuccess: () => { setPassword(""); setRevealPasswordInput(false); } },
    );
  };

  const title = revoked
    ? t("order_share.revoked_title", "Link revoked")
    : t("order_share.title", "Share print order");

  const subtitleByPermission: Record<SharePermission, string> = {
    preview: t(
      "order_share.subtitle_preview",
      "Anyone with this link can view this print order — no account needed, no changes possible.",
    ),
    add_photos: t(
      "order_share.subtitle_add_photos",
      "Anyone with this link can add, remove, and reorder prints — no account needed. Crop, borders, filters, layout, text, and quantity stay locked.",
    ),
    edit: t(
      "order_share.subtitle_edit",
      "Anyone with this link can view and edit fully this print order — no account needed.",
    ),
  };

  const subtitle = revoked
    ? t(
        "order_share.revoked_subtitle",
        "This share link no longer works. Create a new one to share the order again.",
      )
    : subtitleByPermission[effectivePermission];

  const permissionOptions: Array<{
    value: SharePermission;
    icon: React.ReactNode;
    label: string;
    hint: string;
  }> = [
    {
      value: "preview",
      icon: <Eye size={16} strokeWidth={2.5} />,
      label: t("order_share.permission_preview_label", "View only"),
      hint: t("order_share.permission_preview_hint", "Can only look, can't change anything"),
    },
    {
      value: "add_photos",
      icon: <ImagePlus size={16} strokeWidth={2.5} />,
      label: t("order_share.permission_add_photos_label", "Add photos only"),
      hint: t(
        "order_share.permission_add_photos_hint",
        "Can only add/remove/reorder prints",
      ),
    },
    {
      value: "edit",
      icon: <Pencil size={16} strokeWidth={2.5} />,
      label: t("order_share.permission_edit_label", "Full edit"),
      hint: t("order_share.permission_edit_hint", "Can change everything"),
    },
  ];

  const permissionRow = (opt: (typeof permissionOptions)[number]) => (
    <button
      key={opt.value}
      type="button"
      role="radio"
      aria-checked={permission === opt.value}
      className={classNames(
        styles.permissionMenuItem,
        styles.permissionMenuItem_bordered,
        permission === opt.value && styles.permissionMenuItem_active,
      )}
      onClick={() => handleSelectPermission(opt.value)}
      disabled={isBusy}
    >
      <span className={styles.permissionMenuItemIcon} aria-hidden>
        {opt.icon}
      </span>
      <span className={styles.permissionMenuItemText}>
        <span className={styles.permissionMenuItemLabel}>{opt.label}</span>
        <span className={styles.permissionMenuItemHint}>{opt.hint}</span>
      </span>
      <span
        className={classNames(
          styles.permissionMenuItemCheck,
          permission === opt.value && styles.permissionMenuItemCheck_on,
        )}
        aria-hidden
      >
        {permission === opt.value && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );

  const permissionSelector = (
    <div
      className={styles.permissionList}
      role="radiogroup"
      aria-label={t("order_share.permission_label", "Link permissions")}
    >
      {permissionOptions.map((opt) => permissionRow(opt))}
    </div>
  );

  // Independent of the permission tier above — same "own toggle" pattern
  // as ShareBookModal's own canComment row, takes effect immediately via
  // handleToggleComment.
  const commentToggle = (
    <div className={styles.toggleRow}>
      <span className={styles.toggleLabel} onClick={() => !isBusy && handleToggleComment(!canComment)}>
        <Heart size={14} />
        {t("order_share.allow_comment", "Recipient can comment & like")}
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
  );

  const passwordToggle = (
    <>
      {/* May be enabled before the first link is created; the create request
          sends the entered password and protects it immediately. */}
      <div className={classNames(styles.toggleRow, styles.toggleRow_password)}>
        <span
          className={classNames(styles.toggleLabel, styles.toggleLabel_password)}
          onClick={() => !isBusy && handleTogglePassword(!passwordProtected)}
        >
          <Lock size={14} className={styles.toggleIcon} />
          <span className={styles.toggleText}>
            {t("order_share.password_protect", "Password protect")}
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
      {passwordProtected && (
        existingShare?.passwordHash && !revealPasswordInput ? (
          <div className={styles.passwordSetRow}>
            <span className={styles.passwordSetTag}>
              <Check size={12} strokeWidth={3} />
              {t("order_share.password_set", "Password set")}
            </span>
            <button
              type="button"
              className={styles.passwordChangeBtn}
              onClick={() => setRevealPasswordInput(true)}
            >
              {t("order_share.password_change_cta", "Change")}
            </button>
          </div>
        ) : (
          <div className={styles.passwordFieldGroup}>
            {/* Same floating-label field recipe as the login form
                (HomePage.module.css's own .field/.fieldLabel/.fieldIcon/
                .input/.passwordToggle) — Lock icon, label notched into the
                top border, eye toggle — rather than a plain bordered input. */}
            <div className={styles.passwordField}>
              <Lock size={18} className={styles.passwordFieldIcon} strokeWidth={2} />
              <input
                type={showPassword ? "text" : "password"}
                name="sharePassword"
                aria-label={t("order_share.password_label", "Share password")}
                maxLength={200}
                className={styles.passwordFieldInput}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleSubmitPassword())}
                placeholder={
                  existingShare?.passwordHash
                    ? t("order_share.password_change_placeholder", "Enter a new password to change it")
                    : t("order_share.password_placeholder", "Enter a password")
                }
                autoFocus={revealPasswordInput}
                disabled={isBusy}
              />
              <button
                type="button"
                className={styles.passwordFieldToggle}
                onClick={() => setShowPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showPassword ? t("order_share.hide_password", "Hide password") : t("order_share.show_password", "Show password")}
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
              {createShare.isPending ? t("order_share.password_applying", "Applying...") : t("order_share.password_apply", "Apply")}
            </button>
          </div>
        )
      )}
    </>
  );

  const actions = revoked ? (
    <button
      className={styles.primaryBtn}
      onClick={handleCreate}
      disabled={isBusy || shareLoading || needsNewPassword}
    >
      <Link2 size={18} strokeWidth={2.5} />
      {createShare.isPending
        ? t("order_share.creating", "Creating...")
        : t("order_share.create_new_link", "Create new share link")}
    </button>
  ) : !shareUrl ? (
    <button
      className={styles.primaryBtn}
      onClick={handleCreate}
      disabled={isBusy || shareLoading || needsNewPassword}
    >
      <Link2 size={18} strokeWidth={2.5} />
      {createShare.isPending
        ? t("order_share.creating", "Creating...")
        : t("order_share.create_link", "Create share link")}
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
          aria-label={
            copied
              ? t("order_share.copied", "Copied!")
              : t("order_share.copy", "Copy")
          }
        >
          {copied ? <Check size={14} strokeWidth={2.5} /> : <Copy size={14} strokeWidth={2.5} />}
          {copied ? t("order_share.copied", "Copied!") : t("order_share.copy", "Copy")}
        </button>
      </div>

      <div className={styles.linkActions}>
        <button
          className={styles.renewBtn}
          onClick={handleCreate}
          disabled={isBusy || shareLoading || needsNewPassword}
        >
          <RefreshCw
            size={14}
            strokeWidth={2.5}
            className={createShare.isPending ? styles.spinning : ""}
          />
          {t("order_share.generate_new_link", "Generate new link")}
        </button>

        <button
          className={styles.revokeBtn}
          onClick={() => revokeShare.mutate({ orderId })}
          disabled={revokeShare.isPending}
        >
          <Link2Off size={14} strokeWidth={2.5} />
          {revokeShare.isPending
            ? t("order_share.revoking", "Revoking...")
            : t("order_share.revoke_link", "Revoke link")}
        </button>
      </div>

      <ShareSendOptions
        shareUrl={shareUrl}
        shareText={t("order_share.share_message", "Check out this print order")}
      />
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
              aria-label={t("order_share.close_aria", "Close")}
            >
              <X size={18} />
            </button>
          </div>
          <div className={styles.mobileSheetDivider} />

          <p className={styles.modalSub}>{subtitle}</p>
          {!revoked && !isLocked && permissionSelector}
          {!revoked && commentToggle}
          {passwordToggle}
          {mutationError && <p role="alert" className={styles.modalSub}>{mutationError.message}</p>}
          {actions}
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: isClosing ? 0 : 1 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className={styles.backdrop}
      onClick={handleBackdropClick}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={isClosing ? { scale: 0.95, opacity: 0 } : { scale: 1, opacity: 1 }}
        transition={{ duration: 0.2, ease: "easeInOut" }}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
      >
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderLeft}>
            <div className={revoked ? styles.revokedIcon : styles.shareIcon}>
              {revoked ? (
                <Check size={18} strokeWidth={2.5} />
              ) : (
                <Share2 size={18} strokeWidth={2.5} />
              )}
            </div>
            <h2 className={styles.modalTitle}>{title}</h2>
          </div>
          <button
            className={styles.closeBtn}
            onClick={handleClose}
            disabled={isBusy}
            aria-label={t("order_share.close_aria", "Close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.body}>
          <p className={styles.modalSub}>{subtitle}</p>

          {!revoked && !isLocked && permissionSelector}
          {!revoked && commentToggle}
          {passwordToggle}
          {mutationError && <p role="alert" className={styles.modalSub}>{mutationError.message}</p>}

          {actions}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
};
