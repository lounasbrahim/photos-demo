export const USER_ROLES = ["customer", "pro", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export function isProRole(role: string | null | undefined): role is "pro" {
  return role === "pro";
}

export function isAdminRole(role: string | null | undefined): role is "admin" {
  return role === "admin";
}

export function parseUserRole(role: string | null | undefined): UserRole {
  if (role === "pro" || role === "admin") return role;
  return "customer";
}

export const ACCOUNT_STATUSES = ["active", "suspended", "banned"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export function parseAccountStatus(
  status: string | null | undefined,
): AccountStatus {
  if (status === "suspended" || status === "banned") return status;
  return "active";
}

export function isAccountBanned(status: string | null | undefined) {
  return status === "banned";
}

export function isAccountSuspended(status: string | null | undefined) {
  return status === "suspended";
}

/** Banned, suspended, or explicitly frozen — public share links should 404. */
export function areSharesBlocked(
  status: string | null | undefined,
  sharesFrozen?: boolean | null,
) {
  return status !== "active" || !!sharesFrozen;
}
