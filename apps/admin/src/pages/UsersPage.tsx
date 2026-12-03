import { useState } from "react";
import { Link } from "react-router-dom";
import { ACCOUNT_STATUSES, USER_ROLES, type AccountStatus, type UserRole } from "@photos/shared";
import { trpc } from "@/lib/trpc";
import { PAGE_SIZE, formatDate } from "@/lib/format";
import { DataToolbar, Pagination, QueryError, TableSkeleton, accountBadge, roleBadge } from "@/components/ui";
import { ChevronRight } from "lucide-react";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

export function UsersPage() {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<UserRole | "">("");
  const [accountStatus, setAccountStatus] = useState<AccountStatus | "">("");
  const [offset, setOffset] = useState(0);
  const debouncedSearch = useDebouncedValue(search);
  const { data, isLoading, isFetching, error, refetch } = trpc.admin.users.list.useQuery({
    search: debouncedSearch || undefined,
    role: role || undefined,
    accountStatus: accountStatus || undefined,
    limit: PAGE_SIZE,
    offset,
  }, { placeholderData: (previous) => previous });

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <h1>Users</h1>
          <p>Customers, photographers, and admins. Roles and credits are managed here.</p>
        </div>
      </div>
      <DataToolbar
        search={search}
        onSearch={(value) => { setSearch(value); setOffset(0); }}
        placeholder="Rechercher un nom, un e-mail ou un studio…"
        total={data?.total}
        label="utilisateurs"
        hasFilters={Boolean(search || role || accountStatus)}
        onClear={() => { setSearch(""); setRole(""); setAccountStatus(""); setOffset(0); }}
        isSearching={search !== debouncedSearch || isFetching}
      >
        <select
          className="select"
          value={role}
          onChange={(e) => {
            setRole(e.target.value as UserRole | "");
            setOffset(0);
          }}
        >
          <option value="">Tous les rôles</option>
          {USER_ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={accountStatus}
          onChange={(e) => {
            setAccountStatus(e.target.value as AccountStatus | "");
            setOffset(0);
          }}
        >
          <option value="">Tous les statuts</option>
          {ACCOUNT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </DataToolbar>
      <div className="card">
        {isLoading ? (
          <TableSkeleton columns={6} />
        ) : error ? (
          <QueryError message={error.message} onRetry={() => void refetch()} />
        ) : !data?.items.length ? (
          <div className="empty">No users match these filters.</div>
        ) : (
          <>
            <div className="tableWrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Credits</th>
                    <th>Joined</th>
                    <th aria-label="Ouvrir"></th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <Link to={`/users/${user.id}`}>{user.name || user.email}</Link>
                        <div className="mono">{user.email}</div>
                      </td>
                      <td>
                        <span className={roleBadge(user.role)}>{user.role}</span>
                        {user.proName ? <div className="muted">{user.proName}</div> : null}
                      </td>
                      <td>
                        <span className={accountBadge(user.accountStatus)}>{user.accountStatus}</span>
                      </td>
                      <td>
                        {user.printCredits ?? 0} print · {user.bookCredits ?? 0} book
                      </td>
                      <td>{formatDate(user.createdAt)}</td>
                      <td className="tableAction"><Link to={`/users/${user.id}`} aria-label={`Ouvrir ${user.name || user.email}`}><ChevronRight size={16} /></Link></td>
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
