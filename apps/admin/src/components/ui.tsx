import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Check, Copy, MoreHorizontal, RotateCw, Search, SlidersHorizontal, X } from "lucide-react";
import { createPortal } from "react-dom";

export function accountBadge(status: string) {
  if (status === "banned") return "badge badgeDanger";
  if (status === "suspended") return "badge badgeWarn";
  return "badge badgeOk";
}

export function roleBadge(role: string) {
  if (role === "admin") return "badge badgeDanger";
  if (role === "pro") return "badge badgeInfo";
  return "badge badgeNeutral";
}

export function statusBadge(status: string) {
  if (status === "DELIVERED") return "badge badgeOk";
  if (status === "FAILED" || status === "CANCELLED") return "badge badgeDanger";
  if (status === "CREATING") return "badge badgeNeutral";
  if (status === "SHIPPED" || status === "PRINTING" || status === "SUBMITTED") {
    return "badge badgeAccent";
  }
  return "badge badgeWarn";
}

export function Pagination({
  offset,
  limit,
  total,
  onChange,
}: {
  offset: number;
  limit: number;
  total: number;
  onChange: (offset: number) => void;
}) {
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + limit, total);
  const page = Math.floor(offset / limit) + 1;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="pagination">
      <span>{from}–{to} sur {total} <span className="paginationPage">· Page {page}/{pageCount}</span></span>
      <div className="row">
        <button
          className="btn"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          Précédent
        </button>
        <button
          className="btn"
          disabled={offset + limit >= total}
          onClick={() => onChange(offset + limit)}
        >
          Suivant
        </button>
      </div>
    </div>
  );
}

export function DataToolbar({
  search,
  onSearch,
  placeholder,
  total,
  label = "résultats",
  hasFilters,
  onClear,
  isSearching,
  children,
}: {
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
  total?: number;
  label?: string;
  hasFilters?: boolean;
  onClear?: () => void;
  isSearching?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="dataToolbar">
      <div className="dataSearch">
        <Search size={17} aria-hidden="true" />
        <input
          aria-label={placeholder}
          placeholder={placeholder}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
        {search ? (
          <button type="button" onClick={() => onSearch("")} aria-label="Effacer la recherche">
            <X size={15} />
          </button>
        ) : null}
      </div>
      {children ? <div className="dataFilters"><SlidersHorizontal size={16} />{children}</div> : null}
      <div className="dataToolbarMeta" aria-live="polite">
        {hasFilters && onClear ? <button className="clearFilters" onClick={onClear}>Réinitialiser</button> : null}
        {isSearching ? <span className="searchingIndicator"><i /> Recherche…</span> : null}
        <span><strong>{total ?? "—"}</strong> {label}</span>
      </div>
    </div>
  );
}

export function TableSkeleton({ columns = 5, rows = 6 }: { columns?: number; rows?: number }) {
  return (
    <div className="tableWrap" aria-label="Chargement">
      <table className="data"><tbody>
        {Array.from({ length: rows }, (_, row) => (
          <tr key={row}>{Array.from({ length: columns }, (_, column) => (
            <td key={column}><span className="skeletonLine" style={{ width: `${55 + ((row + column) % 4) * 10}%` }} /></td>
          ))}</tr>
        ))}
      </tbody></table>
    </div>
  );
}

export function ActionFeedback({
  pending,
  success,
  error,
  successMessage = "Modification enregistrée.",
}: {
  pending?: boolean;
  success?: boolean;
  error?: string | null;
  successMessage?: string;
}) {
  if (pending) return <div className="actionFeedback actionPending" role="status">Enregistrement en cours…</div>;
  if (error) return <div className="actionFeedback actionError" role="alert">{error}</div>;
  if (success) return <div className="actionFeedback actionSuccess" role="status">{successMessage}</div>;
  return null;
}

export function QueryError({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <div className="queryError" role="alert">
      <div className="queryErrorIcon"><AlertTriangle size={21} /></div>
      <div><strong>Impossible de charger les données</strong><p>{message || "Une erreur inattendue s’est produite."}</p></div>
      <button className="btn" onClick={onRetry}><RotateCw size={15} /> Réessayer</button>
    </div>
  );
}

export function PageBack({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="pageBack" to={to}><ArrowLeft size={15} /> {children}</Link>;
}

export function CopyButton({ value, label = "Copier" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="copyButton"
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        });
      }}
      aria-label={`${label} ${value}`}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copié" : label}
    </button>
  );
}

export function ActionMenu({
  label = "Ouvrir les actions",
  items,
}: {
  label?: string;
  items: Array<{
    label: string;
    icon?: ReactNode;
    href?: string;
    external?: boolean;
    danger?: boolean;
    disabled?: boolean;
    onSelect?: () => void;
  }>;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const closeOnViewportChange = () => setOpen(false);
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeOnViewportChange);
    window.addEventListener("scroll", closeOnViewportChange, true);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeOnViewportChange);
      window.removeEventListener("scroll", closeOnViewportChange, true);
    };
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 210;
      const estimatedHeight = items.length * 39 + 8;
      const top = rect.bottom + estimatedHeight <= window.innerHeight - 8
        ? rect.bottom + 5
        : Math.max(8, rect.top - estimatedHeight - 5);
      setPosition({ top, left: Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)) });
    }
    setOpen(true);
  };

  const menu = open ? createPortal(
    <div
      ref={menuRef}
      className="actionMenuPopover"
      role="menu"
      style={{ top: position.top, left: position.left }}
    >
      {items.map((item) => item.href ? (
        <a
          key={item.label}
          className={item.danger ? "actionMenuDanger" : undefined}
          href={item.href}
          target={item.external ? "_blank" : undefined}
          rel={item.external ? "noreferrer" : undefined}
          role="menuitem"
          onClick={() => setOpen(false)}
        >{item.icon}{item.label}</a>
      ) : (
        <button
          key={item.label}
          type="button"
          className={item.danger ? "actionMenuDanger" : undefined}
          disabled={item.disabled}
          role="menuitem"
          onClick={() => { setOpen(false); item.onSelect?.(); }}
        >{item.icon}{item.label}</button>
      ))}
    </div>,
    document.body,
  ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="actionMenuTrigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      ><MoreHorizontal size={18} /></button>
      {menu}
    </>
  );
}

export function DetailNav({ items }: { items: Array<{ id: string; label: string; count?: number }> }) {
  return (
    <nav className="detailNav" aria-label="Sections de la page">
      {items.map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}{item.count !== undefined ? <span>{item.count}</span> : null}</a>)}
    </nav>
  );
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel = "Confirm",
  danger,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onCancel]);

  return (
    <div className="modalBackdrop" onClick={() => { if (!busy) onCancel(); }}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-busy={busy}>
        <h2>{title}</h2>
        <p>{body}</p>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onCancel} disabled={busy} autoFocus>
            Annuler
          </button>
          <button
            className={danger ? "btn btnDanger" : "btn btnPrimary"}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Traitement…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
