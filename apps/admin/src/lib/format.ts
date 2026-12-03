export function formatDate(value: string | number | Date | null | undefined) {
  if (value == null || value === "") return "—";
  return new Date(value).toLocaleString("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatNumber(value: number | null | undefined) {
  return (value ?? 0).toLocaleString("fr-FR");
}

export function shortId(id: string | null | undefined) {
  if (!id) return "—";
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

export const PAGE_SIZE = 25;

export function totalPages(total: number, pageSize = PAGE_SIZE) {
  return Math.max(1, Math.ceil(total / pageSize));
}
