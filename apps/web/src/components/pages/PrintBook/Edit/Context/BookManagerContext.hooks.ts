import { useCallback, useEffect, useRef } from "react";
import { produce } from "immer";
import { trpc } from "@/locales/lib/trpc";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSavedGuestName } from "@/locales/lib/guestName";
import type {
  Book,
  GenericBookPage,
  BookPagePhoto,
  Maybe,
} from "@/locales/lib/bookCommons";
import type { PageIndex } from "../types";

const getPage = (book: Book, idx: PageIndex) =>
  idx === "frontCover"
    ? book.frontCoverPage
    : idx === "backCover"
    ? book.backCoverPage
    : book.pages[idx as number];

const toPageData = (page: GenericBookPage) => ({
  layoutId: page.layout.id,
  photos: (page.photos ?? []).map((p) =>
    p ? { photoId: p.photoId, cropInfo: p.cropInfo, filter: p.filter } : null,
  ) as Maybe<BookPagePhoto>[],
  texts: page.texts ?? [],
  colors: page.colors ?? [],
  backgrounds: page.backgrounds ?? [],
  coverTemplateId: page.coverTemplateId ?? null,
  backgroundTexture: page.backgroundTexture ?? null,
  fontFamily: page.fontFamily ?? null,
  fontSize: page.fontSize ?? null,
  textColor: page.textColor ?? null,
  fontWeight: page.fontWeight ?? null,
  fontStyle: page.fontStyle ?? null,
  textShadow: page.textShadow ?? null,
  textOverlayColor: page.textOverlayColor ?? null,
  textOverlayPadding: page.textOverlayPadding ?? null,
  textOverlayOpacity: page.textOverlayOpacity ?? null,
  textOverlayWidth: page.textOverlayWidth ?? null,
});

// How long to wait after the last keystroke before persisting a text edit —
// long enough that a normal typing cadence never fires more than one request,
// short enough that a pause mid-sentence still saves promptly. Only the
// text-editing path (rapid, per-keystroke calls) uses this; every other
// mutator here (layout/colour/photo changes etc.) is already discrete
// click-driven and saves immediately as before.
const TEXT_SAVE_DEBOUNCE_MS = 500;

export const useOptimisticMutations = ({
  bookId,
  orderId,
  shareToken,
  onLocalMutation,
}: {
  bookId: string;
  orderId: string;
  shareToken?: string;
  /**
   * Called right before invalidating — lets the page-level "someone else
   * updated this book" poll (PrintBook.tsx / SharedBookPage.tsx) know the
   * refetch it's about to see was caused by this session's own save, not
   * an outside change, so it doesn't flag its own edit as remote.
   */
  onLocalMutation?: () => void;
}) => {
  const utils = trpc.useUtils();

  const invalidate = useCallback(() => {
    onLocalMutation?.();
    if (shareToken) {
      return utils.books.getShared.invalidate({ token: shareToken });
    }
    return utils.books.getByOrderId.invalidate({ orderId });
  }, [shareToken, orderId, utils, onLocalMutation]);

  const sharedUpdateAll = trpc.books.sharedUpdateAllPages.useMutation({
    onSuccess: invalidate,
  });
  const normalUpdateAll = trpc.books.updateAllPages.useMutation({
    onSuccess: invalidate,
  });

  const persistPayload = useCallback(
    (newBook: Book) => ({
      bookId,
      frontCover: toPageData(newBook.frontCoverPage),
      pages: newBook.pages.map(toPageData),
      backCover: toPageData(newBook.backCoverPage),
    }),
    [bookId],
  );

  // Tracks the most recently fired owner-path save so a caller that needs to
  // be sure everything is actually on the server (e.g. "Continue" leaving
  // the editor for checkout) can await it — optimisticUpdateBook/Page are
  // fire-and-forget at every call site (typing, blur, etc.), so without
  // this a save still in flight has no way to be waited on before
  // navigating away, and the next page (a separate route, this whole
  // context torn down) has no way to observe it either. Swallowed here (not
  // rethrown) since a flush just needs the request to have *settled*, not
  // succeeded — a real failure already surfaces wherever the mutation's own
  // error handling lives.
  const lastSaveRef = useRef<Promise<unknown>>(Promise.resolve());

  // Shared (public review) links never auto-save — every edit stays local
  // until the reviewer explicitly hits Save (see BookManagerContextProvider's
  // isDirty/save), so a half-finished tweak can't overwrite the
  // photographer's draft mid-review. The owner's own editor keeps saving on
  // every change, unchanged.
  const optimisticUpdateBook = useCallback(
    (newBook: Book) => {
      if (shareToken) return Promise.resolve();
      const promise = normalUpdateAll.mutateAsync(persistPayload(newBook));
      lastSaveRef.current = promise.catch(() => undefined);
      return promise;
    },
    [shareToken, persistPayload, normalUpdateAll],
  );

  const optimisticUpdateBookPage = useCallback(
    (newBook: Book, _pageIndex: PageIndex) => optimisticUpdateBook(newBook),
    [optimisticUpdateBook],
  );

  // Debounced sibling of optimisticUpdateBook, for the text-editing path
  // (PanelText.tsx's textarea onChange fires this on every keystroke — see
  // BookManagerContext.tsx's setPageText). Coalesces a burst of keystrokes
  // into a single request ~TEXT_SAVE_DEBOUNCE_MS after the last one, instead
  // of firing a full-book save per keystroke. The *local* book state (what
  // the textarea renders) is still updated synchronously by the caller via
  // setBook — only the network persistence is delayed here.
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDebouncedBookRef = useRef<Book | null>(null);

  const flushDebouncedUpdate = useCallback(() => {
    if (debounceTimerRef.current === null) return;
    clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = null;
    const pending = pendingDebouncedBookRef.current;
    pendingDebouncedBookRef.current = null;
    if (pending) optimisticUpdateBook(pending);
  }, [optimisticUpdateBook]);

  const optimisticUpdateBookDebounced = useCallback(
    (newBook: Book) => {
      if (shareToken) return; // shared links never auto-save, same as optimisticUpdateBook
      pendingDebouncedBookRef.current = newBook;
      if (debounceTimerRef.current !== null) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(flushDebouncedUpdate, TEXT_SAVE_DEBOUNCE_MS);
    },
    [shareToken, flushDebouncedUpdate],
  );

  // A route change unmounts this whole context before a paused-mid-typing
  // debounce would otherwise fire on its own — flush whatever's pending so a
  // caption typed just before navigating away isn't silently dropped.
  //
  // Deliberately NOT `useEffect(() => flushDebouncedUpdate, [flushDebouncedUpdate])`
  // — that reads as "run the cleanup whenever flushDebouncedUpdate changes",
  // but flushDebouncedUpdate transitively depends on normalUpdateAll (the
  // raw object trpc.books.updateAllPages.useMutation() returns, which is a
  // fresh reference most renders, per TanStack Query), so that version's
  // cleanup — a genuine call to flushDebouncedUpdate(), since whatever a
  // useEffect callback returns IS its cleanup — fired on nearly every
  // keystroke's re-render, not just true unmount. That flushed (sent) the
  // pending debounced save immediately every time, silently defeating the
  // whole debounce above it: confirmed live via Chrome DevTools Network tab,
  // 5 quick keystrokes produced 5 separate mutateAsync calls (tRPC's batch
  // link merged their transport into one HTTP request, which is what made it
  // look debounced at a glance) instead of the intended 1. Empty deps + a
  // ref keeps this a true mount/unmount-only effect while still flushing
  // the *latest* pending save on that real unmount.
  const flushDebouncedUpdateRef = useRef(flushDebouncedUpdate);
  flushDebouncedUpdateRef.current = flushDebouncedUpdate;
  useEffect(() => {
    return () => flushDebouncedUpdateRef.current();
  }, []);

  // Lets BooksService.updateAllPagesByShare attribute its own per-page
  // "edit_page" activity rows to this guest — same "read once from
  // localStorage, only relevant on the shared path" idiom as
  // useBookEditorApi.ts's own identical pair.
  const saveShared = useCallback(
    (newBook: Book) =>
      sharedUpdateAll.mutateAsync({
        token: shareToken!,
        guestId: getOrCreateGuestId(),
        guestName: getSavedGuestName() ?? undefined,
        ...persistPayload(newBook),
      }),
    [shareToken, persistPayload, sharedUpdateAll],
  );

  // Waits for the last-fired owner-path save (if any) to settle. Flushes any
  // still-pending debounced text save first (see optimisticUpdateBookDebounced
  // above) so a save-then-navigate caller (PrintBookView.tsx's "Continue")
  // doesn't race ahead of a caption typed right before it. A no-op resolved
  // promise when nothing's ever been saved or on a shared link.
  const flushPendingSave = useCallback(() => {
    flushDebouncedUpdate();
    return lastSaveRef.current;
  }, [flushDebouncedUpdate]);

  return {
    optimisticUpdateBook,
    optimisticUpdateBookPage,
    optimisticUpdateBookPageWithRefetch: optimisticUpdateBookPage,
    optimisticUpdateBookDebounced,
    saveShared,
    isSavingShared: sharedUpdateAll.isPending,
    isSavingPage: normalUpdateAll.isPending,
    flushPendingSave,
  };
};
