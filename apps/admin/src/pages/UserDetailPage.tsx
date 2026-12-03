import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { USER_ROLES, type UserRole } from "@photos/shared";
import { trpc } from "@/lib/trpc";
import { formatDate, formatNumber } from "@/lib/format";
import { ConfirmDialog, CopyButton, DetailNav, PageBack, accountBadge, roleBadge, statusBadge } from "@/components/ui";
import { Monitor, Smartphone, ShieldCheck, LogOut } from "lucide-react";

function describeDevice(userAgent: string | null) {
  if (!userAgent) return { name: "Appareil inconnu", browser: "User-agent indisponible", mobile: false };
  const mobile = /Mobile|Android|iPhone|iPad/i.test(userAgent);
  const os = /iPhone|iPad/.test(userAgent) ? "iOS" : /Android/.test(userAgent) ? "Android" : /Mac OS/.test(userAgent) ? "macOS" : /Windows/.test(userAgent) ? "Windows" : /Linux/.test(userAgent) ? "Linux" : "Autre OS";
  const browser = /Edg\//.test(userAgent) ? "Edge" : /Chrome\//.test(userAgent) ? "Chrome" : /Firefox\//.test(userAgent) ? "Firefox" : /Safari\//.test(userAgent) ? "Safari" : "Navigateur inconnu";
  return { name: `${mobile ? "Mobile" : "Ordinateur"} · ${os}`, browser, mobile };
}

export function UserDetailPage() {
  const { id = "" } = useParams();
  const utils = trpc.useUtils();
  const { data, isLoading, error } = trpc.admin.users.getById.useQuery({ id });
  const updateRole = trpc.admin.users.updateRole.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const setCredits = trpc.admin.users.setCredits.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const renew = trpc.admin.users.renewCredits.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const setStatus = trpc.admin.users.setStatus.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const setNotes = trpc.admin.users.setNotes.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const setFrozen = trpc.admin.users.setSharesFrozen.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const setVerified = trpc.admin.users.setEmailVerified.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const revokeSessions = trpc.admin.users.revokeSessions.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const revokeSession = trpc.admin.users.revokeSession.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });
  const revokeShares = trpc.admin.users.revokeAllShares.useMutation({
    onSuccess: () => utils.admin.users.getById.invalidate({ id }),
  });

  const [role, setRole] = useState<UserRole | "">("");
  const [proName, setProName] = useState<string | null>(null);
  const [printCredits, setPrintCredits] = useState("");
  const [bookCredits, setBookCredits] = useState("");
  const [initialPrint, setInitialPrint] = useState("");
  const [initialBook, setInitialBook] = useState("");
  const [statusReason, setStatusReason] = useState("");
  const [notes, setNotesDraft] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"suspend" | "ban" | "restore" | "kick" | "shares" | null>(null);

  if (isLoading) return <p className="muted">Loading user…</p>;
  if (error || !data) return <p className="error">{error?.message ?? "User not found"}</p>;

  const currentRole = (role || data.user.role) as UserRole;

  return (
    <div className="page">
      <PageBack to="/users">Retour aux utilisateurs</PageBack>
      <div className="pageHeader">
        <div>
          <h1>{data.user.name || data.user.email}</h1>
          <p>{data.user.email} <CopyButton value={data.user.id} label="Copier l’ID" /></p>
        </div>
        <div className="row">
          <span className={roleBadge(data.user.role)}>{data.user.role}</span>
          <span className={accountBadge(data.user.accountStatus)}>{data.user.accountStatus}</span>
        </div>
      </div>

      <DetailNav items={[
        { id: "profil", label: "Profil" },
        { id: "acces", label: "Accès", count: data.sessions.length },
        { id: "credits", label: "Crédits" },
        { id: "moderation", label: "Modération" },
        { id: "commandes", label: "Commandes", count: data.recentOrders.length },
      ]} />

      <div className="statGrid">
        <div className="statCard">
          <div className="label">Orders</div>
          <div className="value">{formatNumber(data.stats.orders)}</div>
        </div>
        <div className="statCard">
          <div className="label">Delivered</div>
          <div className="value">{formatNumber(data.stats.delivered)}</div>
        </div>
        <div className="statCard">
          <div className="label">Albums / photos</div>
          <div className="value">
            {data.stats.albums}/{data.stats.photos}
          </div>
        </div>
        <div className="statCard">
          <div className="label">Credit spend</div>
          <div className="value">{formatNumber(data.stats.spend)}</div>
        </div>
      </div>

      <div className="card cardPad stack" id="profil">
        <h2 style={{ fontSize: 16 }}>Profile</h2>
        <dl className="dl">
          <dt>User ID</dt>
          <dd className="mono">{data.user.id}</dd>
          <dt>Studio name</dt>
          <dd>{data.user.proName || "—"}</dd>
          <dt>Email verified</dt>
          <dd>
            {data.user.emailVerified ? "Yes" : "No"}{" "}
            <button
              className="btn"
              disabled={setVerified.isPending}
              onClick={() => setVerified.mutate({ id, verified: !data.user.emailVerified })}
            >
              {data.user.emailVerified ? "Mark unverified" : "Mark verified"}
            </button>
          </dd>
          <dt>Created</dt>
          <dd>{formatDate(data.user.createdAt)}</dd>
        </dl>
        <div className="formGrid">
          <label className="field">
            Role
            <select
              className="select"
              value={currentRole}
              onChange={(e) => setRole(e.target.value as UserRole)}
            >
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          {currentRole === "pro" ? (
            <label className="field">
              Studio name
              <input
                className="input"
                value={proName ?? data.user.proName ?? ""}
                onChange={(e) => setProName(e.target.value)}
              />
            </label>
          ) : null}
        </div>
        <div>
          <button
            className="btn btnPrimary"
            disabled={updateRole.isPending}
            onClick={() =>
              updateRole.mutate({
                id,
                role: currentRole,
                proName: currentRole === "pro" ? proName ?? data.user.proName ?? undefined : undefined,
              })
            }
          >
            Save role
          </button>
          {updateRole.error ? <div className="error">{updateRole.error.message}</div> : null}
        </div>
      </div>

      <div className="card cardPad stack" id="acces">
        <div className="sectionTitle">
          <div><h2>Sessions actives</h2><p className="muted">Connexions, appareils et adresses IP actuellement valides.</p></div>
          <span className="summaryPill"><ShieldCheck size={15} /> {data.sessions.length} active{data.sessions.length === 1 ? "" : "s"}</span>
        </div>
        {data.sessions.length === 0 ? <div className="empty">Aucune session active.</div> : data.sessions.map((session) => {
          const device = describeDevice(session.userAgent);
          return <div className="feedbackItem" key={session.id}>
            <div className="device">
              <div className="deviceIcon">{device.mobile ? <Smartphone size={19} /> : <Monitor size={19} />}</div>
              <div><strong>{device.name}</strong><div className="muted">{device.browser} · IP {session.ipAddress || "inconnue"}</div><div className="muted">Connexion {formatDate(session.createdAt)} · dernière activité {formatDate(session.updatedAt)} · expire {formatDate(session.expiresAt)}</div></div>
            </div>
            <button className="btn" disabled={revokeSession.isPending} onClick={() => revokeSession.mutate({ id, sessionId: session.id })}><LogOut size={15} /> Terminer</button>
          </div>;
        })}
        <p className="muted">Le journal ci-dessus reflète les sessions encore actives. Les actions administrateur de déconnexion et de bannissement sont conservées dans le journal d’audit.</p>
      </div>

      <div className="card">
        <div className="cardPad sectionTitle"><div><h2>Journal de connexion</h2><p className="muted">100 derniers sign-in / sign-out enregistrés.</p></div><span className="summaryPill">{data.authEvents.length} événements</span></div>
        <div className="tableWrap"><table className="data"><thead><tr><th>Événement</th><th>Appareil</th><th>Adresse IP</th><th>Date</th></tr></thead><tbody>
          {data.authEvents.length === 0 ? <tr><td colSpan={4} className="empty">Aucun événement enregistré depuis l’activation du journal.</td></tr> : data.authEvents.map((event) => {
            const device = describeDevice(event.userAgent);
            return <tr key={event.id}><td><span className={event.type === "sign_in" ? "badge badgeOk" : "badge badgeNeutral"}>{event.type === "sign_in" ? "Connexion" : "Déconnexion"}</span></td><td>{device.name}<div className="muted">{device.browser}</div></td><td className="mono">{event.ipAddress || "—"}</td><td>{formatDate(event.createdAt)}</td></tr>;
          })}
        </tbody></table></div>
      </div>

      <div className="card cardPad stack" id="credits">
        <h2 style={{ fontSize: 16 }}>Credits</h2>
        <p className="muted">
          Current wallet: {data.credits?.printCredits ?? 0} print · {data.credits?.bookCredits ?? 0} book.
          Initial (renewal) amounts: {data.credits?.initialPrintCredits ?? 0} / {data.credits?.initialBookCredits ?? 0}.
        </p>
        <div className="formGrid">
          <label className="field">
            Print credits
            <input className="input" type="number" min={0} value={printCredits} onChange={(e) => setPrintCredits(e.target.value)} />
          </label>
          <label className="field">
            Book credits
            <input className="input" type="number" min={0} value={bookCredits} onChange={(e) => setBookCredits(e.target.value)} />
          </label>
          <label className="field">
            Initial print
            <input className="input" type="number" min={0} value={initialPrint} onChange={(e) => setInitialPrint(e.target.value)} />
          </label>
          <label className="field">
            Initial book
            <input className="input" type="number" min={0} value={initialBook} onChange={(e) => setInitialBook(e.target.value)} />
          </label>
        </div>
        <div className="row">
          <button
            className="btn btnPrimary"
            disabled={setCredits.isPending}
            onClick={() =>
              setCredits.mutate({
                id,
                printCredits: printCredits === "" ? undefined : Number(printCredits),
                bookCredits: bookCredits === "" ? undefined : Number(bookCredits),
                initialPrintCredits: initialPrint === "" ? undefined : Number(initialPrint),
                initialBookCredits: initialBook === "" ? undefined : Number(initialBook),
              })
            }
          >
            Update credits
          </button>
          <button className="btn" disabled={renew.isPending} onClick={() => renew.mutate({ id })}>
            Renew from initial
          </button>
        </div>
        {setCredits.error ? <div className="error">{setCredits.error.message}</div> : null}
        {renew.error ? <div className="error">{renew.error.message}</div> : null}
      </div>

      <div className="card cardPad stack" id="moderation">
        <h2 style={{ fontSize: 16 }}>Moderation</h2>
        <p className="muted">
          Suspend keeps the account signed in but read-only (no uploads, orders, or share writes).
          Ban kicks them out, deletes sessions, and 404s their public share links. You cannot
          suspend or ban an admin — demote them first.
        </p>
        {data.user.statusReason ? (
          <p>
            Current reason: <strong>{data.user.statusReason}</strong>
            {data.user.statusChangedAt ? ` · ${formatDate(data.user.statusChangedAt)}` : ""}
          </p>
        ) : null}
        <label className="field">
          Reason (required to suspend or ban)
          <input
            className="input"
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            placeholder="Abuse, unpaid invoices, leaked share link…"
          />
        </label>
        <div className="row">
          {data.user.accountStatus !== "active" ? (
            <button className="btn btnPrimary" onClick={() => setConfirm("restore")}>
              Restore account
            </button>
          ) : null}
          {data.user.role !== "admin" && data.user.accountStatus !== "suspended" ? (
            <button className="btn" onClick={() => setConfirm("suspend")}>
              Suspend
            </button>
          ) : null}
          {data.user.role !== "admin" && data.user.accountStatus !== "banned" ? (
            <button className="btn btnDanger" onClick={() => setConfirm("ban")}>
              Ban
            </button>
          ) : null}
          <button className="btn" onClick={() => setConfirm("kick")}>
            Sign out all devices
          </button>
        </div>
        {setStatus.error ? <div className="error">{setStatus.error.message}</div> : null}
        <hr style={{ border: 0, borderTop: "1px solid var(--line)" }} />
        <p className="muted">
          Share freeze: {data.user.sharesFrozen ? "frozen — public links 404" : "links work"}.
        </p>
        <div className="row">
          <button
            className="btn"
            disabled={setFrozen.isPending}
            onClick={() => setFrozen.mutate({ id, frozen: !data.user.sharesFrozen })}
          >
            {data.user.sharesFrozen ? "Unfreeze share links" : "Freeze share links"}
          </button>
          <button className="btn btnDanger" onClick={() => setConfirm("shares")}>
            Delete all share links
          </button>
        </div>
        <label className="field">
          Internal notes (not visible to the user)
          <textarea
            className="textarea"
            rows={4}
            value={notes ?? data.user.adminNotes ?? ""}
            onChange={(e) => setNotesDraft(e.target.value)}
          />
        </label>
        <div>
          <button
            className="btn btnPrimary"
            disabled={setNotes.isPending}
            onClick={() => setNotes.mutate({ id, notes: notes ?? data.user.adminNotes ?? "" })}
          >
            Save notes
          </button>
        </div>
      </div>

      <div className="card" id="commandes">
        <div className="cardPad">
          <h2 style={{ fontSize: 16 }}>Recent orders</h2>
        </div>
        <div className="tableWrap">
          <table className="data">
            <thead>
              <tr>
                <th>Order</th>
                <th>Status</th>
                <th>Cost</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {data.recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={4} className="empty">
                    No orders
                  </td>
                </tr>
              ) : (
                data.recentOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={`/orders/${order.id}`}>{order.title || order.productName || "Untitled"}</Link>
                    </td>
                    <td>
                      <span className={statusBadge(order.status)}>{order.status}</span>
                    </td>
                    <td>{order.cost}</td>
                    <td>{formatDate(order.createdAt)}</td>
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
            confirm === "ban"
              ? "Ban this account?"
              : confirm === "suspend"
                ? "Suspend this account?"
                : confirm === "restore"
                  ? "Restore this account?"
                  : confirm === "kick"
                    ? "Sign out all devices?"
                    : "Delete every share link?"
          }
          body={
            confirm === "ban"
              ? "They will be signed out immediately. Login and public share links will stop working."
              : confirm === "suspend"
                ? "They can still sign in and view data, but cannot upload, order, or edit. Share links 404 until restored."
                : confirm === "restore"
                  ? "The account becomes fully active again. Existing share links work unless they were deleted or frozen separately."
                  : confirm === "kick"
                    ? "Every session cookie and native token for this user will be invalidated."
                    : "Album, book, and print share tokens for this user will be deleted. This cannot be undone."
          }
          confirmLabel={
            confirm === "ban"
              ? "Ban"
              : confirm === "suspend"
                ? "Suspend"
                : confirm === "restore"
                  ? "Restore"
                  : confirm === "kick"
                    ? "Sign out devices"
                    : "Delete links"
          }
          danger={confirm === "ban" || confirm === "shares"}
          busy={setStatus.isPending || revokeSessions.isPending || revokeShares.isPending}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm === "kick") {
              revokeSessions.mutate({ id }, { onSettled: () => setConfirm(null) });
              return;
            }
            if (confirm === "shares") {
              revokeShares.mutate({ id }, { onSettled: () => setConfirm(null) });
              return;
            }
            const status = confirm === "ban" ? "banned" : confirm === "suspend" ? "suspended" : "active";
            setStatus.mutate(
              { id, status, reason: statusReason || undefined },
              { onSettled: () => setConfirm(null) },
            );
          }}
        />
      ) : null}
    </div>
  );
}
