import { trpc } from "@/lib/trpc";
import { formatDate } from "@/lib/format";
import { ActionFeedback, QueryError } from "@/components/ui";
import { RefreshCw } from "lucide-react";

export function SystemPage() {
  const utils = trpc.useUtils();
  const health = trpc.admin.system.health.useQuery(undefined, { refetchInterval: 30_000 });
  const queues = trpc.admin.system.queues.useQuery(undefined, { refetchInterval: 30_000 });
  const failed = trpc.admin.system.failedJobs.useQuery({ limit: 50 }, { refetchInterval: 30_000 });
  const retry = trpc.admin.system.retryJob.useMutation({
    onSuccess: () => {
      void utils.admin.system.failedJobs.invalidate();
      void utils.admin.system.queues.invalidate();
    },
  });
  const refreshing = health.isFetching || queues.isFetching || failed.isFetching;
  const refreshAll = () => void Promise.all([health.refetch(), queues.refetch(), failed.refetch()]);

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <span className="eyebrow">Supervision</span>
          <h1>Système</h1>
          <p>Santé de l’infrastructure et files de traitements en arrière-plan.</p>
        </div>
        <button className="btn" disabled={refreshing} onClick={refreshAll}><RefreshCw size={15} className={refreshing ? "spin" : ""} /> {refreshing ? "Actualisation…" : "Actualiser"}</button>
      </div>

      <div className="statGrid">
        <div className="statCard">
          <div className="label">Postgres</div>
          <div className="value">{health.data?.database.ok ? "OK" : health.isLoading ? "…" : "Indisponible"}</div>
          {"error" in (health.data?.database ?? {}) ? (
            <div className="hint">{(health.data?.database as { error?: string }).error}</div>
          ) : null}
        </div>
        <div className="statCard">
          <div className="label">Redis</div>
          <div className="value">{health.data?.redis.ok ? "OK" : health.isLoading ? "…" : "Indisponible"}</div>
          {"error" in (health.data?.redis ?? {}) ? (
            <div className="hint">{(health.data?.redis as { error?: string }).error}</div>
          ) : null}
        </div>
        <div className="statCard">
          <div className="label">Dernière vérification</div>
          <div className="value" style={{ fontSize: 16 }}>
            {health.data ? formatDate(health.data.timestamp) : "—"}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="cardPad">
          <h2 style={{ fontSize: 16 }}>Files de traitement</h2>
        </div>
        <div className="tableWrap">
          <table className="data">
            <thead>
              <tr>
                <th>File</th>
                <th>En attente</th>
                <th>Actifs</th>
                <th>Différés</th>
                <th>Échoués</th>
                <th>Terminés</th>
              </tr>
            </thead>
            <tbody>
              {queues.error ? <tr><td colSpan={6}><QueryError message={queues.error.message} onRetry={() => void queues.refetch()} /></td></tr> : queues.data
                ? Object.entries(queues.data).map(([name, counts]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{counts.waiting}</td>
                      <td>{counts.active}</td>
                      <td>{counts.delayed}</td>
                      <td>{counts.failed}</td>
                      <td>{counts.completed}</td>
                    </tr>
                  ))
                : Array.from({ length: 3 }, (_, row) => (
                    <tr key={row} aria-label="Chargement">
                      {Array.from({ length: 6 }, (_, column) => (
                        <td key={column}><span className="skeletonLine" style={{ width: `${55 + ((row + column) % 4) * 10}%` }} /></td>
                      ))}
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="cardPad">
          <h2 style={{ fontSize: 16 }}>Traitements échoués</h2>
        </div>
        <div className="tableWrap">
          <table className="data">
            <thead>
              <tr>
                <th>File</th>
                <th>Traitement</th>
                <th>Motif</th>
                <th>Date</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {failed.error ? <tr><td colSpan={5}><QueryError message={failed.error.message} onRetry={() => void failed.refetch()} /></td></tr> : failed.isLoading ? (
                Array.from({ length: 3 }, (_, row) => (
                  <tr key={row} aria-label="Chargement">
                    {Array.from({ length: 5 }, (_, column) => (
                      <td key={column}><span className="skeletonLine" style={{ width: `${55 + ((row + column) % 4) * 10}%` }} /></td>
                    ))}
                  </tr>
                ))
              ) : !failed.data?.length ? (
                <tr>
                  <td colSpan={5} className="empty">
                    Aucun traitement échoué
                  </td>
                </tr>
              ) : (
                failed.data.map((job) => (
                  <tr key={`${job.queue}-${job.id}`}>
                    <td>{job.queue}</td>
                    <td>
                      <div className="mono">{job.id}</div>
                      <div className="muted">{job.name}</div>
                    </td>
                    <td>{job.failedReason || "—"}</td>
                    <td>{job.finishedOn ? formatDate(job.finishedOn) : formatDate(job.timestamp)}</td>
                    <td>
                      {job.id ? (
                        <button
                          className="btn"
                          disabled={retry.isPending}
                          onClick={() => retry.mutate({ queue: job.queue, jobId: job.id! })}
                        >
                          {retry.isPending ? "Relance…" : "Relancer"}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <ActionFeedback pending={retry.isPending} success={retry.isSuccess} error={retry.error?.message} successMessage="Traitement replacé dans la file." />
    </div>
  );
}
