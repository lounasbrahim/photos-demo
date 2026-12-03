import { useState, useMemo, useCallback, useRef, createContext, useContext } from "react";
import type { FC, ReactNode } from "react";
import { produce } from "immer";
import type {
  Book,
  GenericBookPage,
  BookPagePhoto,
  Maybe,
  CropInfo,
  LayoutDescription,
} from "@/locales/lib/bookCommons";
import type { BookEditorPhotosForRenderById, BookModel, MagicFillPhoto } from "@/locales/lib/bookCommons";
import { layoutById, getCoverTemplate, planMagicFill } from "@/locales/lib/bookCommons";
import { pageIndexToPageType } from "../PageLayout/pageIndexToPageType";
import type { PageIndex } from "../types";
import { trpc } from "@/locales/lib/trpc";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSavedGuestName } from "@/locales/lib/guestName";
import { useOptimisticMutations } from "./BookManagerContext.hooks";
import { useBookContext } from "./BookContext";

// ─── Context types ──────────────────────────────────────────────────────────
//
// Split three ways instead of one combined context (the old
// BookManagerContext) so a component's re-renders match what it actually
// reads:
//
// - BookDataContext ({ book, allPages }) changes on every single edit —
//   subscribe to this only if you render page content.
// - BookActionsContext (every setter/mutator) has a STABLE identity that
//   never changes after mount (see the `bookRef` note below) — a component
//   that only dispatches edits (a button, a panel) and never reads `book`
//   itself no longer re-renders on every keystroke/edit just because it
//   shares a context with something that does.
// - BookStatusContext ({ isDirty, isSaving, save, markDirty,
//   flushPendingSave }) changes only around save events, not on every edit.

type BookDataContextType = {
  book: Book;
  allPages: Record<PageIndex, GenericBookPage>;
};

type BookActionsContextType = {
  setPageLayout: (pageIndex: PageIndex, layoutId: string) => void;
  /**
   * Click-to-add from the sidebar photo library (BookSidebar.tsx's own
   * DraggablePhotoCell/ClickablePhotoCell), for a page selected via
   * BookPage.tsx's corner-bracket click. Not already on the page: grows the
   * page's own layout by one photo slot (e.g. a 1-photo layout becomes a
   * matching 2-photo layout, capped at 9) and places the new photo in the
   * freshly-opened slot — existing photos are remapped into the new layout
   * the same way manually switching layouts does (see setPageLayout).
   * Already on the page: removes it from whichever slot it's in, without
   * shrinking the layout back down (matches setPhotoCropInfo/removePhoto's
   * own "leave the slot, just clear it" convention elsewhere).
   */
  togglePhotoWithAutoLayout: (pageIndex: PageIndex, photoId: string) => void;
  /**
   * Deletes a slot outright (BookEditorUIContext's selectedSlot, set by
   * clicking a slot in PrintBookPhoto.tsx, then its close button) — not
   * just the photo in it (that's removePhoto/onRemoveClick, which leaves
   * the slot empty). Shrinks the page's own layout by one photo slot (a
   * 3-photo layout becomes 2-photo, etc.), remapping the remaining photos
   * into it in order, down to a 0-photo ("empty") layout at minimum.
   */
  removeSlotWithAutoLayout: (pageIndex: PageIndex, photoIndex: number) => void;
  setLayoutForAllPages: (layoutId: string) => void;
  setPagePhotos: (pageIndex: PageIndex, photos: Maybe<BookPagePhoto>[]) => void;
  setPageText: (pageIndex: PageIndex, textIndex: number, text: string) => void;
  setPhotoCropInfo: (pageIndex: PageIndex, photoIndex: number, cropInfo: CropInfo) => void;
  setPhotoFilter: (pageIndex: PageIndex, photoIndex: number, filter: string) => void;
  reorderPages: (newIndices: string[]) => void;
  emptyBook: () => void;
  /** Same as `emptyBook`, scoped to a single page (front/back cover or a
   * content page) — clears its photos and text but leaves the page itself
   * (and every other page) untouched. */
  clearPage: (pageIndex: PageIndex) => void;
  /**
   * Magic fill: chronological clusters, hero 1-photo pages, orientation-
   * matched layouts, spread rhythm. Rebuilds an empty book from the curated
   * pool (`photoIds` override, else `curatedPhotoIds`, else the library).
   * Adds content pages in pairs when the pool does not fit in the current
   * page count (capped at the product max).
   */
  fillBook: (photoIds?: string[]) => void;
  setPageColor: (pageIndex: PageIndex, color: string) => void;
  setColorForAllPages: (color: string, excludeCover?: boolean) => void;
  setPageFontFamily: (pageIndex: PageIndex, fontFamily: string | null) => void;
  setPageFontSize: (pageIndex: PageIndex, fontSize: string | null) => void;
  setPageTextColor: (pageIndex: PageIndex, textColor: string | null) => void;
  setPageFontWeight: (pageIndex: PageIndex, fontWeight: string | null) => void;
  setPageFontStyle: (pageIndex: PageIndex, fontStyle: string | null) => void;
  setPageTextShadow: (pageIndex: PageIndex, textShadow: string | null) => void;
  setPageTextOverlayColor: (pageIndex: PageIndex, textOverlayColor: string | null) => void;
  setPageTextOverlayPadding: (pageIndex: PageIndex, textOverlayPadding: string | null) => void;
  setPageTextOverlayOpacity: (pageIndex: PageIndex, textOverlayOpacity: string | null) => void;
  setPageTextOverlayWidth: (pageIndex: PageIndex, textOverlayWidth: string | null) => void;
  setPageCoverTemplate: (pageIndex: PageIndex, templateId: string) => void;
  setPageBackgroundTexture: (pageIndex: PageIndex, textureId: string | null) => void;
  replacePhoto: (oldId: string, newId: string, pageIndex: PageIndex, photoIndex: number) => void;
  /**
   * Inserts `count` blank content pages locally at `afterIndex` (0-based —
   * 0 inserts right after the first content page; `book.pages.length`
   * appends at the end). Call this only after the server-side
   * `books.addPages` mutation has succeeded — the new pages must exist as
   * DB rows first, otherwise a later optimistic edit would try to UPDATE a
   * pageIndex that was never INSERTed and silently no-op.
   */
  insertPages: (afterIndex: number, count: number) => void;
  /**
   * Removes the content pages at the given 0-based indices (can be
   * non-contiguous). Call this only after the server-side
   * `books.deletePages` mutation has succeeded, for the same reason as
   * `insertPages`.
   */
  removePages: (indices: number[]) => void;
};

type BookStatusContextType = {
  /** Only meaningful for shared (public review) links — see `save` below. */
  isDirty: boolean;
  isSaving: boolean;
  /**
   * Shared links don't auto-save (see BookManagerContext.hooks.ts) — this
   * is what the review page's Save button calls to actually persist the
   * accumulated local edits (book content + curated photo pool together).
   */
  save: () => Promise<void>;
  /**
   * Marks the draft dirty without touching `book` — for edits that live
   * outside this context (the curated photo pool, in BookContext) but
   * should still gate the shared-link Save button and get bundled into
   * the next `save()`.
   */
  markDirty: () => void;
  /**
   * Owner path only (no-op / already-resolved on shared links) — waits for
   * the most recently fired auto-save to actually reach the server. Every
   * edit here (setPageText, etc.) saves fire-and-forget on the spot, so
   * without this, leaving the editor (a full route change — this whole
   * context, and any in-flight promise a caller could otherwise hold onto,
   * gets torn down) can race ahead of that save landing. Call and await
   * this before navigating to checkout.
   */
  flushPendingSave: () => Promise<unknown>;
};

const BookDataContext = createContext<BookDataContextType>({} as BookDataContextType);
const BookActionsContext = createContext<BookActionsContextType>({} as BookActionsContextType);
const BookStatusContext = createContext<BookStatusContextType>({} as BookStatusContextType);

// Narrow companions to BookDataContext, for the handful of consumers that
// need one specific slice of `book` but are mounted once per page (up to
// ~120+ instances at once on desktop — see EditorPageLayout.tsx) and so
// can't afford to re-render on every edit anywhere in the book the way a
// BookDataContext consumer does. Provided with the raw value itself (not
// wrapped in a fresh `{ ... }` object each render) so React's own
// Object.is comparison on the Provider value is what does the scoping:
// immer's produce() keeps `book.frontCoverPage`/`book.pages.length`
// reference-/value-equal across an edit to any page that isn't the front
// cover / doesn't change the page count, so those edits never re-notify
// these two contexts' consumers at all.
const FrontCoverPageContext = createContext<GenericBookPage>({} as GenericBookPage);
const PagesCountContext = createContext<number>(0);

// Layout ids follow "{N}photos{variant}" ("{N}photo{variant}" for N === 1) —
// same convention BookSidebar.tsx's own PanelLayouts groups/filters by.
const getLayoutPhotoCount = (layoutId: string): number => {
  const m = layoutId.match(/^(\d+)photos?/);
  return m ? parseInt(m[1], 10) : 0;
};

// Layout for exactly `count` photos, matching whether the *current* layout
// has a text slot or not — growing/shrinking a page via
// togglePhotoWithAutoLayout/removeSlotWithAutoLayout shouldn't silently add
// a text box nobody asked for, but just as much shouldn't drop one the user
// already had. Prefers a match for `wantText`, falling back to whatever's
// available at that count if this product doesn't offer one (still
// something over nothing). Picks the first match within that preference —
// same as PanelLayouts' own possibleLayouts order, so it's whichever
// arrangement the product config lists first for that count, consistent
// with what a user picking that count manually from the layout panel would
// land on by default.
const findLayoutForCount = (possibleLayouts: string[], count: number, wantText: boolean): string | undefined => {
  const atCount = possibleLayouts.filter((id) => getLayoutPhotoCount(id) === count);
  return wantText
    ? atCount.find((id) => id.includes("text")) ?? atCount.find((id) => !id.includes("text"))
    : atCount.find((id) => !id.includes("text")) ?? atCount.find((id) => id.includes("text"));
};

const getPage = (book: Book, idx: PageIndex): GenericBookPage =>
  idx === "frontCover" ? book.frontCoverPage
  : idx === "backCover" ? book.backCoverPage
  : book.pages[idx as number];

const setPage = (book: Book, idx: PageIndex, page: GenericBookPage): Book =>
  produce(book, (draft) => {
    if (idx === "frontCover") draft.frontCoverPage = page as any;
    else if (idx === "backCover") draft.backCoverPage = page as any;
    else draft.pages[idx as number] = page as any;
  });

/**
 * Preserve photoId + filter, recompute cropInfo for the new layout's slot
 * aspect ratio so ThumbnailPageLayout & EditorPageLayout can render the
 * photo immediately without a crop-info early-return guard. Photos beyond
 * the new layout's slot count are kept as-is (not discarded) so they
 * reappear if the user switches back to a layout that has a slot for them.
 */
const remapPhotosForLayout = (
  photos: Maybe<BookPagePhoto>[] | null | undefined,
  newLayout: LayoutDescription | undefined,
  photosById: BookEditorPhotosForRenderById,
  bookModel: BookModel,
): Maybe<BookPagePhoto>[] => {
  const slotCount = newLayout?.photos?.length ?? 0;
  return (photos ?? []).map((p, photoIndex) => {
    if (!p) return null;
    if (photoIndex >= slotCount) return p;

    const filter = (p as any).filter;
    const photoData = photosById[(p as any).photoId];
    const photoDesc = newLayout?.photos?.[photoIndex];

    if (photoData?.metadata.width && photoData?.metadata.height && photoDesc) {
      const ratio = photoDesc.width / photoDesc.height;
      const cropInfo = bookModel.cropPhoto(
        photoData.metadata as { width: number; height: number },
        ratio,
      );
      return {
        photoId: (p as any).photoId,
        cropInfo,
        ...(filter ? { filter } : {}),
      };
    }

    return {
      photoId: (p as any).photoId,
      ...(filter ? { filter } : {}),
    };
  }) as Maybe<BookPagePhoto>[];
};

const DEFAULT_TEXT = "Mon titre";

// Per-layout sample content, used instead of the generic "Mon titre" below
// when filling a still-empty slot — coverPolaroid4's cream-margin title/
// subtitle read as an obviously-fake placeholder otherwise. Slots beyond
// what a layout defines here just fall back to DEFAULT_TEXT as before.
const DEFAULT_TEXT_BY_LAYOUT: Record<string, string[]> = {
  coverPolaroid4: ["Love", "Marriage Sarah &amp; Amine<br>25 Juillet 2026"],
};

/**
 * Fill every text slot the new layout has with this layout's own
 * DEFAULT_TEXT_BY_LAYOUT sample, if it has one (coverPolaroid4's "Love" —
 * a themed layout's cream-margin title reading genuinely blank looks more
 * broken than a real sample would) — otherwise leave it empty. Used to
 * fill with the generic "Mon titre" for every other layout too; that's
 * gone now, so an ordinary text slot just starts empty and shows the real
 * "Add text here…" placeholder (PrintBookText.module.css's own
 * .placeholder) / the two-bar placeholder (ThumbnailPageLayout's
 * .textBars) instead of a fake value nobody typed. An existing,
 * already-typed value for that slot is kept as-is either way.
 */
const withDefaultTexts = (
  texts: (string | null | undefined)[] | null | undefined,
  newLayout: LayoutDescription | undefined,
  newLayoutId?: string,
): string[] => {
  const layoutDefaults = newLayoutId ? DEFAULT_TEXT_BY_LAYOUT[newLayoutId] : undefined;
  // coverPolaroid4 (and any future bespoke-text layout) declares no generic
  // layoutDesc.texts slots at all — its rotated title/subtitle are rendered
  // outside the generic LayoutTexts system entirely (see CoverPolaroid4Title/
  // Spreads.tsx's CoverSpread) — so newLayout.texts.length alone would be 0
  // and the fill-with-default loop below would never fire for it, silently
  // carrying over whatever text a *previous* layout left in that slot
  // (e.g. a leftover "Mon titre" from before this changed) instead of ever
  // applying this layout's own "Love" default.
  const slotCount = Math.max(newLayout?.texts?.length ?? 0, layoutDefaults?.length ?? 0);
  // Texts beyond the new layout's slot count are kept as-is (not truncated)
  // so a typed title isn't lost when switching to an image-only layout and back.
  const length = Math.max(texts?.length ?? 0, slotCount);
  return Array.from({ length }, (_, i) => {
    const existing = texts?.[i];
    // DEFAULT_TEXT itself is still checked here (not just emptiness) purely
    // for backward compatibility — books saved before this change may still
    // have a real, stored "Mon titre" from the old default-fill behaviour,
    // which should still be treated as a placeholder (replaceable by a
    // theme's own sample when switching layouts) rather than "real" text
    // the user actually typed.
    const isPlaceholder = !existing || existing.trim() === "" || existing === DEFAULT_TEXT;
    if (i < slotCount && isPlaceholder) return layoutDefaults?.[i] ?? "";
    return existing ?? "";
  });
};

// ─── Provider ─────────────────────────────────────────────────────────────────

type Props = {
  children: ReactNode;
  initialBook: Book;
  bookId: string;
  orderId: string;
  bookModel: BookModel;
  photosById: BookEditorPhotosForRenderById;
  albumId: string | null | undefined;
  onLocalMutation?: () => void;
};

export const BookManagerContextProvider: FC<Props> = ({
  children,
  initialBook,
  bookId,
  orderId,
  bookModel,
  photosById,
  albumId,
  onLocalMutation,
}) => {
  const [book, setBookState] = useState<Book>(initialBook);

  // Mirrors `book`, kept in sync below on every render — lets every action
  // in BookActionsContext read the *latest* book without closing over
  // `book` itself, so that context's value can stay referentially stable
  // across edits instead of being rebuilt (and forcing every action-only
  // consumer to re-render) every time `book` changes. Safe to write during
  // render here: nothing ever reads this ref *during* render (only from
  // event-handler closures below), so a discarded/duplicate render (e.g.
  // React StrictMode) just overwrites it harmlessly before anything
  // observes it.
  const bookRef = useRef<Book>(book);
  bookRef.current = book;

  const { shareToken, curatedPhotoIds } = useBookContext();
  const curatedPhotoIdsRef = useRef(curatedPhotoIds);
  curatedPhotoIdsRef.current = curatedPhotoIds;

  const albumQuery = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: !!albumId && !shareToken },
  );
  const albumOrderRef = useRef<string[]>([]);
  albumOrderRef.current = albumQuery.data?.albumPhotos?.map((ap) => ap.photoId) ?? [];
  const albumPhotosRef = useRef(albumQuery.data?.albumPhotos);
  albumPhotosRef.current = albumQuery.data?.albumPhotos;

  const fillingRef = useRef(false);
  const sharedAddPages = trpc.books.sharedAddPages.useMutation();
  const normalAddPages = trpc.books.addPages.useMutation();
  const {
    optimisticUpdateBook,
    optimisticUpdateBookPage,
    optimisticUpdateBookDebounced,
    saveShared,
    isSavingShared,
    flushPendingSave,
  } = useOptimisticMutations({ bookId, orderId, shareToken, onLocalMutation });
  const persistSharedCuratedPhotoIds = trpc.books.sharedSetCuratedPhotoIds.useMutation();

  // Shared links never auto-save (see the hook above) — track whether
  // *anything* pending (book content, or the sidebar's curated photo pool)
  // has diverged from what's actually persisted, so the Save button knows
  // when there's something to send. Marked explicitly by every mutator
  // below (via setBook) — and externally via markDirty() for pool add/
  // remove, which lives in BookContext, not here — rather than inferred
  // from a watching effect: React StrictMode double-invokes effects in
  // dev, which makes a "skip the first run" ref guard unreliable.
  const [isDirty, setIsDirty] = useState(false);
  const setBook = useCallback(
    (newBook: Book) => {
      setBookState(newBook);
      if (shareToken) setIsDirty(true);
    },
    [shareToken],
  );
  const markDirty = useCallback(() => {
    if (shareToken) setIsDirty(true);
  }, [shareToken]);

  const save = useCallback(async () => {
    if (!shareToken || !isDirty) return;
    await Promise.all([
      saveShared(bookRef.current),
      persistSharedCuratedPhotoIds.mutateAsync({
        token: shareToken,
        bookId,
        curatedPhotoIds,
      }),
    ]);
    setIsDirty(false);
  }, [shareToken, isDirty, saveShared, persistSharedCuratedPhotoIds, bookId, curatedPhotoIds]);

  const allPages = useMemo(
    () =>
      new Proxy({} as Record<PageIndex, GenericBookPage>, {
        get(_, prop: string) {
          if (prop === "frontCover") return book.frontCoverPage;
          if (prop === "backCover") return book.backCoverPage;
          return book.pages[parseInt(prop, 10)];
        },
      }),
    [book],
  );

  const layouts = useMemo(() => layoutById(bookModel.product.id), [bookModel]);

  /** Recompute auto-crop for photos when layout slot dimensions change. */
  const initPhotosForPage = useCallback(
    (page: GenericBookPage, photos: Maybe<BookPagePhoto>[]): Maybe<BookPagePhoto>[] => {
      return photos.map((photo, i) => {
        if (!photo) return null;
        const existing = photo.cropInfo;
        if (existing) return photo;
        const photoData = photosById[photo.photoId];
        if (!photoData?.metadata.width) return photo;
        const ratio = bookModel.getPagePhotoAspectRatio(page, i);
        return { photoId: photo.photoId, cropInfo: bookModel.cropPhoto(photoData.metadata, ratio) };
      });
    },
    [bookModel, photosById],
  );

  // ─── Data context — changes on every edit ──────────────────────────────
  const dataCtx = useMemo((): BookDataContextType => ({ book, allPages }), [book, allPages]);

  // ─── Actions context — stable identity across edits ────────────────────
  // Every mutator below reads `bookRef.current` instead of the `book`
  // variable directly, so none of them need `book` in this useMemo's
  // dependency array — this object's reference stays the same from mount
  // until something that genuinely changes an action's *behavior* changes
  // (layouts/photosById/bookModel/the optimistic-update callbacks), not on
  // every edit. Consumers that only call these (sidebar buttons, panels)
  // stop re-rendering on every keystroke once they read from this context
  // instead of the old combined one.
  const actionsCtx = useMemo((): BookActionsContextType => ({
    setPageLayout(pageIndex, layoutId) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        const newLayout = layouts[layoutId];
        page.layout.id = layoutId;
        // Switching layout via "Classique" leaves the thematic template —
        // and whatever background texture that template applied (e.g.
        // mariage-3's floral1-front/back — see setPageCoverTemplate) leaves
        // with it, same as coverTemplateId itself, otherwise it keeps
        // rendering behind the new (unrelated) layout. Guarded on
        // coverTemplateId actually having been set, so a texture the user
        // picked independently via Background > Motif (never themed) is
        // left alone, same reasoning as the colour comment below.
        if (page.coverTemplateId) {
          page.backgroundTexture = null;
        }
        page.coverTemplateId = null;
        page.photos = remapPhotosForLayout(page.photos, newLayout, photosById, bookModel) as any;

        page.texts = withDefaultTexts(page.texts, newLayout, layoutId);
        // Colour is deliberately left untouched here: it's real page state,
        // shared by every layout-picker thumbnail (they only swap layout.id
        // for the preview — see BookSidebar's renderCell). Auto-applying a
        // colour on layout switch would make it "leak" into every other
        // layout's thumbnail too, even ones the user never touched. Colour
        // only ever comes from an explicit Background > Couleur pick.
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    togglePhotoWithAutoLayout(pageIndex, photoId) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        const photos = [...(page.photos ?? [])] as any[];
        const existingIndex = photos.findIndex((p) => p?.photoId === photoId);

        if (existingIndex !== -1) {
          photos[existingIndex] = null;
          page.photos = photos as any;
          return;
        }

        const currentCount = photos.filter((p) => p?.photoId).length;
        const currentLayout = layouts[page.layout.id];
        const currentSlotCount = currentLayout?.photos?.length ?? 0;

        // The current layout still has an empty slot for it — just fill
        // that, leaving layout/colours/fonts/text untouched. Only once
        // every one of its slots is already taken does adding another
        // photo need to grow into a layout with more slots (below).
        if (currentCount < currentSlotCount) {
          const targetIndex = photos.findIndex((p) => !p?.photoId);
          photos[targetIndex === -1 ? currentCount : targetIndex] = { photoId };
          page.photos = photos as any;
          return;
        }

        const targetCount = Math.min(currentCount + 1, 9);
        const pageType = pageIndexToPageType(pageIndex);
        const possibleLayouts = (bookModel.product as any)[pageType]?.possibleLayouts ?? [];
        const wantText = (currentLayout?.texts?.length ?? 0) > 0;
        const newLayoutId = findLayoutForCount(possibleLayouts, targetCount, wantText);

        // No layout with room for one more (e.g. already at the highest
        // count this product offers) — fall back to setPagePhotos'
        // existing behaviour, replacing the first slot, rather than
        // silently dropping the click.
        if (!newLayoutId || newLayoutId === page.layout.id) {
          const targetIndex = photos.findIndex((p) => !p?.photoId);
          photos[targetIndex === -1 ? 0 : targetIndex] = { photoId };
          page.photos = photos as any;
          return;
        }

        const newLayout = layouts[newLayoutId];
        page.layout.id = newLayoutId;
        if (page.coverTemplateId) {
          page.backgroundTexture = null;
        }
        page.coverTemplateId = null;
        const remapped = remapPhotosForLayout(page.photos, newLayout, photosById, bookModel) as any[];
        page.texts = withDefaultTexts(page.texts, newLayout, newLayoutId);

        const emptyIndex = remapped.findIndex((p) => !p?.photoId);
        remapped[emptyIndex === -1 ? remapped.length : emptyIndex] = { photoId };
        page.photos = remapped as any;
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    removeSlotWithAutoLayout(pageIndex, photoIndex) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        const targetCount = Math.max(getLayoutPhotoCount(page.layout.id) - 1, 0);

        const photos = [...(page.photos ?? [])] as any[];
        // Drop the slot entirely (not just null it) so the remaining photos
        // shift down into consecutive slots instead of leaving a gap where
        // the deleted one was.
        photos.splice(photoIndex, 1);

        const pageType = pageIndexToPageType(pageIndex);
        const possibleLayouts = (bookModel.product as any)[pageType]?.possibleLayouts ?? [];
        const wantText = (layouts[page.layout.id]?.texts?.length ?? 0) > 0;
        const newLayoutId = findLayoutForCount(possibleLayouts, targetCount, wantText);

        // No layout for that count on this product (shouldn't normally
        // happen — 0 through 9 are all covered) — still drop the photo
        // from this slot, just leave the layout as-is rather than getting
        // stuck.
        if (!newLayoutId || newLayoutId === page.layout.id) {
          page.photos = photos as any;
          return;
        }

        const newLayout = layouts[newLayoutId];
        page.layout.id = newLayoutId;
        if (page.coverTemplateId) {
          page.backgroundTexture = null;
        }
        page.coverTemplateId = null;
        page.photos = remapPhotosForLayout(photos, newLayout, photosById, bookModel) as any;
        page.texts = withDefaultTexts(page.texts, newLayout, newLayoutId);
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setLayoutForAllPages(layoutId) {
      const newLayout = layouts[layoutId];
      const newBook = produce(bookRef.current, (draft) => {
        draft.pages.forEach((page) => {
          page.layout.id = layoutId;
          // Same reasoning as setPageLayout above — a template-applied
          // texture leaves along with its coverTemplateId.
          if (page.coverTemplateId) {
            page.backgroundTexture = null;
          }
          page.coverTemplateId = null;
          page.photos = remapPhotosForLayout(page.photos, newLayout, photosById, bookModel) as any;
          page.texts = withDefaultTexts(page.texts, newLayout, layoutId);
        });
      });
      setBook(newBook);
      optimisticUpdateBook(newBook);
    },

    setPagePhotos(pageIndex, photos) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.photos = initPhotosForPage(page as GenericBookPage, photos) as any;
      });
      setBook(newBook);
      optimisticUpdateBook(newBook);
    },

    setPageText(pageIndex, textIndex, text) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        if (!page.texts) page.texts = [];
        page.texts[textIndex] = text;
      });
      // Local state updates immediately (the textarea stays responsive);
      // the network save is debounced (see optimisticUpdateBookDebounced)
      // since this fires on every keystroke, unlike every other mutator
      // here which is already discrete/click-driven.
      setBook(newBook);
      optimisticUpdateBookDebounced(newBook);
    },

    setPhotoCropInfo(pageIndex, photoIndex, cropInfo) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        const photo = page.photos?.[photoIndex];
        if (photo) photo.cropInfo = cropInfo;
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPhotoFilter(pageIndex, photoIndex, filter) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        const photo = page.photos?.[photoIndex];
        if (photo) photo.filter = filter || undefined;
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    reorderPages(newIndices) {
      const newBook = produce(bookRef.current, (draft) => {
        const originalPages = [...bookRef.current.pages];
        for (let i = 0; i < newIndices.length; i++) {
          draft.pages[i] = originalPages[parseInt(newIndices[i], 10)] as any;
        }
      });
      setBook(newBook);
      optimisticUpdateBook(newBook);
    },

    emptyBook() {
      const newBook = produce(bookRef.current, (draft) => {
        draft.frontCoverPage.photos = [];
        draft.frontCoverPage.texts = [];  // [] not null — consistent with v1
        draft.backCoverPage.photos = [];
        draft.backCoverPage.texts = [];
        draft.pages.forEach((p) => { p.photos = []; p.texts = []; });
      });
      setBook(newBook);
      optimisticUpdateBook(newBook);
    },

    clearPage(pageIndex) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.photos = [];
        page.texts = [];  // [] not null — consistent with emptyBook above
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    fillBook(photoIds) {
      if (fillingRef.current) return;
      const current = bookRef.current;
      const toMagic = (p: {
        id: string;
        width?: number | null;
        height?: number | null;
        metadata?: { width?: number; height?: number };
        createdAt?: string | Date | null;
        contentHash?: string | null;
        filesize?: number | null;
        filename?: string | null;
        creationTime?: Date | string | null;
      }): MagicFillPhoto => {
        const width = p.metadata?.width || p.width || 1200;
        const height = p.metadata?.height || p.height || 900;
        const raw = p.createdAt ?? p.creationTime ?? null;
        const parsed = raw == null ? null : raw instanceof Date ? raw : new Date(raw);
        return {
          id: p.id,
          width,
          height,
          createdAt: parsed && Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null,
          contentHash: p.contentHash,
          filesize: p.filesize,
          filename: p.filename,
        };
      };

      const byId = new Map<string, MagicFillPhoto>();
      for (const p of Object.values(photosById)) byId.set(p.id, toMagic(p));
      for (const ap of albumPhotosRef.current ?? []) {
        if (ap.photo && !byId.has(ap.photo.id)) byId.set(ap.photo.id, toMagic(ap.photo));
      }

      let poolIds = photoIds;
      if (!poolIds && curatedPhotoIdsRef.current && curatedPhotoIdsRef.current.length > 0) {
        poolIds = curatedPhotoIdsRef.current;
      }
      if (!poolIds && albumOrderRef.current && albumOrderRef.current.length > 0) {
        poolIds = albumOrderRef.current;
      }

      if (poolIds) {
        for (const id of poolIds) {
          if (!byId.has(id)) byId.set(id, { id, width: 1200, height: 900 });
        }
      }

      const fillPhotos = [...byId.values()];
      const plan = planMagicFill({
        photos: fillPhotos,
        poolIds,
        albumOrder: albumOrderRef.current,
        layouts,
        frontLayouts: bookModel.product.front?.possibleLayouts ?? [],
        backLayouts: bookModel.product.back?.possibleLayouts ?? [],
        pageLayouts: bookModel.product.pages?.possibleLayouts ?? [],
        contentPageCount: current.pages.length,
        minPages: bookModel.product.minPages ?? 24,
        maxPages: bookModel.product.maxPages ?? 128,
      });
      if (!plan) return;

      const defaultLayoutId = bookModel.product.pages?.defaultLayout ?? "1photo3";

      const applyPlan = (book: Book) =>
        produce(book, (draft) => {
          const place = (page: GenericBookPage, layoutId: string, ids: string[]) => {
            const layout = layouts[layoutId] ?? {};
            page.layout.id = layoutId;
            page.photos = ids.map((id, i) => {
              const photo = photosById[id];
              const magicP = byId.get(id);
              const desc = layout.photos?.[i];
              const width = photo?.metadata?.width || magicP?.width || 1200;
              const height = photo?.metadata?.height || magicP?.height || 900;
              if (!desc) {
                return { photoId: id } as BookPagePhoto;
              }
              return {
                photoId: id,
                cropInfo: bookModel.cropPhoto({ width, height }, desc.width / desc.height),
              };
            });
          };

          place(draft.frontCoverPage as GenericBookPage, plan.front.layoutId, plan.front.photoIds);
          place(draft.backCoverPage as GenericBookPage, plan.back.layoutId, plan.back.photoIds);
          plan.pages.forEach((pagePlan, i) => {
            const page = draft.pages[i];
            if (page) {
              place(page as GenericBookPage, pagePlan.layoutId, pagePlan.photoIds);
              return;
            }
            // The plan emitted more pages than the book has (page creation was
            // capped at the product max, or an addPages call came up short).
            // Never drop the photos: fold them onto the last existing content
            // page so they stay attached and are recoverable, rather than
            // silently vanishing (the old `if (!page) return`). We only append
            // ids here — no phantom local pages without a backing DB row.
            const last = draft.pages[draft.pages.length - 1] as GenericBookPage | undefined;
            if (!last) return;
            const overflowIds = [
              ...last.photos.flatMap((ph) => (ph ? [ph.photoId] : [])),
              ...pagePlan.photoIds,
            ];
            place(last, last.layout.id ?? defaultLayoutId, overflowIds);
          });
        });

      const blankPage = (): GenericBookPage => ({
        layout: { id: defaultLayoutId },
        photos: [],
        texts: null,
        colors: null,
        backgrounds: null,
        coverTemplateId: null,
        backgroundTexture: null,
        fontFamily: null,
        fontSize: null,
        textColor: null,
        fontWeight: null,
        fontStyle: null,
        textShadow: null,
        textOverlayColor: null,
        textOverlayPadding: null,
        textOverlayOpacity: null,
        textOverlayWidth: null,
      } as GenericBookPage);

      if (plan.extraContentPages <= 0) {
        const newBook = applyPlan(current);
        setBook(newBook);
        optimisticUpdateBook(newBook);
        return;
      }

      fillingRef.current = true;
      const insertAfter = current.pages.length;
      const extra = plan.extraContentPages;
      const withPages = produce(current, (draft) => {
        draft.pages.push(...Array.from({ length: extra }, blankPage));
      });
      const filled = applyPlan(withPages);
      setBook(filled);
      optimisticUpdateBook(filled);

      const addPromise = shareToken
        ? sharedAddPages.mutateAsync({
            token: shareToken,
            guestId: getOrCreateGuestId(),
            guestName: getSavedGuestName() ?? undefined,
            bookId,
            count: extra,
            insertAfterIndex: insertAfter,
          })
        : normalAddPages.mutateAsync({ bookId, count: extra, insertAfterIndex: insertAfter });

      void addPromise.finally(() => {
        fillingRef.current = false;
      });
    },

    setPageColor(pageIndex, color) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.colors = [color];
        // Colour and a user-picked "Motif" texture are mutually exclusive —
        // but a *themed* cover's texture (e.g. mariage-3's
        // floral1-front/back) is part of the theme itself, not a
        // free-standing Motif pick, and its cream band/spine (see
        // CoverPolaroid4CreamBand.tsx/Spine.tsx) already read `colors[0]`
        // dynamically to recolour themselves. Clearing backgroundTexture
        // here regardless of coverTemplateId used to strand the page
        // "in" the theme with no texture override, silently falling back
        // to DEFAULT_COVER_LAYOUT_TEXTURES for that layout (mariage-2's own
        // motif, since both templates share layoutId "coverPolaroid4") —
        // i.e. picking a colour on mariage-3 visibly turned it into
        // mariage-2 instead of just recolouring the band/spine.
        if (!page.coverTemplateId) {
          page.backgrounds = [];
          page.backgroundTexture = null;
        }
        // v1 couples front/back cover colour changes
        if (pageIndex === "frontCover") {
          draft.backCoverPage.colors = [color];
          if (!draft.backCoverPage.coverTemplateId) {
            draft.backCoverPage.backgrounds = [];
            draft.backCoverPage.backgroundTexture = null;
          }
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.colors = [color];
          if (!draft.frontCoverPage.coverTemplateId) {
            draft.frontCoverPage.backgrounds = [];
            draft.frontCoverPage.backgroundTexture = null;
          }
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageBackgroundTexture(pageIndex, textureId) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.backgroundTexture = textureId;
        // When a texture is selected, clear the solid colour so the two are
        // mutually exclusive (same logic as the reverse direction in setPageColor).
        // When removing a texture (textureId === null) keep the colour as-is.
        if (textureId !== null) {
          page.colors = [];
        }
        if (pageIndex === "frontCover") {
          draft.backCoverPage.backgroundTexture = textureId;
          if (textureId !== null) draft.backCoverPage.colors = [];
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.backgroundTexture = textureId;
          if (textureId !== null) draft.frontCoverPage.colors = [];
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageFontFamily(pageIndex, fontFamily) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.fontFamily = fontFamily;
        // v1 couples front/back cover font changes, same as colour
        if (pageIndex === "frontCover") {
          draft.backCoverPage.fontFamily = fontFamily;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.fontFamily = fontFamily;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageFontSize(pageIndex, fontSize) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.fontSize = fontSize;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.fontSize = fontSize;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.fontSize = fontSize;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageTextColor(pageIndex, textColor) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.textColor = textColor;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.textColor = textColor;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.textColor = textColor;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageFontWeight(pageIndex, fontWeight) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.fontWeight = fontWeight;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.fontWeight = fontWeight;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.fontWeight = fontWeight;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageFontStyle(pageIndex, fontStyle) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.fontStyle = fontStyle;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.fontStyle = fontStyle;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.fontStyle = fontStyle;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageTextShadow(pageIndex, textShadow) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.textShadow = textShadow;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.textShadow = textShadow;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.textShadow = textShadow;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageTextOverlayColor(pageIndex, textOverlayColor) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.textOverlayColor = textOverlayColor;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.textOverlayColor = textOverlayColor;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.textOverlayColor = textOverlayColor;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageTextOverlayPadding(pageIndex, textOverlayPadding) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.textOverlayPadding = textOverlayPadding;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.textOverlayPadding = textOverlayPadding;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.textOverlayPadding = textOverlayPadding;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageTextOverlayOpacity(pageIndex, textOverlayOpacity) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.textOverlayOpacity = textOverlayOpacity;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.textOverlayOpacity = textOverlayOpacity;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.textOverlayOpacity = textOverlayOpacity;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setPageTextOverlayWidth(pageIndex, textOverlayWidth) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        page.textOverlayWidth = textOverlayWidth;
        if (pageIndex === "frontCover") {
          draft.backCoverPage.textOverlayWidth = textOverlayWidth;
        } else if (pageIndex === "backCover") {
          draft.frontCoverPage.textOverlayWidth = textOverlayWidth;
        }
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    setColorForAllPages(color, excludeCover) {
      const newBook = produce(bookRef.current, (draft) => {
        if (!excludeCover) {
          draft.frontCoverPage.colors = [color];
          draft.backCoverPage.colors = [color];
        }
        draft.pages.forEach((p) => { p.colors = [color]; });
      });
      setBook(newBook);
      optimisticUpdateBook(newBook);
    },

    setPageCoverTemplate(pageIndex, templateId) {
      const template = getCoverTemplate(templateId);
      if (!template) return;

      // Most templates (v1) share one layout for both sides. A template
      // naming its own layout (e.g. coverPolaroid4) gets the matching
      // "…Back" layout for the back cover, by the same naming convention
      // layouts21x21.ts itself uses (coverPolaroid4/coverPolaroid4Back) —
      // falling back to the same id if no such layout exists.
      const frontLayoutId = template.layoutId ?? "coverFramedPhoto";
      const backLayoutId = layouts[`${frontLayoutId}Back`] ? `${frontLayoutId}Back` : frontLayoutId;

      const newBook = produce(bookRef.current, (draft) => {
        const applyTemplate = (page: GenericBookPage, layoutId: string, isBack: boolean) => {
          const newLayout = layouts[layoutId];
          page.layout.id = layoutId;
          page.coverTemplateId = template.id;
          page.colors = [template.backgroundColor];
          page.backgrounds = [];
          // An explicit Background > Motif pick from whatever layout was on
          // this page before (Classique or another theme) otherwise
          // survives the switch — page.backgroundTexture always wins over
          // DEFAULT_COVER_LAYOUT_TEXTURES[layoutId], so the new theme's own
          // background (e.g. coverPolaroid4's flower2) would silently stay
          // masked by it. Reset to let this template's own default apply —
          // same as setPageColor already does for the same reason — unless
          // the template itself names a specific texture (e.g. a
          // coverPolaroid4 variant reusing the same layout/geometry but a
          // different motif, which layoutId alone can't express since
          // DEFAULT_COVER_LAYOUT_TEXTURES is keyed by layout, not template).
          // backgroundTextureBack lets that override differ on the back
          // cover, for templates whose front/back motif isn't the same
          // tileable pattern.
          page.backgroundTexture =
            (isBack ? template.backgroundTextureBack : undefined) ?? template.backgroundTexture ?? null;
          page.fontFamily = template.fontFamily;
          page.textColor = template.textColor;
          page.photos = remapPhotosForLayout(page.photos, newLayout, photosById, bookModel) as any;
          page.texts = withDefaultTexts(page.texts, newLayout, layoutId);
        };

        // v1 couples front/back cover styling — apply the same theme to both
        applyTemplate(
          getPage(draft as Book, pageIndex),
          pageIndex === "backCover" ? backLayoutId : frontLayoutId,
          pageIndex === "backCover",
        );
        if (pageIndex === "frontCover") applyTemplate(draft.backCoverPage, backLayoutId, true);
        else if (pageIndex === "backCover") applyTemplate(draft.frontCoverPage, frontLayoutId, false);
      });
      setBook(newBook);
      optimisticUpdateBookPage(newBook, pageIndex);
    },

    replacePhoto(oldId, newId, pageIndex, photoIndex) {
      const newBook = produce(bookRef.current, (draft) => {
        const page = getPage(draft as Book, pageIndex);
        const photo = page.photos?.[photoIndex];
        if (photo) photo.photoId = newId;
      });
      setBook(newBook);
      optimisticUpdateBook(newBook);
    },

    insertPages(afterIndex, count) {
      const defaultLayoutId = bookModel.product.pages?.defaultLayout ?? Object.keys(layouts)[0];
      const blankPage = (): GenericBookPage => ({
        layout: { id: defaultLayoutId },
        photos: [],
        texts: null,
        colors: null,
        backgrounds: null,
        coverTemplateId: null,
        backgroundTexture: null,
        fontFamily: null,
        fontSize: null,
        textColor: null,
        fontWeight: null,
        fontStyle: null,
        textShadow: null,
        textOverlayColor: null,
        textOverlayPadding: null,
        textOverlayOpacity: null,
        textOverlayWidth: null,
      } as GenericBookPage);

      const newBook = produce(bookRef.current, (draft) => {
        const clampedIndex = Math.max(0, Math.min(afterIndex, draft.pages.length));
        draft.pages.splice(clampedIndex, 0, ...Array.from({ length: count }, blankPage));
      });
      setBook(newBook);
      // Not calling optimisticUpdateBook: the pages were already persisted by
      // the addPages mutation that must run before this is called.
    },

    removePages(indices) {
      const toRemove = new Set(indices);
      const newBook = produce(bookRef.current, (draft) => {
        draft.pages = draft.pages.filter((_, i) => !toRemove.has(i)) as typeof draft.pages;
      });
      setBook(newBook);
      // Not calling optimisticUpdateBook: the rows were already deleted by
      // the deletePages mutation that must run before this is called.
    },
  }), [
    layouts,
    photosById,
    bookModel,
    initPhotosForPage,
    setBook,
    optimisticUpdateBook,
    optimisticUpdateBookPage,
    optimisticUpdateBookDebounced,
    shareToken,
    bookId,
    sharedAddPages,
    normalAddPages,
  ]);

  // ─── Status context ─────────────────────────────────────────────────────
  const statusCtx = useMemo((): BookStatusContextType => ({
    isDirty,
    isSaving: isSavingShared,
    save,
    markDirty,
    flushPendingSave,
  }), [isDirty, isSavingShared, save, markDirty, flushPendingSave]);

  return (
    <BookDataContext.Provider value={dataCtx}>
      <FrontCoverPageContext.Provider value={book.frontCoverPage}>
        <PagesCountContext.Provider value={book.pages.length}>
          <BookActionsContext.Provider value={actionsCtx}>
            <BookStatusContext.Provider value={statusCtx}>
              {children}
            </BookStatusContext.Provider>
          </BookActionsContext.Provider>
        </PagesCountContext.Provider>
      </FrontCoverPageContext.Provider>
    </BookDataContext.Provider>
  );
};

export const useBookData = () => useContext(BookDataContext);
export const useBookActions = () => useContext(BookActionsContext);
export const useBookStatus = () => useContext(BookStatusContext);
/** Scoped to just the front cover page — see FrontCoverPageContext's own comment. */
export const useFrontCoverPage = () => useContext(FrontCoverPageContext);
/** Scoped to just the page count — see PagesCountContext's own comment. */
export const usePagesCount = () => useContext(PagesCountContext);
