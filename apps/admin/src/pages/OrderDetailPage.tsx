import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { formatDate, shortId } from "@/lib/format";
import { ConfirmDialog, CopyButton, DetailNav, PageBack, statusBadge } from "@/components/ui";
import { Download, FileImage, FileText, Heart, MessageSquare, RotateCw, Ban } from "lucide-react";

function remainingDays(value: string | Date | null) {
  return value ? Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000) : null;
}

const STATUSES = [
  "CREATING",
  "CONFIRMED",
  "PROCESSING",
  "COPYING_FILES",
  "CROPPING",
  "GENERATING_PDF",
  "UPLOADING",
  "SUBMITTED",
  "PRINTING",
  "SHIPPED",
  "DELIVERED",
  "FAILED",
  "CANCELLED",
] as const;

export function OrderDetailPage() {
  const { id = "" } = useParams();
  const utils = trpc.useUtils();
  const { data, isLoading, error } = trpc.admin.orders.getById.useQuery({ id });
  const updateStatus = trpc.admin.orders.updateStatus.useMutation({
    onSuccess: () => utils.admin.orders.getById.invalidate({ id }),
  });
  const retry = trpc.admin.orders.retry.useMutation({
    onSuccess: () => utils.admin.orders.getById.invalidate({ id }),
  });
  const cancel = trpc.admin.orders.cancel.useMutation({
    onSuccess: () => utils.admin.orders.getById.invalidate({ id }),
  });
  const renewShare = trpc.admin.shares.renew.useMutation({ onSuccess: () => utils.admin.orders.getById.invalidate({ id }) });
  const revokeShare = trpc.admin.shares.revoke.useMutation({ onSuccess: () => utils.admin.orders.getById.invalidate({ id }) });
  const deleteFeedback = trpc.admin.feedback.delete.useMutation({ onSuccess: () => utils.admin.orders.getById.invalidate({ id }) });

  const [status, setStatus] = useState("");
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<"retry" | "cancel" | "cancel-refund" | null>(null);
  const [shareToRevoke, setShareToRevoke] = useState<{ kind: "book" | "order"; id: string } | null>(null);
  const [feedbackToDelete, setFeedbackToDelete] = useState<{ kind: "order_comment" | "order_like" | "print_comment" | "print_like"; id: string; label: string } | null>(null);

  if (isLoading) return <p className="muted">Loading order…</p>;
  if (error || !data) return <p className="error">{error?.message ?? "Order not found"}</p>;

  const shipTo = data.shipTo;
  const history = data.statusHistory ?? [];

  return (
    <div className="page">
      <PageBack to="/orders">Retour aux commandes</PageBack>
      <div className="pageHeader">
        <div>
          <span className="eyebrow">Commande · {data.product?.type === "BOOK" ? "Livre" : "Tirages"}</span>
          <h1>{data.title || data.product?.name || "Order"}</h1>
          <p className="mono">{data.id}<CopyButton value={data.id} label="Copier l’ID" /></p>
        </div>
        <span className={statusBadge(data.status)}>{data.status}</span>
      </div>

      <DetailNav items={[
        { id: "operations", label: "Opérations" },
        { id: "informations", label: "Informations" },
        { id: "fichiers", label: "Fichiers", count: data.assets.length },
        { id: "partages", label: "Partages", count: data.shares.length },
        { id: "retours", label: "Retours", count: data.feedback.comments.length + data.feedback.likes.length },
        { id: "historique", label: "Historique", count: history.length },
      ]} />

      {data.errorMessage ? (
        <div className="card cardPad">
          <strong>Last error</strong>
          <p className="error">{data.errorMessage}</p>
        </div>
      ) : null}

      <div className="card cardPad stack" id="operations">
        <h2 style={{ fontSize: 16 }}>Fulfillment actions</h2>
        <p className="muted">
          Use this for self-print / manual ops. Retry re-queues processing without charging credits
          again. Cancel can optionally refund the order's credit cost back to the wallet.
        </p>
        <div className="formGrid">
          <label className="field">
            Set status
            <select className="select" value={status || data.status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Note (optional)
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        <div className="row">
          <button
            className="btn btnPrimary"
            disabled={updateStatus.isPending}
            onClick={() =>
              updateStatus.mutate({
                id,
                status: (status || data.status) as (typeof STATUSES)[number],
                note: note || undefined,
              })
            }
          >
            Update status
          </button>
          {data.status === "FAILED" ? (
            <button className="btn" onClick={() => setConfirm("retry")}>
              Retry processing
            </button>
          ) : null}
          {data.status !== "DELIVERED" && data.status !== "CANCELLED" ? (
            <>
              <button className="btn btnDanger" onClick={() => setConfirm("cancel")}>
                Cancel order
              </button>
              {data.status !== "CREATING" ? (
                <button className="btn" onClick={() => setConfirm("cancel-refund")}>
                  Cancel & refund credits
                </button>
              ) : null}
            </>
          ) : null}
        </div>
        {updateStatus.error ? <div className="error">{updateStatus.error.message}</div> : null}
      </div>

      <div className="card cardPad" id="informations">
        <h2 style={{ fontSize: 16, marginBottom: 12 }}>Details</h2>
        <dl className="dl">
          <dt>Customer</dt>
          <dd>
            {data.user ? (
              <Link to={`/users/${data.user.id}`}>{data.user.name || data.user.email}</Link>
            ) : (
              "—"
            )}
          </dd>
          <dt>Product</dt>
          <dd>
            {data.product?.name ?? "—"} {data.product?.type ? `(${data.product.type})` : ""}
          </dd>
          <dt>Album</dt>
          <dd>
            {data.album ? <Link to={`/albums/${data.album.id}`}>{data.album.title || "Untitled album"}</Link> : "—"}
          </dd>
          <dt>Client</dt>
          <dd>{data.client?.name ?? "—"}</dd>
          <dt>Quantity / cost</dt>
          <dd>
            {data.quantity} · {data.cost} credits
          </dd>
          <dt>Retries</dt>
          <dd>{data.retryCount ?? 0}</dd>
          <dt>Created</dt>
          <dd>{formatDate(data.createdAt)}</dd>
          <dt>Updated</dt>
          <dd>{formatDate(data.updatedAt)}</dd>
        </dl>
      </div>

      <div className="card cardPad">
        <h2 style={{ fontSize: 16, marginBottom: 12 }}>Shipping</h2>
        {shipTo ? (
          <dl className="dl">
            <dt>Name</dt>
            <dd>
              {shipTo.firstname} {shipTo.lastname}
            </dd>
            <dt>Email / phone</dt>
            <dd>
              {shipTo.email} · {shipTo.phone}
            </dd>
            <dt>Address</dt>
            <dd>
              {shipTo.addressLine1}
              {shipTo.addressLine2 ? `, ${shipTo.addressLine2}` : ""}
              <br />
              {shipTo.postalCode} {shipTo.city}, {shipTo.country}
            </dd>
          </dl>
        ) : (
          <p className="muted">No shipping address yet.</p>
        )}
      </div>

      <div className="card cardPad">
        <h2 style={{ fontSize: 16, marginBottom: 12 }}>Print provider</h2>
        {data.fulfillment ? (
          <dl className="dl">
            <dt>Provider</dt>
            <dd>{data.fulfillment.provider?.name ?? data.fulfillment.providerId}</dd>
            <dt>Provider order</dt>
            <dd className="mono">{data.fulfillment.providerOrderId || "—"}</dd>
            <dt>Provider status</dt>
            <dd>{data.fulfillment.providerStatus || "—"}</dd>
            <dt>Submitted</dt>
            <dd>{formatDate(data.fulfillment.submittedAt)}</dd>
          </dl>
        ) : (
          <p className="muted">Not submitted to a provider yet.</p>
        )}
      </div>

      <div className="card cardPad" id="fichiers">
        <div className="sectionTitle"><div><h2>Fichiers & contrôle du rendu</h2><p className="muted">Comparez les photos de la commande aux fichiers finaux envoyés en production.</p></div><span className="summaryPill">{data.assets.length} fichier{data.assets.length === 1 ? "" : "s"}</span></div>
        {data.assets.length === 0 ? <div className="empty">Aucun fichier pour cette commande.</div> : data.product?.type === "BOOK" ? data.assets.map((asset) => <div className="feedbackItem" key={String(asset.filename)}>
          <div className="device"><div className="deviceIcon"><FileText size={20} /></div><div><strong>{String(asset.filename)}</strong><div className="muted">PDF final · {String(asset.pageCount ?? 0)} pages</div></div></div>
          {asset.url ? <a className="btn btnPrimary" href={String(asset.url)} target="_blank" rel="noreferrer"><Download size={15} /> Télécharger</a> : <span className="badge badgeWarn">Pas encore généré</span>}
        </div>) : <div className="assetGrid">{data.assets.map((asset, index) => {
          const source = data.sourcePhotos.find((photo) => photo.itemId === asset.id);
          return <div className="assetCard" key={String(asset.id)}>
            {source?.url ? <img className="assetPreview" src={source.url} alt={`Photo source ${index + 1}`} /> : <div className="assetPreview empty"><FileImage /></div>}
            <div className="assetMeta"><div><strong>Photo {index + 1}</strong><div className="muted">Original · {String(asset.quantity)} ex.</div></div>{asset.url ? <a className="btn" href={String(asset.url)} target="_blank" rel="noreferrer" title="Télécharger le JPEG final"><Download size={15} /> JPEG final</a> : <span className="badge badgeWarn">En attente</span>}</div>
          </div>;
        })}</div>}
      </div>

      <div className="card" id="partages">
        <div className="cardPad sectionTitle"><div><h2>Liens de partage</h2><p className="muted">Canal observé : lien direct. Les plateformes sociales ne transmettent pas encore leur attribution.</p></div><span className="summaryPill">{data.shares.length} partage{data.shares.length === 1 ? "" : "s"}</span></div>
        <div className="tableWrap"><table className="data"><thead><tr><th>Type</th><th>Droits</th><th>Canal</th><th>Expiration</th><th>Créé</th><th>Actions</th></tr></thead><tbody>
          {data.shares.length === 0 ? <tr><td colSpan={6} className="empty">Aucun lien de partage.</td></tr> : data.shares.map((share) => <tr key={String(share.id)}>
            <td><span className="badge badgeAccent">{String(share.kind)}</span></td><td>{String(share.permission)}{share.canComment ? " · commentaires" : ""}</td><td><span className="badge badgeNeutral">{String(share.channel)}</span></td>
            <td>{share.expiresAt ? <><strong>{remainingDays(String(share.expiresAt))} j</strong><div className="muted">{formatDate(String(share.expiresAt))}</div></> : "Sans expiration"}</td><td>{formatDate(String(share.createdAt))}</td>
            <td><div className="row"><button className="btn" disabled={renewShare.isPending} onClick={() => renewShare.mutate({ kind: share.kind as "book" | "order", shareId: String(share.id), days: 30 })}><RotateCw size={14} /> +30 j</button><button className="btn btnDanger" disabled={revokeShare.isPending} onClick={() => setShareToRevoke({ kind: share.kind as "book" | "order", id: String(share.id) })}><Ban size={14} /> Révoquer</button></div></td>
          </tr>)}
        </tbody></table></div>
      </div>

      <div className="split" id="retours">
        <div className="card cardPad"><div className="sectionTitle"><h2><MessageSquare size={17} /> Commentaires</h2><span className="badge badgeInfo">{data.feedback.comments.length}</span></div>
          {data.feedback.comments.length === 0 ? <p className="muted">Aucun commentaire.</p> : data.feedback.comments.map((comment) => <div className="feedbackItem" key={String(comment.id)}><div><strong>{String(comment.authorName)}</strong><div>{String(comment.content)}</div><div className="muted">{formatDate(String(comment.createdAt))}</div></div><button className="btn btnGhost" disabled={deleteFeedback.isPending} onClick={() => setFeedbackToDelete({ kind: data.product?.type === "PHOTO_PRINT" ? "print_comment" : "order_comment", id: String(comment.id), label: "ce commentaire" })}>Supprimer</button></div>)}
        </div>
        <div className="card cardPad"><div className="sectionTitle"><h2><Heart size={17} /> Likes</h2><span className="badge badgeDanger">{data.feedback.likes.length}</span></div>
          {data.feedback.likes.length === 0 ? <p className="muted">Aucun like.</p> : data.feedback.likes.map((like) => <div className="feedbackItem" key={String(like.id)}><div><strong>{like.guestName ? String(like.guestName) : "Visiteur anonyme"}</strong><div className="muted">{formatDate(String(like.createdAt))}</div></div><button className="btn btnGhost" disabled={deleteFeedback.isPending} onClick={() => setFeedbackToDelete({ kind: data.product?.type === "PHOTO_PRINT" ? "print_like" : "order_like", id: String(like.id), label: "ce like" })}>Supprimer</button></div>)}
        </div>
      </div>

      <div className="card" id="historique">
        <div className="cardPad">
          <h2 style={{ fontSize: 16 }}>Status history</h2>
        </div>
        <div className="tableWrap">
          <table className="data">
            <thead>
              <tr>
                <th>Status</th>
                <th>When</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={3} className="empty">
                    No history
                  </td>
                </tr>
              ) : (
                history.map((entry, i) => (
                  <tr key={`${entry.status}-${i}`}>
                    <td>
                      <span className={statusBadge(entry.status)}>{entry.status}</span>
                    </td>
                    <td>{formatDate(entry.timestamp)}</td>
                    <td>{entry.error || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {confirm ? (
        <ConfirmDialog
          title={
            confirm === "retry"
              ? "Retry this order?"
              : confirm === "cancel-refund"
                ? "Cancel and refund?"
                : "Cancel this order?"
          }
          body={
            confirm === "retry"
              ? `Re-queue processing for ${shortId(id)}. Credits will not be charged again.`
              : confirm === "cancel-refund"
                ? `Mark ${shortId(id)} as cancelled and return ${data.cost} credits to the customer wallet.`
                : `Mark ${shortId(id)} as cancelled without refunding credits.`
          }
          confirmLabel={confirm === "retry" ? "Retry" : confirm === "cancel-refund" ? "Cancel & refund" : "Cancel order"}
          danger={confirm !== "retry"}
          busy={retry.isPending || cancel.isPending}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm === "retry") retry.mutate({ id }, { onSettled: () => setConfirm(null) });
            else cancel.mutate({ id, refund: confirm === "cancel-refund" }, { onSettled: () => setConfirm(null) });
          }}
        />
      ) : null}
      {shareToRevoke ? <ConfirmDialog
        title="Révoquer ce lien ?"
        body="Le lien cessera immédiatement de fonctionner pour tous ses destinataires."
        confirmLabel="Révoquer le lien"
        danger
        busy={revokeShare.isPending}
        onCancel={() => setShareToRevoke(null)}
        onConfirm={() => revokeShare.mutate({ kind: shareToRevoke.kind, shareId: shareToRevoke.id }, { onSettled: () => setShareToRevoke(null) })}
      /> : null}
      {feedbackToDelete ? <ConfirmDialog
        title={`Supprimer ${feedbackToDelete.label} ?`}
        body="Ce retour sera définitivement retiré de la commande."
        confirmLabel="Supprimer"
        danger
        busy={deleteFeedback.isPending}
        onCancel={() => setFeedbackToDelete(null)}
        onConfirm={() => deleteFeedback.mutate({ kind: feedbackToDelete.kind, id: feedbackToDelete.id }, { onSettled: () => setFeedbackToDelete(null) })}
      /> : null}
    </div>
  );
}
