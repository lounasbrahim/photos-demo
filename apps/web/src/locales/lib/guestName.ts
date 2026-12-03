const GUEST_NAME_KEY = "hikaya_shared_commenter_name";

/** Same key SharedCommentsPanel/PhotoCommentsPanel have always used for their
 * name-once-then-reuse prompt — reusing it here means a guest who already
 * named themselves to leave a comment is never asked again just to like a
 * photo, and vice versa. One identity per browser, same trust model as
 * guestId.ts: unverified, client-controlled, good enough to attribute a
 * like/comment to a person, not a security boundary. */
export function getSavedGuestName(): string | null {
  try {
    return localStorage.getItem(GUEST_NAME_KEY);
  } catch {
    // Storage unavailable (private mode, etc.) — caller falls back to
    // asking every time.
    return null;
  }
}

export function saveGuestName(name: string): void {
  try {
    localStorage.setItem(GUEST_NAME_KEY, name);
  } catch {
    // Ignore — worst case, they're asked for their name again next time.
  }
}
