import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { ActionFeedback, ConfirmDialog, CopyButton, DataToolbar, QueryError, TableSkeleton } from "@/components/ui";

type Draft = {
  name: string;
  description: string;
  baseCost: string;
  active: boolean;
  shortName: string;
  sizeLabel: string;
  priceDA: string;
  binding: string;
  badge: string;
};

function emptyDraft(): Draft {
  return {
    name: "",
    description: "",
    baseCost: "",
    active: true,
    shortName: "",
    sizeLabel: "",
    priceDA: "",
    binding: "",
    badge: "",
  };
}

export function ProductsPage() {
  const utils = trpc.useUtils();
  const { data, isLoading, error, refetch } = trpc.admin.products.list.useQuery();
  const update = trpc.admin.products.update.useMutation({
    onSuccess: () => utils.admin.products.list.invalidate(),
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [category, setCategory] = useState<"ALL" | "BOOK" | "PHOTO_PRINT">("ALL");
  const [search, setSearch] = useState("");
  const [pendingSelectedId, setPendingSelectedId] = useState<string | null>(null);

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filtered = data?.filter((p) =>
    (category === "ALL" || p.type === category) &&
    (!normalizedSearch || p.name.toLocaleLowerCase().includes(normalizedSearch) || p.id.toLocaleLowerCase().includes(normalizedSearch)),
  ) ?? [];
  const selected = data?.find((p) => p.id === selectedId) ?? filtered[0];
  const selectedDraft = selected ? {
    name: selected.name,
    description: selected.description ?? "",
    baseCost: String(selected.baseCost),
    active: selected.active,
    shortName: selected.specs.catalog?.shortName ?? "",
    sizeLabel: selected.specs.catalog?.sizeLabel ?? "",
    priceDA: String(selected.specs.catalog?.priceDA ?? ""),
    binding: selected.specs.catalog?.binding ?? "",
    badge: selected.specs.catalog?.badge ?? "",
  } satisfies Draft : null;
  const isDirty = Boolean(selectedDraft && JSON.stringify(draft) !== JSON.stringify(selectedDraft));

  useEffect(() => {
    if (!selected) return;
    setSelectedId(selected.id);
    setDraft(selectedDraft!);
  }, [selected?.id]);

  return (
    <div className="page">
      <div className="pageHeader">
        <div>
          <span className="eyebrow">Catalogue</span>
          <h1>Products</h1>
          <p>Catalog, pricing, and whether a format is offered in the shop.</p>
        </div>
      </div>
      <DataToolbar
        search={search}
        onSearch={setSearch}
        placeholder="Rechercher un produit ou un identifiant…"
        total={filtered.length}
        label="produits"
        hasFilters={Boolean(search || category !== "ALL")}
        onClear={() => { setSearch(""); setCategory("ALL"); }}
      />
      <div className="tabs">
        {(["ALL", "BOOK", "PHOTO_PRINT"] as const).map((value) => (
          <button key={value} className={`tab ${category === value ? "tabActive" : ""}`} onClick={() => setCategory(value)}>
            {value === "ALL" ? `Tous (${data?.length ?? 0})` : value === "BOOK" ? `Livres (${data?.filter((p) => p.type === value).length ?? 0})` : `Tirages (${data?.filter((p) => p.type === value).length ?? 0})`}
          </button>
        ))}
      </div>
      {isLoading ? (
        <div className="card"><TableSkeleton columns={2} rows={7} /></div>
      ) : error || !data ? (
        <div className="card"><QueryError message={error?.message} onRetry={() => void refetch()} /></div>
      ) : (
        <div className="splitEqual">
          <div className="card">
            {filtered.length === 0 ? <div className="empty">Aucun produit ne correspond aux filtres.</div> : null}
            {filtered.map((product) => (
              <button
                key={product.id}
                className="btn btnGhost"
                style={{
                  width: "100%",
                  justifyContent: "flex-start",
                  borderRadius: 0,
                  border: "none",
                  borderBottom: "1px solid var(--line)",
                  background: product.id === selected?.id ? "var(--accent-soft)" : "transparent",
                }}
                onClick={() => {
                  if (product.id === selected?.id) return;
                  if (isDirty) setPendingSelectedId(product.id);
                  else setSelectedId(product.id);
                }}
              >
                <span>
                  {product.name}
                  <div className="muted">
                    {product.type} · {product.active ? "active" : "hidden"}
                  </div>
                </span>
              </button>
            ))}
          </div>
          {selected ? (
            <div className="card cardPad stack">
              <div className="row">
                <h2 style={{ fontSize: 18 }}>{selected.name}</h2>
                <span className={selected.active ? "badge badgeOk" : "badge badgeNeutral"}>
                  {selected.active ? "Active" : "Hidden"}
                </span>
                {isDirty ? <span className="badge badgeWarn">Modifications non enregistrées</span> : null}
              </div>
              <p className="mono muted">{selected.id}<CopyButton value={selected.id} label="Copier" /></p>
              <div className="formGrid">
                <label className="field">
                  Name
                  <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                </label>
                <label className="field">
                  Base cost (credits)
                  <input className="input" type="number" min={0} value={draft.baseCost} onChange={(e) => setDraft({ ...draft, baseCost: e.target.value })} />
                </label>
                <label className="field">
                  Shop price (DA)
                  <input className="input" type="number" min={0} value={draft.priceDA} onChange={(e) => setDraft({ ...draft, priceDA: e.target.value })} />
                </label>
                <label className="field">
                  Short name
                  <input className="input" value={draft.shortName} onChange={(e) => setDraft({ ...draft, shortName: e.target.value })} />
                </label>
                <label className="field">
                  Size label
                  <input className="input" value={draft.sizeLabel} onChange={(e) => setDraft({ ...draft, sizeLabel: e.target.value })} />
                </label>
                <label className="field">
                  Binding
                  <input className="input" value={draft.binding} onChange={(e) => setDraft({ ...draft, binding: e.target.value })} />
                </label>
                <label className="field">
                  Badge
                  <input className="input" value={draft.badge} onChange={(e) => setDraft({ ...draft, badge: e.target.value })} />
                </label>
              </div>
              <label className="field">
                Description
                <textarea
                  className="textarea"
                  rows={3}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                />
                Visible in shop
              </label>
              <div className="row">
                <button
                  className="btn btnPrimary"
                  disabled={update.isPending || !isDirty || !draft.name.trim()}
                  onClick={() =>
                    update.mutate({
                      id: selected.id,
                      name: draft.name,
                      description: draft.description,
                      baseCost: Number(draft.baseCost),
                      active: draft.active,
                      catalog: {
                        shortName: draft.shortName,
                        sizeLabel: draft.sizeLabel,
                        priceDA: Number(draft.priceDA || 0),
                        binding: draft.binding,
                        badge: draft.badge || undefined,
                      },
                    })
                  }
                >
                  {update.isPending ? "Enregistrement…" : "Enregistrer le produit"}
                </button>
                <button className="btn" disabled={update.isPending || !isDirty || !selectedDraft} onClick={() => selectedDraft && setDraft(selectedDraft)}>Annuler les modifications</button>
                <ActionFeedback pending={update.isPending} success={update.isSuccess} error={update.error?.message} />
              </div>
              <p className="muted">
                Layouts, page sizes, and print specs stay in the product JSON. Change those via seed
                or a dedicated catalog release — this screen covers commercial fields.
              </p>
            </div>
          ) : null}
        </div>
      )}
      {pendingSelectedId ? <ConfirmDialog
        title="Ignorer les modifications ?"
        body="Les changements non enregistrés sur ce produit seront perdus."
        confirmLabel="Ignorer et continuer"
        danger
        onCancel={() => setPendingSelectedId(null)}
        onConfirm={() => { setSelectedId(pendingSelectedId); setPendingSelectedId(null); }}
      /> : null}
    </div>
  );
}
