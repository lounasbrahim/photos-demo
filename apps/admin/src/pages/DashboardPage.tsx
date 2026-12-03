import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { formatDate, formatNumber } from "@/lib/format";
import { roleBadge, statusBadge } from "@/components/ui";

export function DashboardPage() {
  const { data, isLoading, error } = trpc.admin.dashboard.useQuery();

  if (isLoading) return <p className="muted">Loading overview…</p>;
  if (error || !data) return <p className="error">{error?.message ?? "Failed to load"}</p>;

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <h1>Overview</h1>
          <p>Platform activity across users, orders, catalog, and content.</p>
        </div>
      </div>

      <div className="statGrid">
        <Link className="statCard statLink" to="/users">
          <div className="label">Users</div>
          <div className="value">{formatNumber(data.users.total)}</div>
          <div className="hint">
            {data.users.customers} customers · {data.users.pros} pro · {data.users.admins} admin
            {(data.users.suspended || data.users.banned)
              ? ` · ${data.users.suspended} suspended · ${data.users.banned} banned`
              : ""}
          </div>
        </Link>
        <Link className="statCard statLink" to="/orders">
          <div className="label">Orders</div>
          <div className="value">{formatNumber(data.orders.total)}</div>
          <div className="hint">
            {data.orders.active} in progress · {data.orders.failed} failed
          </div>
        </Link>
        <Link className="statCard statLink" to="/orders">
          <div className="label">Credits spent</div>
          <div className="value">{formatNumber(data.orders.revenue)}</div>
          <div className="hint">Excludes drafts and cancellations</div>
        </Link>
        <Link className="statCard statLink" to="/shares">
          <div className="label">Photos</div>
          <div className="value">{formatNumber(data.content.photos)}</div>
          <div className="hint">{formatNumber(data.content.albums)} albums</div>
        </Link>
      </div>

      <div className="statGrid">
        <Link className="statCard statLink" to="/orders">
          <div className="label">Delivered</div>
          <div className="value">{formatNumber(data.orders.delivered)}</div>
        </Link>
        <Link className="statCard statLink" to="/orders">
          <div className="label">Drafts</div>
          <div className="value">{formatNumber(data.orders.drafts)}</div>
        </Link>
        <Link className="statCard statLink" to="/users">
          <div className="label">Print credits in wallets</div>
          <div className="value">{formatNumber(data.content.printCredits)}</div>
        </Link>
        <Link className="statCard statLink" to="/users">
          <div className="label">Book credits in wallets</div>
          <div className="value">{formatNumber(data.content.bookCredits)}</div>
        </Link>
      </div>

      <div className="card cardPad">
        <h2 style={{ fontSize: 16, marginBottom: 12 }}>Orders by status</h2>
        <div className="row">
          {data.ordersByStatus.length === 0 ? (
            <span className="muted">No orders yet</span>
          ) : (
            data.ordersByStatus.map((row) => (
              <span key={row.status} className={statusBadge(row.status)}>
                {row.status} · {row.count}
              </span>
            ))
          )}
        </div>
      </div>

      <div className="split">
        <div className="card">
          <div className="cardPad" style={{ paddingBottom: 8 }}>
            <h2 style={{ fontSize: 16 }}>Recent orders</h2>
          </div>
          <div className="tableWrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {data.recentOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={`/orders/${order.id}`}>{order.title || order.productName || "Untitled"}</Link>
                      <div className="mono">{order.productType ?? "—"}</div>
                    </td>
                    <td>{order.userName || order.userEmail || "—"}</td>
                    <td>
                      <span className={statusBadge(order.status)}>{order.status}</span>
                    </td>
                    <td>{formatDate(order.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="cardPad" style={{ paddingBottom: 8 }}>
            <h2 style={{ fontSize: 16 }}>New users</h2>
          </div>
          <div className="tableWrap">
            <table className="data">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                </tr>
              </thead>
              <tbody>
                {data.recentUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <Link to={`/users/${user.id}`}>{user.name || user.email}</Link>
                      <div className="mono">{user.email}</div>
                    </td>
                    <td>
                      <span className={roleBadge(user.role)}>{user.role}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
