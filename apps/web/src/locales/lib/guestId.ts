const GUEST_ID_KEY = "hikaya_shared_guest_id";

/** Anonymous per-browser id for guests on a shared album link — there's no
 * account system for guests, so this is the only way to make "favorite" a
 * per-person toggle instead of a one-way counter. Same trust model as
 * SharedCommentsPanel's own NAME_STORAGE_KEY: unverified, client-controlled,
 * good enough for a UX-level toggle, not a security boundary. One id per
 * browser, reused across every shared album the guest visits. */
export function getOrCreateGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(GUEST_ID_KEY, id);
    return id;
  } catch {
    // Storage unavailable (private mode, etc.) — a fresh id every render
    // means favorites won't persist across reloads, but toggling within
    // the same page view still works.
    return crypto.randomUUID();
  }
}
