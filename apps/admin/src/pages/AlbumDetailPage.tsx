import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { formatDate, shortId } from "@/lib/format";
import { ConfirmDialog, CopyButton, DetailNav, PageBack, statusBadge } from "@/components/ui";
import { Heart, MessageSquare, RotateCw, Ban } from "lucide-react";

function daysLeft(value: string | Date | null) {
  if (!value) return null;
  return Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000);
}

export function AlbumDetailPage() {
  const { id = "" } = useParams();
  const utils = trpc.useUtils();
  const { data, isLoading, error } = trpc.admin.albums.getById.useQuery({ id });
  const revokeShare = trpc.admin.albums.revokeShare.useMutation({
    onSuccess: () => utils.admin.albums.getById.invalidate({ id }),
  });
  const renewShare = trpc.admin.shares.renew.useMutation({ onSuccess: () => utils.admin.albums.getById.invalidate({ id }) });
  const deleteFeedback = trpc.admin.feedback.delete.useMutation({ onSuccess: () => utils.admin.albums.getById.invalidate({ id }) });
  const [shareToRevoke, setShareToRevoke] = useState<string | null>(null);
  const [feedbackToDelete, setFeedbackToDelete] = useState<{ id: string; kind: "album_comment" | "album_like"; label: string } | null>(null);

  if (isLoading) return <p className="muted">Loading album…</p>;
  if (error || !data) return <p className="error">{error?.message ?? "Album not found"}</p>;

  return (
    <div className="page">
      <PageBack to="/shares">Retour aux partages</PageBack>
      <div className="pageHeader">
        <div>
          <span className="eyebrow">Album partagé</span>
          <h1>{data.title || "Untitled album"}</h1>
          <p className="mono">{data.id}<CopyButton value={data.id} label="Copier l’ID" /></p>
        </div>
      </div>
      <DetailNav items={[
        { id: "informations", label: "Informations" },
        { id: "partages", label: "Partages", count: data.shares.length },
        { id: "retours", label: "Retours", count: data.feedback.comments.length + data.feedback.likes.length },
        { id: "commandes", label: "Commandes", count: data.linkedOrders.length },
      ]} />
      <div className="card cardPad" id="informations">
        <dl className="dl">
          <dt>Owner</dt>
          <dd>
            {data.user ? (
              <Link to={`/users/${data.user.id}`}>{data.user.name || data.user.email}</Link>
            ) : (
              "—"
            )}
          </dd>
          <dt>Photos</dt>
          <dd>{data.photoCount}</dd>
          <dt>Created</dt>
          <dd>{formatDate(data.createdAt)}</dd>
          <dt>Updated</dt>
          <dd>{formatDate(data.updatedAt)}</dd>
        </dl>
      </div>
      <div className="card" id="partages">
        <div className="cardPad">
          <h2 style={{ fontSize: 16 }}>Share links</h2>
        </div>
        <div className="tableWrap">
          <table className="data">
            <thead>
              <tr>
                <th>Permission</th>
                <th>Token</th>
                <th>Expires</th>
                <th>Canal</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.shares.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty">
                    No share links
                  </td>
                </tr>
              ) : (
                data.shares.map((share) => (
                  <tr key={share.id}>
                    <td>
                      {share.permission}
                      {share.canRemove ? " · can remove" : ""}
                      {share.canComment ? " · comments" : ""}
                    </td>
                    <td className="mono">{shortId(share.token)}</td>
                    <td>{share.expiresAt ? <><strong>{daysLeft(share.expiresAt)} j</strong><div className="muted">{formatDate(share.expiresAt)}</div></> : "Sans expiration"}</td>
                    <td><span className="badge badgeNeutral">Lien direct</span></td>
                    <td>{formatDate(share.createdAt)}</td>
                    <td>
                      <div className="row"><button
                        className="btn"
                        disabled={renewShare.isPending}
                        onClick={() => renewShare.mutate({ kind: "album", shareId: share.id, days: 30 })}
                      ><RotateCw size={14} /> +30 j</button><button
                        className="btn btnDanger"
                        disabled={revokeShare.isPending}
                        onClick={() => setShareToRevoke(share.id)}
                      >
                        <Ban size={14} /> Révoquer
                      </button></div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <div className="split" id="retours">
        <div className="card cardPad">
          <div className="sectionTitle"><h2><MessageSquare size={17} /> Commentaires</h2><span className="badge badgeInfo">{data.feedback.comments.length}</span></div>
          {data.feedback.comments.length === 0 ? <p className="muted">Aucun commentaire.</p> : data.feedback.comments.map((comment) => <div className="feedbackItem" key={comment.id}>
            <div><strong>{comment.authorName}</strong><div>{comment.content}</div><div className="muted">{formatDate(comment.createdAt)}</div></div>
            <button className="btn btnGhost" disabled={deleteFeedback.isPending} onClick={() => setFeedbackToDelete({ kind: "album_comment", id: comment.id, label: "ce commentaire" })}>Supprimer</button>
          </div>)}
        </div>
        <div className="card cardPad">
          <div className="sectionTitle"><h2><Heart size={17} /> Likes</h2><span className="badge badgeDanger">{data.feedback.likes.length}</span></div>
          {data.feedback.likes.length === 0 ? <p className="muted">Aucun like.</p> : data.feedback.likes.map((like) => <div className="feedbackItem" key={like.id}>
            <div><strong>{like.guestName || "Visiteur anonyme"}</strong><div className="mono">Photo {shortId(like.photoId)}</div><div className="muted">{formatDate(like.createdAt)}</div></div>
            <button className="btn btnGhost" disabled={deleteFeedback.isPending} onClick={() => setFeedbackToDelete({ kind: "album_like", id: like.id, label: "ce like" })}>Supprimer</button>
          </div>)}
        </div>
      </div>
      <div className="card" id="commandes">
        <div className="cardPad">
          <h2 style={{ fontSize: 16 }}>Linked orders</h2>
        </div>
        <div className="tableWrap">
          <table className="data">
            <thead>
              <tr>
                <th>Order</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {data.linkedOrders.length === 0 ? (
                <tr>
                  <td colSpan={3} className="empty">
                    No linked orders
                  </td>
                </tr>
              ) : (
                data.linkedOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={`/orders/${order.id}`}>{order.title || order.product?.name || order.id}</Link>
                    </td>
                    <td>
                      <span className={statusBadge(order.status)}>{order.status}</span>
                    </td>
                    <td>{formatDate(order.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {shareToRevoke ? <ConfirmDialog
        title="Révoquer ce lien ?"
        body="Le lien cessera immédiatement de fonctionner. Cette action ne peut pas être annulée."
        confirmLabel="Révoquer le lien"
        danger
        busy={revokeShare.isPending}
        onCancel={() => setShareToRevoke(null)}
        onConfirm={() => revokeShare.mutate({ shareId: shareToRevoke }, { onSettled: () => setShareToRevoke(null) })}
      /> : null}
      {feedbackToDelete ? <ConfirmDialog
        title={`Supprimer ${feedbackToDelete.label} ?`}
        body="Le retour sera définitivement retiré de l’album."
        confirmLabel="Supprimer"
        danger
        busy={deleteFeedback.isPending}
        onCancel={() => setFeedbackToDelete(null)}
        onConfirm={() => deleteFeedback.mutate({ kind: feedbackToDelete.kind, id: feedbackToDelete.id }, { onSettled: () => setFeedbackToDelete(null) })}
      /> : null}
    </div>
  );
}
