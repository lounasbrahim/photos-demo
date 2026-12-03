export type ShareKind = "album" | "book" | "order";
export type SharePermission = "preview" | "edit" | "add_photos";
export type ShareExpiryState = "active" | "expiring_soon" | "expired" | "unlimited";

export function getShareExpiry(expiresAt: string | Date | null, now = new Date()) {
  if (!expiresAt) return { state: "unlimited" as const, days: null };
  const days = Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / 86_400_000);
  if (days < 0) return { state: "expired" as const, days };
  if (days <= 7) return { state: "expiring_soon" as const, days };
  return { state: "active" as const, days };
}

export function getSharePublicPath(kind: ShareKind, token: string) {
  if (kind === "album") return `/album/shared/${token}`;
  if (kind === "book") return `/book/shared/${token}`;
  return `/print/shared/${token}`;
}
