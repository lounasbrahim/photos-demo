import { useState } from "react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { PAGE_SIZE, formatDate } from "@/lib/format";
import { DataToolbar, Pagination, QueryError, TableSkeleton } from "@/components/ui";
import { ChevronRight } from "lucide-react";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

export function AlbumsPage() {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const debouncedSearch = useDebouncedValue(search);
  const { data, isLoading, isFetching, error, refetch } = trpc.admin.albums.list.useQuery({
    search: debouncedSearch || undefined,
    limit: PAGE_SIZE,
    offset,
  }, { placeholderData: (previous) => previous });

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <h1>Albums</h1>
          <p>Customer and studio galleries. Read-only — edits stay in the product app.</p>
        </div>
      </div>
      <DataToolbar
        search={search}
        onSearch={(value) => { setSearch(value); setOffset(0); }}
        placeholder="Rechercher un album ou son propriétaire…"
        total={data?.total}
        label="albums"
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
          <div className="empty">No albums found.</div>
        ) : (
          <>
            <div className="tableWrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Album</th>
                    <th>Owner</th>
                    <th>Photos</th>
                    <th>Shares</th>
                    <th>Updated</th>
                    <th aria-label="Ouvrir"></th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((album) => (
                    <tr key={album.id}>
                      <td>
                        <Link to={`/albums/${album.id}`}>{album.title || "Untitled album"}</Link>
                      </td>
                      <td>
                        {album.userId ? (
                          <Link to={`/users/${album.userId}`}>{album.userName || album.userEmail}</Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{album.photoCount}</td>
                      <td>{album.shareCount}</td>
                      <td>{formatDate(album.updatedAt)}</td>
                      <td className="tableAction"><Link to={`/albums/${album.id}`} aria-label={`Ouvrir ${album.title || "Album"}`}><ChevronRight size={16} /></Link></td>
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
