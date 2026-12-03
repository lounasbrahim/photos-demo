import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Link2, Copy, Check, RefreshCw, UserPlus, Trash2 } from "lucide-react";
import { Skeleton } from "@/components/atoms";
import { trpc } from "@/locales/lib/trpc";
import { useAuthentication } from "@/components/providers";
import { buildShareUrl } from "@/locales/lib/shareUrl";

import styles from "./AlbumSharePage.module.css";

export const AlbumSharePage = () => {
  const { albumId } = useParams<{ albumId: string }>();
  const { t } = useTranslation("albums");
  const { isPro } = useAuthentication();
  // Same "Client" vs "Recipient" split as ShareAlbumModal (which this page
  // duplicates the permissions UI of) — share_modal.allow_add/allow_remove
  // are the same translation keys that component interpolates with this,
  // so this page needs the same {{role}} value or those keys render with
  // the literal, un-interpolated "{{role}}" text still in them.
  const recipientLabel = isPro
    ? t("share_modal.role_client", "Client")
    : t("share_modal.role_recipient", "Recipient");
  const [copied, setCopied] = useState(false);
  // See ShareAlbumModal — add/remove are independent toggles, not one
  // linear permission tier.
  const [canAdd, setCanAdd] = useState(true);
  const [canRemove, setCanRemove] = useState(false);
  const utils = trpc.useUtils();

  const { data: album, isLoading: albumLoading } = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: !!albumId },
  );

  // Check for an existing share
  const { data: existingShare, isLoading: shareLoading } =
    trpc.albums.getShare.useQuery(
      { albumId: albumId! },
      { enabled: !!albumId },
    );

  useEffect(() => {
    if (!existingShare) return;
    setCanAdd(existingShare.permission === "add_photos");
    setCanRemove(existingShare.canRemove);
  }, [existingShare]);

  const createShare = trpc.albums.createShare.useMutation({
    onSuccess: () => utils.albums.getShare.invalidate({ albumId: albumId! }),
  });

  const updateShare = trpc.albums.updateShare.useMutation({
    onSuccess: () => utils.albums.getShare.invalidate({ albumId: albumId! }),
  });

  const isLoading = albumLoading || shareLoading;
  if (!isLoading && !album) return <div>{t("not_found", "Album not found")}</div>;

  const activeToken = createShare.data?.token ?? existingShare?.token;
  const shareUrl = activeToken
    ? buildShareUrl(`/album/shared/${activeToken}`)
    : null;

  const handleToggleAdd = (next: boolean) => {
    setCanAdd(next);
    if (shareUrl) {
      updateShare.mutate({ albumId: albumId!, permission: next ? "add_photos" : "preview" });
    }
  };

  const handleToggleRemove = (next: boolean) => {
    setCanRemove(next);
    if (shareUrl) {
      updateShare.mutate({ albumId: albumId!, canRemove: next });
    }
  };

  const handleCreate = () => {
    createShare.mutate({
      albumId: albumId!,
      permission: canAdd ? "add_photos" : "preview",
      canRemove,
    });
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={styles.container}>
      <h2 className={styles.heading}>{t("share_album", "Share Album")}</h2>
      <p className={styles.subtitle}>
        {t("share_description", "Anyone with this link can view this album — no account needed.")}
      </p>

      <div className={styles.permissionsSection}>
        <div className={styles.toggleRow}>
          <span className={styles.toggleLabel} onClick={() => !isLoading && handleToggleAdd(!canAdd)}>
            <UserPlus size={14} />
            {t("share_modal.allow_add", "{{role}} can add photos", { role: recipientLabel })}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={canAdd}
            className={styles.wtoggle}
            data-checked={canAdd}
            disabled={isLoading}
            onClick={() => handleToggleAdd(!canAdd)}
          >
            <span className={styles.wtoggleKnob} />
          </button>
        </div>
        <div className={styles.toggleRow}>
          <span className={styles.toggleLabel} onClick={() => !isLoading && handleToggleRemove(!canRemove)}>
            <Trash2 size={14} />
            {t("share_modal.allow_remove", "{{role}} can remove photos", { role: recipientLabel })}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={canRemove}
            className={styles.wtoggle}
            data-checked={canRemove}
            disabled={isLoading}
            onClick={() => handleToggleRemove(!canRemove)}
          >
            <span className={styles.wtoggleKnob} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton height={44} borderRadius="var(--gb-radius-md)" />
      ) : !shareUrl ? (
        <button
          className={styles.createBtn}
          onClick={handleCreate}
          disabled={createShare.isPending}
        >
          <Link2 size={16} />
          <span>
            {createShare.isPending
              ? "…"
              : t("create_link", "Create Share Link")}
          </span>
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
              {copied ? <Check size={16} /> : <Copy size={16} />}
              <span>{copied ? t("copied", "Copied!") : t("copy", "Copy")}</span>
            </button>
          </div>
          <button
            className={styles.renewBtn}
            onClick={handleCreate}
            disabled={createShare.isPending}
          >
            <RefreshCw size={14} />
            {t("generate_new_link", "Generate new link")}
          </button>
        </div>
      )}
    </div>
  );
};
