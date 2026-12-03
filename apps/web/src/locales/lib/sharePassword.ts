const KEY_PREFIX = "hikaya_share_password:";

/**
 * Remembers a share link's password for the rest of this tab session, once
 * the guest has actually typed it correctly on the token's own password
 * gate (SharedAlbumPage/SharedPrintPage/SharedBookPage).
 *
 * Every one of those pages' *own* main getShared query already carries the
 * password via its own local state — this exists for the several other
 * independent trpc queries against the exact same token that a guest
 * session can reach without ever passing back through that gate component:
 * the photo-viewer sub-routes (SharedAlbumPhotoViewerPage,
 * SharedPrintPhotoViewerPage — separate top-level routes, not nested under
 * the gallery page, so there's no props/context path to thread the typed
 * password through) and the book editor's own independent getShared calls
 * (useBookEditorApi.ts's useBookRecordQuery/useBookOrderStatus, reached via
 * BookContext — those *do* get it threaded through props, via
 * BookContextProvider's sharePassword, but read it from here as their own
 * fallback too, for the same "opened this sub-page directly" case).
 *
 * sessionStorage, not localStorage: a share password shouldn't outlive the
 * tab/browser session the guest typed it into, unlike guestId/guestName's
 * own "same person, indefinitely" identity.
 */
export function getSharedPassword(token: string): string | undefined {
  try {
    return sessionStorage.getItem(KEY_PREFIX + token) ?? undefined;
  } catch {
    // Storage unavailable (private mode, etc.) — caller falls back to
    // asking again via its own gate.
    return undefined;
  }
}

export function saveSharedPassword(token: string, password: string): void {
  try {
    sessionStorage.setItem(KEY_PREFIX + token, password);
  } catch {
    // Ignore — worst case, sub-pages reached without visiting the gate
    // first ask for the password again themselves.
  }
}
