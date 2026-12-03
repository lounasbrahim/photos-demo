import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Search, X } from "lucide-react";

import styles from "./ClientSearchSelect.module.css";

export type ClientOption = {
  id: string;
  name: string;
  email?: string | null;
};

type Props = {
  clients: ClientOption[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  label?: string;
  /** Smaller control for filter bars (e.g. ProProjectsPage) — the default
   * size is tuned for modal form fields (NewAlbumModal-style), too tall
   * for a compact, especially-on-mobile filter row. */
  compact?: boolean;
};

function matchesQuery(client: ClientOption, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    client.name.toLowerCase().includes(q) ||
    (client.email?.toLowerCase().includes(q) ?? false)
  );
}

export const ClientSearchSelect = ({
  clients,
  value,
  onChange,
  disabled = false,
  label,
  compact = false,
}: Props) => {
  const { t } = useTranslation("pro");
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);

  const selected = clients.find((c) => c.id === value);

  const filtered = useMemo(
    () => clients.filter((c) => matchesQuery(c, query)),
    [clients, query],
  );

  useEffect(() => {
    setHighlightIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const selectClient = (client: ClientOption) => {
    onChange(client.id);
    setQuery("");
    setOpen(false);
  };

  const clearSelection = () => {
    onChange("");
    setQuery("");
    setOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(i + 1, filtered.length - 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(i - 1, 0));
      return;
    }
    if (e.key === "Enter" && filtered[highlightIndex]) {
      e.preventDefault();
      selectClient(filtered[highlightIndex]);
    }
  };

  if (disabled && selected) {
    return (
      <div className={styles.field}>
        <div className={styles.locked}>
          {label && <span className={styles.fieldLabel}>{label}</span>}
          <span className={styles.lockedName}>{selected.name}</span>
          {selected.email && <span className={styles.lockedEmail}>{selected.email}</span>}
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.field} ${compact ? styles.field_compact : ""}`} ref={rootRef}>
      <div className={`${styles.control} ${disabled ? styles.control_disabled : ""}`}>
        {label && <span className={styles.fieldLabel}>{label}</span>}
        <Search size={16} strokeWidth={2} className={styles.searchIcon} aria-hidden />

        <input
          ref={inputRef}
          type="text"
          className={styles.input}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label={label}
          placeholder={t("search_client_placeholder", "Search clients…")}
          value={open ? query : (selected?.name ?? "")}
          disabled={disabled}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
            if (value) onChange("");
          }}
          onFocus={() => {
            setOpen(true);
            if (selected && !query) setQuery("");
          }}
          onKeyDown={onKeyDown}
        />

        {value && !disabled ? (
          <button
            type="button"
            className={styles.iconBtn}
            onClick={clearSelection}
            aria-label={t("clear_client", "Clear selection")}
          >
            <X size={16} strokeWidth={2} />
          </button>
        ) : (
          <button
            type="button"
            className={styles.iconBtn}
            disabled={disabled}
            onClick={() => {
              setOpen((v) => !v);
              inputRef.current?.focus();
            }}
            aria-label={t("toggle_client_list", "Toggle client list")}
          >
            <ChevronDown size={16} strokeWidth={2} className={open ? styles.chevronOpen : undefined} />
          </button>
        )}
      </div>

      {open && (
        <ul id={listId} className={styles.list} role="listbox">
          {filtered.length > 0 ? (
            filtered.map((client, index) => (
              <li key={client.id} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={client.id === value}
                  className={index === highlightIndex ? styles.optionHighlighted : styles.option}
                  onMouseEnter={() => setHighlightIndex(index)}
                  onClick={() => selectClient(client)}
                >
                  <span className={styles.optionName}>{client.name}</span>
                  {client.email && (
                    <span className={styles.optionEmail}>{client.email}</span>
                  )}
                </button>
              </li>
            ))
          ) : (
            <li className={styles.noResults} role="option" aria-disabled>
              {t("no_clients_found", "No clients found")}
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
