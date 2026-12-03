import { useCallback, useMemo, useState } from "react";
import { trpc } from "@/locales/lib/trpc";
import type { PaperFinish } from "@/locales/lib/bookCommons";
import { getSharedPassword } from "@/locales/lib/sharePassword";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSavedGuestName } from "@/locales/lib/guestName";
import { useBookContext } from "../Edit/Context";

/** Book record — same shape whether loaded via order or share token. */
export function useBookRecordQuery() {
  const { shareToken, sharePassword, orderId } = useBookContext();
  // Sent so BooksService.getSharedBook can log its own "opened the link"
  // activity row (once per guest per book, same as
  // OrdersService.getSharedPrint's own guestId param) — same "memoize via
  // useState, not a bare inline call" reasoning as PrintUnitEditorPage's
  // own identical guestId declaration: getOrCreateGuestId() mints a fresh
  // random id every call when localStorage is unavailable, which would
  // otherwise change this query's own input (and re-fire it) every render.
  const [guestId] = useState(() => getOrCreateGuestId());

  const shared = trpc.books.getShared.useQuery(
    {
      token: shareToken!,
      guestId,
      password: sharePassword ?? (shareToken ? getSharedPassword(shareToken) : undefined),
    },
    { enabled: !!shareToken },
  );
  const normal = trpc.books.getByOrderId.useQuery(
    { orderId },
    { enabled: !shareToken && !!orderId },
  );

  if (shareToken) {
    return {
      data: shared.data?.book,
      isLoading: shared.isLoading,
      isError: shared.isError,
    };
  }

  return normal;
}

/**
 * The order's status, from whichever side is viewing — owner or share link.
 * Once it's anything but "CREATING" (submitted, processing, ...), the book
 * is locked server-side (see BooksService.assertBookEditable), so this
 * drives the read-only banner/UI on both sides too.
 */
export function useBookOrderStatus() {
  const { shareToken, sharePassword, orderId } = useBookContext();
  // Same query, same input shape as useBookRecordQuery's own — including
  // guestId here too (not just there) is what lets React Query's own
  // structural cache-key comparison recognize both call sites as the exact
  // same query and share one request, instead of silently diverging into
  // two.
  const [guestId] = useState(() => getOrCreateGuestId());

  const shared = trpc.books.getShared.useQuery(
    {
      token: shareToken!,
      guestId,
      password: sharePassword ?? (shareToken ? getSharedPassword(shareToken) : undefined),
    },
    { enabled: !!shareToken },
  );
  const normal = trpc.orders.getById.useQuery(
    { id: orderId },
    { enabled: !shareToken && !!orderId },
  );

  if (shareToken) {
    return { status: shared.data?.orderStatus ?? null, isLoading: shared.isLoading };
  }
  return { status: normal.data?.status ?? null, isLoading: normal.isLoading };
}

export function useInvalidateBookRecord() {
  const { shareToken, orderId, onLocalMutation } = useBookContext();
  const utils = trpc.useUtils();

  return useCallback(() => {
    // Same "tell the remote-update poll this refetch was our own save"
    // signal BookManagerContext.hooks.ts's invalidate sends — without this,
    // add/delete page and paper-finish changes (which invalidate
    // getByOrderId straight from here) got misread as someone else editing
    // the book, even with no share link ever created.
    onLocalMutation?.();
    if (shareToken) {
      return utils.books.getShared.invalidate({ token: shareToken });
    }
    return utils.books.getByOrderId.invalidate({ orderId });
  }, [shareToken, orderId, utils, onLocalMutation]);
}

export function usePhotoSignedUrl(photoId: string, size = "medium") {
  const { shareToken, photosById } = useBookContext();
  const photo = photosById?.[photoId];
  const prefetchedUrl =
    size === "thumb"
      ? photo?.thumbnailUrl
      : size === "large"
        ? photo?.fullsizeUrl ?? photo?.previewUrl
        : photo?.previewUrl;

  const shared = trpc.books.getSharedSignedUrl.useQuery(
    { token: shareToken!, photoId, size },
    { enabled: !!shareToken && !!photoId && !prefetchedUrl },
  );
  const normal = trpc.photos.getSignedUrl.useQuery(
    { photoId, size },
    { enabled: !shareToken && !!photoId && !prefetchedUrl },
  );

  return {
    url: prefetchedUrl ?? (shareToken ? shared.data?.url : normal.data?.url) ?? null,
    isLoading: shareToken ? shared.isLoading : normal.isLoading,
  };
}

export function useBookPageMutations() {
  const { shareToken, orderId } = useBookContext();
  const invalidate = useInvalidateBookRecord();
  // Attributes these guest-triggered structural edits (add/delete pages,
  // paper finish/product change) in the pro's own Activity feed — same
  // "read once from localStorage, don't attach to the payload if there's
  // no share to attribute against" idiom as everywhere else this pair is
  // used. Only ever read (never written) here — getOrCreateGuestId's own
  // mint-if-missing path already ran the first time this guest hit
  // useBookRecordQuery/useBookOrderStatus above, well before they could
  // reach a page-mutating action.
  const guestId = shareToken ? getOrCreateGuestId() : undefined;
  const guestName = shareToken ? getSavedGuestName() ?? undefined : undefined;

  const sharedUpdateAll = trpc.books.sharedUpdateAllPages.useMutation({
    onSuccess: invalidate,
  });
  const normalUpdateAll = trpc.books.updateAllPages.useMutation({
    onSuccess: invalidate,
  });

  const sharedAdd = trpc.books.sharedAddPages.useMutation({ onSuccess: invalidate });
  const normalAdd = trpc.books.addPages.useMutation({ onSuccess: invalidate });

  const sharedDelete = trpc.books.sharedDeletePages.useMutation({ onSuccess: invalidate });
  const normalDelete = trpc.books.deletePages.useMutation({ onSuccess: invalidate });

  const sharedFinish = trpc.books.sharedSetPaperFinish.useMutation({ onSuccess: invalidate });
  const normalFinish = trpc.books.setPaperFinish.useMutation({ onSuccess: invalidate });

  const sharedProduct = trpc.books.sharedSetProduct.useMutation({ onSuccess: invalidate });
  const normalProduct = trpc.books.setProduct.useMutation({ onSuccess: invalidate });

  const addPages = useMemo(
    () => ({
      mutate: (
        payload: { bookId: string; count: number; insertAfterIndex: number },
        options?: Parameters<typeof normalAdd.mutate>[1],
      ) => {
        if (shareToken) {
          return sharedAdd.mutate({ token: shareToken, guestId, guestName, ...payload }, options);
        }
        return normalAdd.mutate(payload, options);
      },
      mutateAsync: async (payload: {
        bookId: string;
        count: number;
        insertAfterIndex: number;
      }) => {
        if (shareToken) {
          return sharedAdd.mutateAsync({ token: shareToken, guestId, guestName, ...payload });
        }
        return normalAdd.mutateAsync(payload);
      },
      isPending: shareToken ? sharedAdd.isPending : normalAdd.isPending,
    }),
    [shareToken, guestId, guestName, sharedAdd, normalAdd],
  );

  const deletePages = useMemo(
    () => ({
      mutate: (
        payload: { bookId: string; contentIndices: number[] },
        options?: Parameters<typeof normalDelete.mutate>[1],
      ) => {
        if (shareToken) {
          return sharedDelete.mutate({ token: shareToken, guestId, guestName, ...payload }, options);
        }
        return normalDelete.mutate(payload, options);
      },
      mutateAsync: async (payload: { bookId: string; contentIndices: number[] }) => {
        if (shareToken) {
          return sharedDelete.mutateAsync({ token: shareToken, guestId, guestName, ...payload });
        }
        return normalDelete.mutateAsync(payload);
      },
      isPending: shareToken ? sharedDelete.isPending : normalDelete.isPending,
    }),
    [shareToken, guestId, guestName, sharedDelete, normalDelete],
  );

  const setPaperFinish = useMemo(
    () => ({
      mutate: (
        payload: { bookId: string; paperFinish: PaperFinish },
        options?: Parameters<typeof normalFinish.mutate>[1],
      ) => {
        if (shareToken) {
          return sharedFinish.mutate({ token: shareToken, guestId, guestName, ...payload }, options);
        }
        return normalFinish.mutate(payload, options);
      },
      isPending: shareToken ? sharedFinish.isPending : normalFinish.isPending,
    }),
    [shareToken, guestId, guestName, sharedFinish, normalFinish],
  );

  const setProduct = useMemo(
    () => ({
      mutate: (
        payload: { bookId: string; productId: string },
        options?: Parameters<typeof normalProduct.mutate>[1],
      ) => {
        if (shareToken) {
          return sharedProduct.mutate({ token: shareToken, guestId, guestName, ...payload }, options);
        }
        return normalProduct.mutate(payload, options);
      },
      isPending: shareToken ? sharedProduct.isPending : normalProduct.isPending,
    }),
    [shareToken, guestId, guestName, sharedProduct, normalProduct],
  );

  return {
    shareToken,
    orderId,
    updateAllPages: shareToken ? sharedUpdateAll : normalUpdateAll,
    addPages,
    deletePages,
    setPaperFinish,
    setProduct,
    invalidate,
  };
}
