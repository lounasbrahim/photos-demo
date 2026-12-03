import { useState } from "react";
import { Link } from "react-router-dom";
import { Ban, BookOpen, Copy, ExternalLink, Images, KeyRound, RotateCw, Rows3 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { PAGE_SIZE, formatDate, formatNumber, shortId } from "@/lib/format";
import { ActionMenu, ConfirmDialog, DataToolbar, Pagination, QueryError, TableSkeleton } from "@/components/ui";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { SHARE_KIND_LABELS, SHARE_PERMISSION_LABELS, sharePublicUrl, shareStatus, type ShareKind } from "@/lib/shares";

function targetPath(kind: ShareKind, targetId: string, orderId: string | null) {
  return kind === "album" ? `/albums/${targetId}` : `/orders/${orderId ?? targetId}`;
}

export function SharesPage() {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<ShareKind | "">("");
  const [offset, setOffset] = useState(0);
  const [shareToRevoke, setShareToRevoke] = useState<{ id: string; kind: ShareKind } | null>(null);
  const debouncedSearch = useDebouncedValue(search);
  const utils = trpc.useUtils();
  const input = {
    search: debouncedSearch || undefined,
    kind: kind || undefined,
    limit: PAGE_SIZE,
    offset,
  };
  const { data, isLoading, isFetching, error, refetch } = trpc.admin.shares.list.useQuery(input, {
    placeholderData: (previous) => previous,
  });
  const renewShare = trpc.admin.shares.renew.useMutation({
    onSuccess: () => utils.admin.shares.list.invalidate(),
  });
  const revokeShare = trpc.admin.shares.revoke.useMutation({
    onSuccess: () => utils.admin.shares.list.invalidate(),
  });

  const resetFilters = () => {
    setSearch("");
    setKind("");
    setOffset(0);
  };

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <h1>Partages</h1>
          <p>Tous les liens partagés : albums, livres et unités photo.</p>
        </div>
      </div>
      {data?.summary ? <div className="statGrid shareStats">
        <div className="statCard">
          <div className="label">Liens actifs</div>
          <div className="value">{formatNumber(data.summary.active)}</div>
          <div className="hint">sur {formatNumber(data.summary.total)} partages</div>
        </div>
        <div className="statCard">
          <div className="label">Albums</div>
          <div className="value">{formatNumber(data.summary.albums)}</div>
        </div>
        <div className="statCard">
          <div className="label">Livres et tirages</div>
          <div className="value">{formatNumber(data.summary.books + data.summary.orders)}</div>
          <div className="hint">{data.summary.books} livres · {data.summary.orders} tirages</div>
        </div>
        <div className="statCard">
          <div className="label">À surveiller</div>
          <div className="value">{formatNumber(data.summary.expired + data.summary.expiringSoon)}</div>
          <div className="hint">{data.summary.expiringSoon} bientôt expirés · {data.summary.expired} expirés</div>
        </div>
      </div> : null}
      <DataToolbar
        search={search}
        onSearch={(value) => { setSearch(value); setOffset(0); }}
        placeholder="Rechercher un partage, un projet ou son propriétaire…"
        total={data?.total}
        label="partages"
        hasFilters={Boolean(search || kind)}
        onClear={resetFilters}
        isSearching={search !== debouncedSearch || isFetching}
      >
        <select
          className="select"
          aria-label="Filtrer par type"
          value={kind}
          onChange={(event) => { setKind(event.target.value as ShareKind | ""); setOffset(0); }}
        >
          <option value="">Tous les types</option>
          <option value="album">Albums</option>
          <option value="book">Livres</option>
          <option value="order">Unités photo</option>
        </select>
      </DataToolbar>
      <div className="card">
        {isLoading ? (
          <TableSkeleton columns={7} />
        ) : error ? (
          <QueryError message={error.message} onRetry={() => void refetch()} />
        ) : !data?.items.length ? (
          <div className="empty">Aucun partage trouvé.</div>
        ) : (
          <>
            <div className="tableWrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Projet</th>
                    <th>Propriétaire</th>
                    <th>Accès</th>
                    <th>Expiration</th>
                    <th>Créé le</th>
                    <th aria-label="Actions"></th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((share) => {
                    const Icon = share.kind === "album" ? Images : share.kind === "book" ? BookOpen : Rows3;
                    const status = shareStatus(share.expiresAt);
                    const publicUrl = sharePublicUrl(share.kind, share.token);
                    return (
                      <tr key={`${share.kind}-${share.id}`}>
                        <td><span className="badge badgeInfo"><Icon size={13} /> {SHARE_KIND_LABELS[share.kind]}</span></td>
                        <td>
                          <Link to={targetPath(share.kind, share.targetId, share.orderId)}>
                            {share.targetTitle || share.productName || "Sans titre"}
                          </Link>
                          <div className="mono">{shortId(share.token)}</div>
                        </td>
                        <td>
                          {share.userId ? <Link to={`/users/${share.userId}`}>{share.userName || share.userEmail}</Link> : "—"}
                        </td>
                        <td>
                          <span className="badge badgeNeutral">{SHARE_PERMISSION_LABELS[share.permission]}</span>
                          {share.passwordProtected ? <span title="Protégé par mot de passe"> <KeyRound size={14} /></span> : null}
                        </td>
                        <td>
                          <span className={status.badge}>{status.label}</span>
                          {share.expiresAt ? <div className="muted">{formatDate(share.expiresAt)}</div> : null}
                        </td>
                        <td>{formatDate(share.createdAt)}</td>
                        <td className="tableAction">
                          <ActionMenu
                            label={`Actions pour ${share.targetTitle || share.productName || "ce partage"}`}
                            items={[
                              { label: "Copier le lien", icon: <Copy size={15} />, onSelect: () => void navigator.clipboard.writeText(publicUrl) },
                              { label: "Ouvrir le lien", icon: <ExternalLink size={15} />, href: publicUrl, external: true },
                              { label: "Prolonger de 30 jours", icon: <RotateCw size={15} />, disabled: renewShare.isPending, onSelect: () => renewShare.mutate({ kind: share.kind, shareId: share.id, days: 30 }) },
                              { label: "Révoquer", icon: <Ban size={15} />, danger: true, disabled: revokeShare.isPending, onSelect: () => setShareToRevoke({ id: share.id, kind: share.kind }) },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination offset={offset} limit={PAGE_SIZE} total={data.total} onChange={setOffset} />
          </>
        )}
      </div>
      {shareToRevoke ? <ConfirmDialog
        title="Révoquer ce lien ?"
        body="Le lien cessera immédiatement de fonctionner. Cette action ne peut pas être annulée."
        confirmLabel="Révoquer le lien"
        danger
        busy={revokeShare.isPending}
        onCancel={() => setShareToRevoke(null)}
        onConfirm={() => revokeShare.mutate(
          { kind: shareToRevoke.kind, shareId: shareToRevoke.id },
          { onSettled: () => setShareToRevoke(null) },
        )}
      /> : null}
    </div>
  );
}
