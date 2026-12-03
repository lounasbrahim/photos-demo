import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, BookOpenCheck, Clock3, Mail, MessageCircle, Smartphone, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { PAGE_SIZE, formatDate } from "@/lib/format";
import { DataToolbar, Pagination, QueryError, TableSkeleton } from "@/components/ui";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

function idleDays(value: string | Date) {
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000));
}

export function PartialsPage() {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [reminderId, setReminderId] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search);
  const { data, isLoading, isFetching, error, refetch } = trpc.admin.partials.list.useQuery(
    { search: debouncedSearch || undefined, limit: PAGE_SIZE, offset },
    { placeholderData: (previous) => previous },
  );
  const reminder = data?.items.find((item) => item.id === reminderId);

  useEffect(() => {
    if (!reminderId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReminderId(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [reminderId]);

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <span className="eyebrow">Relance commerciale</span>
          <h1>Livres prêts à commander</h1>
          <p>Livres finalisés (finition confirmée et pages créées) encore enregistrés en brouillon.</p>
        </div>
        <div className="summaryPill"><BookOpenCheck size={16} /> {data?.total ?? 0} opportunités</div>
      </div>
      <DataToolbar
        search={search}
        onSearch={(value) => { setSearch(value); setOffset(0); }}
        placeholder="Rechercher un client ou un livre…"
        total={data?.total}
        label="opportunités"
        hasFilters={Boolean(search)}
        onClear={() => { setSearch(""); setOffset(0); }}
        isSearching={search !== debouncedSearch || isFetching}
      />
      <div className="card">
        {isLoading ? <TableSkeleton columns={5} /> : error ? (
          <QueryError message={error.message} onRetry={() => void refetch()} />
        ) : !data?.items.length ? (
          <div className="emptyState"><BookOpenCheck size={34} /><strong>Aucun livre à relancer</strong><span>Les livres prêts mais non commandés apparaîtront ici.</span></div>
        ) : <>
          <div className="tableWrap"><table className="data"><thead><tr><th>Projet</th><th>Client</th><th>Progression</th><th>Inactif depuis</th><th>Action</th></tr></thead><tbody>
            {data.items.map((item) => <tr key={item.id}>
              <td><Link to={`/orders/${item.id}`}>{item.title || item.productName || "Livre sans titre"}</Link><div className="mono">{item.id}</div></td>
              <td>{item.userId ? <Link to={`/users/${item.userId}`}>{item.userName || item.userEmail}</Link> : "—"}<div className="muted">{item.userEmail}</div></td>
              <td><span className="badge badgeAccent">{item.pageCount} pages</span><div className="muted">Finition confirmée</div></td>
              <td><div className="row"><Clock3 size={15} /><strong>{idleDays(item.updatedAt)} j</strong></div><div className="muted">{formatDate(item.updatedAt)}</div></td>
              <td>{item.userEmail ? <button className="btn btnPrimary reminderTrigger" onClick={() => setReminderId(item.id)}><Mail size={15} /> Relancer</button> : "—"}</td>
            </tr>)}
          </tbody></table></div>
          <Pagination offset={offset} limit={PAGE_SIZE} total={data.total} onChange={setOffset} />
        </>}
      </div>
      {reminder ? (
        <div className="modalBackdrop" onClick={() => setReminderId(null)}>
          <div className="modal reminderModal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="reminder-title">
            <div className="sectionTitle">
              <div>
                <span className="eyebrow">Relance client</span>
                <h2 id="reminder-title">Choisir un canal</h2>
              </div>
              <button className="btn btnGhost reminderClose" onClick={() => setReminderId(null)} aria-label="Fermer la fenêtre"><X size={18} /></button>
            </div>
            <p>
              Préparer une relance pour <strong>{reminder.userName || reminder.userEmail}</strong> à propos de « {reminder.title || reminder.productName || "Livre sans titre"} ».
            </p>
            <div className="reminderOptions">
              <button className="reminderOption" disabled><Mail size={20} /><span><strong>E-mail</strong><small>{reminder.userEmail}</small></span><em>Bientôt</em></button>
              <button className="reminderOption" disabled><MessageCircle size={20} /><span><strong>WhatsApp</strong><small>Message personnalisé</small></span><em>Bientôt</em></button>
              <button className="reminderOption" disabled><Smartphone size={20} /><span><strong>SMS</strong><small>Message court</small></span><em>Bientôt</em></button>
              <button className="reminderOption" disabled><Bell size={20} /><span><strong>Notification</strong><small>Dans l’application</small></span><em>Bientôt</em></button>
            </div>
            <div className="reminderNotice">Aucun message ne sera envoyé pour le moment.</div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setReminderId(null)} autoFocus>Fermer</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
