import { useState } from "react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { PAGE_SIZE, formatDate } from "@/lib/format";
import { DataToolbar, Pagination, QueryError, TableSkeleton } from "@/components/ui";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { ChevronRight, ScrollText } from "lucide-react";

function actionLabel(action: string) {
  return action.replace(/_/g, " ").replace(/^./, (letter: string) => letter.toUpperCase());
}

export function AuditPage() {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const debouncedSearch = useDebouncedValue(search);
  const { data, isLoading, isFetching, error, refetch } = trpc.admin.audit.list.useQuery({
    search: debouncedSearch || undefined,
    limit: PAGE_SIZE,
    offset,
  }, { placeholderData: (previous) => previous });

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <span className="eyebrow">Traçabilité</span>
          <h1>Journal d’audit</h1>
          <p>Actions sensibles effectuées par les administrateurs de la plateforme.</p>
        </div>
      </div>
      <DataToolbar
        search={search}
        onSearch={(value) => { setSearch(value); setOffset(0); }}
        placeholder="Rechercher une action, une cible ou un administrateur…"
        total={data?.total}
        label="événements"
        hasFilters={Boolean(search)}
        onClear={() => { setSearch(""); setOffset(0); }}
        isSearching={search !== debouncedSearch || isFetching}
      />
      <div className="card">
        {isLoading ? (
          <TableSkeleton columns={6} />
        ) : error ? (
          <QueryError message={error.message} onRetry={() => void refetch()} />
        ) : !data?.items.length ? (
          <div className="emptyState"><ScrollText /><strong>Aucun événement</strong><span>Modifiez votre recherche ou revenez plus tard.</span></div>
        ) : (
          <>
            <div className="tableWrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Target</th>
                    <th>Detail</th>
                    <th aria-label="Ouvrir"></th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => (
                    <tr key={row.id}>
                      <td>{formatDate(row.createdAt)}</td>
                      <td>
                        {row.actorId ? (
                          <Link to={`/users/${row.actorId}`}>{row.actorName || row.actorEmail}</Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td><span className="badge badgeNeutral">{actionLabel(row.action)}</span></td>
                      <td>
                        {row.targetType}
                        {row.targetId && row.targetType === "user" ? (
                          <>
                            {" "}
                            <Link to={`/users/${row.targetId}`}>utilisateur</Link>
                          </>
                        ) : row.targetId && row.targetType === "order" ? (
                          <>
                            {" "}
                            <Link to={`/orders/${row.targetId}`}>commande</Link>
                          </>
                        ) : row.targetId ? (
                          <div className="mono">{row.targetId}</div>
                        ) : null}
                      </td>
                      <td>{row.metadata ? <details className="auditDetail"><summary>Voir le détail</summary><pre>{row.metadata}</pre></details> : "—"}</td>
                      <td className="tableAction">{row.targetId && (row.targetType === "user" || row.targetType === "order") ? <Link to={`/${row.targetType === "user" ? "users" : "orders"}/${row.targetId}`} aria-label="Ouvrir la cible"><ChevronRight size={16} /></Link> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination offset={offset} limit={PAGE_SIZE} total={data.total} onChange={setOffset} />
          </>
        )}
      </div>
    </div>
  );
}
