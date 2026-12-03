import { getShareExpiry, getSharePublicPath, type ShareKind, type SharePermission } from "@photos/shared";

export type { ShareKind, SharePermission } from "@photos/shared";

export const SHARE_KIND_LABELS: Record<ShareKind, string> = {
  album: "Album",
  book: "Livre",
  order: "Tirages photo",
};

export const SHARE_PERMISSION_LABELS: Record<SharePermission, string> = {
  preview: "Lecture seule",
  edit: "Modification",
  add_photos: "Ajout de photos",
};

export function shareStatus(expiresAt: string | Date | null) {
  const expiry = getShareExpiry(expiresAt);
  if (expiry.state === "unlimited") return { label: "Actif · sans expiration", badge: "badge badgeOk" };
  if (expiry.state === "expired") return { label: "Expiré", badge: "badge badgeDanger" };
  if (expiry.state === "expiring_soon") {
    return { label: expiry.days === 0 ? "Expire aujourd’hui" : `Expire dans ${expiry.days} j`, badge: "badge badgeWarn" };
  }
  return { label: `Actif · ${expiry.days} j`, badge: "badge badgeOk" };
}

export function sharePublicUrl(kind: ShareKind, token: string) {
  const configuredOrigin = (import.meta.env.VITE_PUBLIC_WEB_URL as string | undefined)?.trim();
  let origin = configuredOrigin || window.location.origin;
  if (!configuredOrigin && window.location.hostname === "localhost" && window.location.port === "3002") {
    origin = `${window.location.protocol}//${window.location.hostname}:3000`;
  }
  return `${new URL(origin).origin}${getSharePublicPath(kind, token)}`;
}
