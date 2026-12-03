import { useState } from "react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { PAGE_SIZE, formatDate } from "@/lib/format";
import { Pagination, statusBadge } from "@/components/ui";
import { DataToolbar, QueryError, TableSkeleton } from "@/components/ui";
import { ChevronRight } from "lucide-react";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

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

export function OrdersPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [productType, setProductType] = useState<"BOOK" | "PHOTO_PRINT" | "">("");
  const [offset, setOffset] = useState(0);
  const debouncedSearch = useDebouncedValue(search);
  const { data, isLoading, isFetching, error, refetch } = trpc.admin.orders.list.useQuery({
    search: debouncedSearch || undefined,
    status: (status || undefined) as (typeof STATUSES)[number] | undefined,
    productType: productType || undefined,
    limit: PAGE_SIZE,
    offset,
  }, { placeholderData: (previous) => previous });

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <h1>Orders</h1>
          <p>Every book and print order on the platform, including drafts and failures.</p>
        </div>
      </div>
      <DataToolbar
        search={search}
        onSearch={(value) => { setSearch(value); setOffset(0); }}
        placeholder="Rechercher une commande, un client ou un identifiant…"
        total={data?.total}
        label="commandes"
        hasFilters={Boolean(search || status || productType)}
        onClear={() => { setSearch(""); setStatus(""); setProductType(""); setOffset(0); }}
        isSearching={search !== debouncedSearch || isFetching}
      >
        <select
          className="select"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">Tous les statuts</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={productType}
          onChange={(e) => {
            setProductType(e.target.value as typeof productType);
            setOffset(0);
          }}
        >
          <option value="">Tous les produits</option>
          <option value="BOOK">Livres</option>
          <option value="PHOTO_PRINT">Tirages photo</option>
        </select>
      </DataToolbar>
      <div className="card">
        {isLoading ? (
          <TableSkeleton columns={6} />
        ) : error ? (
          <QueryError message={error.message} onRetry={() => void refetch()} />
        ) : !data?.items.length ? (
          <div className="empty">No orders match these filters.</div>
        ) : (
          <>
            <div className="tableWrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Status</th>
                    <th>Cost</th>
                    <th>Created</th>
                    <th aria-label="Ouvrir"></th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <Link to={`/orders/${order.id}`}>{order.title || order.productName || "Untitled"}</Link>
                        <div className="mono">{order.productType ?? "—"}</div>
                      </td>
                      <td>
                        {order.userId ? (
                          <Link to={`/users/${order.userId}`}>{order.userName || order.userEmail}</Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <span className={statusBadge(order.status)}>{order.status}</span>
                        {order.errorMessage ? <div className="error">{order.errorMessage}</div> : null}
                      </td>
                      <td>{order.cost}</td>
                      <td>{formatDate(order.createdAt)}</td>
                      <td className="tableAction"><Link to={`/orders/${order.id}`} aria-label={`Ouvrir ${order.title || order.id}`}><ChevronRight size={16} /></Link></td>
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
