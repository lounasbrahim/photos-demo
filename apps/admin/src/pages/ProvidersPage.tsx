import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { ActionFeedback, QueryError, TableSkeleton } from "@/components/ui";

export function ProvidersPage() {
  const utils = trpc.useUtils();
  const { data, isLoading, error, refetch } = trpc.admin.providers.list.useQuery();
  const products = trpc.admin.products.list.useQuery();
  const update = trpc.admin.providers.update.useMutation({
    onSuccess: () => utils.admin.providers.list.invalidate(),
  });
  const upsertProduct = trpc.admin.providers.upsertProduct.useMutation({
    onSuccess: () => utils.admin.providers.list.invalidate(),
  });

  const [skuDrafts, setSkuDrafts] = useState<Record<string, string>>({});
  const [newMap, setNewMap] = useState<Record<string, { productId: string; sku: string }>>({});

  if (isLoading) return <div className="card"><TableSkeleton columns={3} rows={5} /></div>;
  if (error || !data) return <div className="card"><QueryError message={error?.message} onRetry={() => void refetch()} /></div>;

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <h1>Print providers</h1>
          <p>Which labs fulfill which products, and whether a provider is accepting jobs.</p>
        </div>
      </div>
      {data.map((provider) => {
        const mappedIds = new Set(provider.providerProducts.map((pp) => pp.productId));
        const unmapped = (products.data ?? []).filter((p) => !mappedIds.has(p.id));
        const draft = newMap[provider.id] ?? { productId: unmapped[0]?.id ?? "", sku: "" };
        return (
          <div key={provider.id} className="card cardPad stack">
            <div className="pageHeader">
              <div>
                <h2 style={{ fontSize: 18 }}>{provider.name}</h2>
                <p className="mono">
                  {provider.id} · {provider.type}
                </p>
              </div>
              <button
                className={provider.active ? "btn" : "btn btnPrimary"}
                disabled={update.isPending}
                onClick={() => update.mutate({ id: provider.id, active: !provider.active })}
              >
                {update.isPending ? "Enregistrement…" : provider.active ? "Désactiver" : "Activer"}
              </button>
            </div>
            <div className="tableWrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU</th>
                    <th>Mapped</th>
                  </tr>
                </thead>
                <tbody>
                  {provider.providerProducts.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="empty">
                        No products mapped
                      </td>
                    </tr>
                  ) : (
                    provider.providerProducts.map((pp) => {
                      const key = `${provider.id}:${pp.productId}`;
                      return (
                        <tr key={pp.id}>
                          <td>
                            {pp.product?.name ?? pp.productId}
                            <div className="mono">{pp.product?.type}</div>
                          </td>
                          <td>
                            <div className="row">
                              <input
                                className="input"
                                value={skuDrafts[key] ?? pp.providerSku ?? ""}
                                onChange={(e) =>
                                  setSkuDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                              />
                              <button
                                className="btn"
                                disabled={upsertProduct.isPending}
                                onClick={() =>
                                  upsertProduct.mutate({
                                    providerId: provider.id,
                                    productId: pp.productId,
                                    providerSku: skuDrafts[key] ?? pp.providerSku,
                                    active: pp.active,
                                  })
                                }
                              >
                                {upsertProduct.isPending ? "Enregistrement…" : "Enregistrer le SKU"}
                              </button>
                            </div>
                          </td>
                          <td>
                            <button
                              className="btn"
                              disabled={upsertProduct.isPending}
                              onClick={() =>
                                upsertProduct.mutate({
                                  providerId: provider.id,
                                  productId: pp.productId,
                                  active: !pp.active,
                                })
                              }
                            >
                              {pp.active ? "Active" : "Off"}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {unmapped.length > 0 ? (
              <div className="row">
                <select
                  className="select"
                  value={draft.productId}
                  onChange={(e) =>
                    setNewMap((prev) => ({
                      ...prev,
                      [provider.id]: { ...draft, productId: e.target.value },
                    }))
                  }
                >
                  {unmapped.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  placeholder="Provider SKU"
                  value={draft.sku}
                  onChange={(e) =>
                    setNewMap((prev) => ({
                      ...prev,
                      [provider.id]: { ...draft, sku: e.target.value },
                    }))
                  }
                />
                <button
                  className="btn btnPrimary"
                  disabled={!draft.productId || upsertProduct.isPending}
                  onClick={() =>
                    upsertProduct.mutate({
                      providerId: provider.id,
                      productId: draft.productId,
                      providerSku: draft.sku || null,
                      active: true,
                    })
                  }
                >
                  {upsertProduct.isPending ? "Association…" : "Associer le produit"}
                </button>
              </div>
            ) : null}
            <ActionFeedback
              pending={update.isPending || upsertProduct.isPending}
              success={update.isSuccess || upsertProduct.isSuccess}
              error={update.error?.message || upsertProduct.error?.message}
            />
          </div>
        );
      })}
    </div>
  );
}
