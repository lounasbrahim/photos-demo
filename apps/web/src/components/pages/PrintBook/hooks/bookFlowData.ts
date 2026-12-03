import { useMemo } from "react";
import { trpc } from "@/locales/lib/trpc";
import type { BookEditorPhotosForRenderById, PhotoForRender } from "@/locales/lib/bookCommons";
import type { BookPagePhoto, GenericBookPage } from "@/locales/lib/bookCommons/types";

export type BookFlowData = {
  albumId: string | null | undefined;
  orderId: string | null;
  bookId: string | null;
  photosById: BookEditorPhotosForRenderById;
  albumPhotos: PhotoForRender[];
  bookCredits: number;
  shipTo: Record<string, string> | null;
};

export type BookFlowDataWithBook = BookFlowData & {
  orderId: string;
  bookId: string;
};

export type BookFlowDataWithDelivery = BookFlowDataWithBook & {
  shipTo: NonNullable<BookFlowData["shipTo"]>;
};

export type BookFlowResponse = {
  loading: boolean;
  error: boolean;
  data: BookFlowData | null;
};

/**
 * Load all data needed for the book flow.
 * Replaces v1's `useBookFlowData` GraphQL query.
 */
export const useBookFlowDataExtended = ({
  albumId,
  orderId,
}: {
  albumId?: string | null;
  orderId?: string | null;
}): BookFlowResponse => {
  // The photo picker lets users pull from anywhere in their library (not
  // just the album the book was started from, if any), so the candidate
  // pool is always the user's full library rather than one album's photos.
  const { data: libraryPhotos, isLoading: libraryLoading } = trpc.photos.list.useQuery({
    limit: 200,
  });

  const { data: album, isLoading: albumLoading } = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: !!albumId },
  );

  const { data: order, isLoading: orderLoading, isError: orderError } = trpc.orders.getById.useQuery(
    { id: orderId! },
    { enabled: !!orderId },
  );

  const { data: credits, isLoading: creditsLoading } = trpc.credits.get.useQuery();

  const isLoading = libraryLoading ||
    (albumId ? albumLoading : false) ||
    (orderId ? orderLoading : false) ||
    creditsLoading;

  const hasError = orderId ? orderError : false;

  return useMemo(() => {
    if (isLoading) {
      return { loading: true, error: false, data: null };
    }

    if (hasError) {
      return { loading: false, error: true, data: null };
    }

    // Build photosById from the user's library (URLs fetched lazily per-component).
    // Album photos are merged in too: the picker can select an album whose
    // photos are older than the library list window, and magic fill needs them.
    const photosById: BookEditorPhotosForRenderById = {};
    const albumPhotos: PhotoForRender[] = [];

    const addPhoto = (photo: {
      id: string;
      filename?: string | null;
      filesize?: number | null;
      contentHash?: string | null;
      width?: number | null;
      height?: number | null;
      creationTime?: Date | string | null;
      createdAt?: Date | string | null;
    }) => {
      if (photosById[photo.id]) return;
      const rawDate = photo.creationTime ?? photo.createdAt;
      const forRender: PhotoForRender = {
        id: photo.id,
        filename: photo.filename ?? null,
        filesize: photo.filesize,
        contentHash: photo.contentHash,
        width: photo.width ?? null,
        height: photo.height ?? null,
        createdAt: rawDate ? new Date(rawDate).toISOString() : null,
        metadata: {
          width: photo.width ?? 0,
          height: photo.height ?? 0,
        },
      };
      photosById[photo.id] = forRender;
      albumPhotos.push(forRender);
    };

    (libraryPhotos ?? []).forEach(addPhoto);
    (album?.albumPhotos ?? []).forEach((ap) => {
      if (ap.photo) addPhoto(ap.photo);
    });

    return {
      loading: false,
      error: false,
      data: {
        albumId,
        orderId: orderId ?? order?.id ?? null,
        bookId: null, // filled in by PrintBook.hooks
        photosById,
        albumPhotos,
        bookCredits: credits?.bookCredits ?? 0,
        shipTo: (order?.shipTo as Record<string, string> | null) ?? null,
      },
    };
  }, [libraryPhotos, album, albumId, order, orderId, credits, isLoading]);
};
