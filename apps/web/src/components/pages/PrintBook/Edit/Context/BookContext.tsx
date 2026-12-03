import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { FC, ReactNode } from "react";
import type {
  Book,
  BookEditorPhotosForRenderById,
} from "@/locales/lib/bookCommons";
import { BookModel } from "@/locales/lib/bookCommons";
import { trpc } from "@/locales/lib/trpc";
import { BookManagerContextProvider } from "./BookManagerContext";
import { BookEditorContextProvider } from "./BookEditorContext";
import { SidebarNavContextProvider } from "./SidebarNavContext";
import { BookEditorMode } from "../types";

export type BookFlowPhotosData = {
  photosById: BookEditorPhotosForRenderById;
  albumId: string | null | undefined;
};

type BookContextType = {
  product: BookModel["product"];
  bookModel: BookModel;
  photosById: BookEditorPhotosForRenderById;
  albumId: string | null | undefined;
  orderId: string;
  /**
   * Photo ids picked in the up-front selection modal — narrows what the
   * sidebar's "All Photos" tab shows by default. `[]` means nothing has
   * been picked yet (fresh book, sidebar starts empty). `null` means an
   * *explicit* skip — unrestricted, library-wide (or this read-only
   * context, which never runs the modal at all).
   */
  curatedPhotoIds: string[] | null;
  setCuratedPhotoIds: (ids: string[] | null) => void;
  /** When set, editor runs via a public share link (no login). */
  shareToken?: string;
  /**
   * The share link's permission tier — only meaningful alongside
   * `shareToken`. `undefined` for the owner's own authenticated session
   * (which has no share to speak of, and thus no restriction from this).
   */
  sharePermission?: "preview" | "add_photos" | "edit";
  /**
   * Whether this share link allows commenting at all — same
   * `shareToken`-only scope as sharePermission above. `undefined` for the
   * owner's own session (never gated by this).
   */
  shareCanComment?: boolean;
  /**
   * SharedBookPage's own enteredPassword, forwarded straight through for
   * every other trpc.books.getShared call this editor session makes
   * (useBookEditorApi.ts's useBookRecordQuery/useBookOrderStatus) — each is
   * an independent query from SharedBookPage's own, and the server's
   * password gate applies to every one of them, not just the first.
   * `undefined` for the owner's own session (never gated by this).
   */
  sharePassword?: string;
  /**
   * Called right after any mutation *this session itself* makes succeeds —
   * lets the page-level "someone else updated this book" poll (PrintBook.tsx
   * / SharedBookPage.tsx) tell its own save apart from someone else's.
   * Exposed here (in addition to being threaded straight into
   * BookManagerContextProvider below) so other mutation paths that invalidate
   * books.getByOrderId/getShared directly — e.g. useBookPageMutations in
   * useBookEditorApi.ts (add/delete pages, paper finish) — can call it too,
   * instead of only the book-content save path.
   */
  onLocalMutation?: () => void;
  /**
   * Share-link guest only — the live (not-yet-necessarily-persisted) name
   * buffer, owned by SharedBookPage.tsx so both its own up-front
   * GuestNameModal (shown proactively on open) and SharedBookCommentsPanel's
   * own inline name field (BookCommentsView's own requireAuthorName flow)
   * read/write the exact same value — without this living up here, each
   * would seed its own independent copy from getSavedGuestName() at its own
   * mount time, so submitting a name in one wouldn't be reflected in the
   * other until a reload. `null` for the owner's own session (never used
   * there — BookCommentsPanel's authenticated path has no guest name of its
   * own to track).
   */
  guestName?: string | null;
  /** Setter for guestName above — persistence (saveGuestName) stays with
   * whichever caller actually submits a name (GuestNameModal's own onSubmit,
   * SharedBookCommentsPanel's own comment-send handler), this just updates
   * the shared live value both read. */
  onGuestNameChange?: (name: string) => void;
};

const BookContext = createContext<BookContextType>({} as BookContextType);
const noopSetCuratedPhotoIds = () => {};

type Props = {
  children: ReactNode;
  bookModel: BookModel;
  initialBook: Book;
  photosById: BookEditorPhotosForRenderById;
  albumId: string | null | undefined;
  orderId: string;
  bookId: string;
  initialBookMode?: BookEditorMode;
  shareToken?: string;
  sharePermission?: "preview" | "add_photos" | "edit";
  shareCanComment?: boolean;
  sharePassword?: string;
  /**
   * The server-persisted pool, if any — lets a share link opened in a
   * different browser start from the same curated photos the owner picked,
   * instead of always defaulting to "nothing" or "unrestricted".
   */
  initialCuratedPhotoIds?: string[] | null;
  /**
   * Called right after any mutation *this session itself* makes succeeds
   * (book content, or the curated pool) — lets the page-level "someone
   * else updated this book, refresh" poll (PrintBook.tsx / SharedBookPage.
   * tsx) tell its own save apart from someone else's, instead of always
   * flagging the very next refetch it sees as a remote change.
   */
  onLocalMutation?: () => void;
  /** Forwarded straight through to the context value as-is — see
   * BookContextType's own doc comment on guestName. */
  guestName?: string | null;
  onGuestNameChange?: (name: string) => void;
};

export const BookContextProvider: FC<Props> = ({
  children,
  bookModel,
  initialBook,
  photosById,
  albumId,
  orderId,
  bookId,
  initialBookMode,
  shareToken,
  sharePermission,
  shareCanComment,
  sharePassword,
  initialCuratedPhotoIds,
  onLocalMutation,
  guestName,
  onGuestNameChange,
}) => {
  // Persisted to localStorage (keyed per order) so a page reload doesn't
  // forget which photos were already picked in the up-front selection modal
  // — kept as an instant local cache alongside the server copy (below), so
  // this still works offline/optimistically. No stored entry means "never
  // decided yet on this device"; falls back to the server's pool if there
  // is one, then to an empty pool. `null` is reserved for an *explicit*
  // skip (unrestricted, library-wide), stored as the literal JSON `null` so
  // it survives reloads without being confused with "nothing chosen yet".
  const curatedStorageKey = shareToken
    ? `book-curated-photos-share-${shareToken}`
    : `book-curated-photos-${orderId}`;

  // A share-link guest can add photos to the pool too (BooksService.
  // confirmSharedUpload records their share-upload provenance server-side) —
  // the owner's local cache has no way to know about that on its own, so
  // union rather than blindly trust one side. `null` on either side means
  // "unrestricted" and always wins outright (nothing to reconcile: an
  // unrestricted pool already shows everything, including anything a guest
  // just added).
  const mergeCuratedPhotoIds = (
    local: string[] | null,
    server: string[] | null | undefined,
  ): string[] | null => {
    if (local === null || server == null) return local;
    return Array.from(new Set([...local, ...server]));
  };

  const [curatedPhotoIds, setCuratedPhotoIdsState] = useState<string[] | null>(() => {
    if (shareToken) return initialCuratedPhotoIds ?? null;
    try {
      const raw = localStorage.getItem(curatedStorageKey);
      if (raw !== null) return mergeCuratedPhotoIds(JSON.parse(raw), initialCuratedPhotoIds);
    } catch {
      // ignore storage errors (private browsing, quota, etc.)
    }
    return initialCuratedPhotoIds ?? [];
  });

  const persistCuratedPhotoIds = trpc.books.setCuratedPhotoIds.useMutation();

  // One-time migration for books curated before server persistence existed:
  // if this browser has a local pool the server doesn't fully know about
  // yet (whether from a pre-server-persistence device, or a share-link
  // guest having added photos since this device last synced), push the
  // merged (never destructive) union up once.
  const didMigrateRef = useRef(false);
  useEffect(() => {
    if (shareToken || didMigrateRef.current) return;
    didMigrateRef.current = true;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(curatedStorageKey);
    } catch {
      // ignore storage errors
    }
    if (raw === null) return;
    const localValue = JSON.parse(raw) as string[] | null;
    const serverValue = initialCuratedPhotoIds ?? null;
    const merged = mergeCuratedPhotoIds(localValue, serverValue);
    if (JSON.stringify(merged) !== JSON.stringify(serverValue)) {
      persistCuratedPhotoIds.mutate({ bookId, curatedPhotoIds: merged });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setCuratedPhotoIds = useCallback(
    (ids: string[] | null) => {
      setCuratedPhotoIdsState(ids);
      try {
        localStorage.setItem(curatedStorageKey, JSON.stringify(ids));
      } catch {
        // ignore storage errors (private browsing, quota, etc.)
      }
      // Share sessions stay local here — bundled with the rest of the
      // draft's pending edits and persisted together only when "Save" is
      // clicked (see BookManagerContext's `save()`), so the owner's "updated
      // elsewhere" notice fires once, on an actual Save, not on every pool
      // tweak along the way.
      if (!shareToken) {
        onLocalMutation?.();
        persistCuratedPhotoIds.mutate({ bookId, curatedPhotoIds: ids });
      }
    },
    [curatedStorageKey, shareToken, onLocalMutation, persistCuratedPhotoIds, bookId],
  );

  const contextValue = useMemo<BookContextType>(
    () => ({
      product: bookModel.product,
      bookModel,
      photosById,
      albumId,
      orderId,
      curatedPhotoIds,
      setCuratedPhotoIds,
      shareToken,
      sharePermission,
      shareCanComment,
      sharePassword,
      onLocalMutation,
      guestName,
      onGuestNameChange,
    }),
    [
      bookModel,
      photosById,
      albumId,
      orderId,
      curatedPhotoIds,
      setCuratedPhotoIds,
      shareToken,
      sharePermission,
      shareCanComment,
      sharePassword,
      onLocalMutation,
      guestName,
      onGuestNameChange,
    ],
  );

  return (
  <BookContext.Provider value={contextValue}>
    <BookManagerContextProvider
        initialBook={initialBook}
        bookId={bookId}
        orderId={orderId}
        bookModel={bookModel}
        photosById={photosById}
        albumId={albumId}
        onLocalMutation={onLocalMutation}
      >
      <BookEditorContextProvider initialBookMode={initialBookMode}>
        <SidebarNavContextProvider
          initialActiveTab={!shareToken || sharePermission === "edit" ? "layout" : "text"}
        >
          {children}
        </SidebarNavContextProvider>
      </BookEditorContextProvider>
    </BookManagerContextProvider>
  </BookContext.Provider>
  );
};

export const useBookContext = () => useContext(BookContext);

// ─── Read-only data provider ────────────────────────────────────────────────
// Supplies the same context value as BookContextProvider but skips the
// editor's manager/machine providers — for rendering a page (e.g. the front
// cover) with ThumbnailPageLayout outside the book editor, such as in the
// checkout item thumbnail.
type DataOnlyProps = {
  children: ReactNode;
  bookModel: BookModel;
  photosById: BookEditorPhotosForRenderById;
  albumId: string | null | undefined;
  orderId: string;
};

export const BookDataContextProvider: FC<DataOnlyProps> = ({
  children,
  bookModel,
  photosById,
  albumId,
  orderId,
}) => {
  const value = useMemo<BookContextType>(
    () => ({
      product: bookModel.product,
      bookModel,
      photosById,
      albumId,
      orderId,
      curatedPhotoIds: null,
      setCuratedPhotoIds: noopSetCuratedPhotoIds,
      shareToken: undefined,
    }),
    [bookModel, photosById, albumId, orderId],
  );
  return <BookContext.Provider value={value}>{children}</BookContext.Provider>;
};
