import { useMemo } from "react";
import { Package } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";
import { productModels, type BookEditorPhotosForRenderById } from "@/locales/lib/bookCommons";
import { PrintStackThumb } from "../PrintUnit/Delivery/PrintStackThumb";
import { BookCoverThumb } from "../PrintBook/Delivery/BookCoverThumb";
import defaultPrintPhoto from "@/assets/image defualt /melanie-rosillo-galvan-r1k3KJTV9yM-unsplash.jpg";

const THUMB_PHOTO_COUNT = 3;

type OrderLike = {
  id: string;
  albumId?: string | null;
  product?: { type: string } | null;
};

const Placeholder = () => (
  <div
    style={{
      width: "100%",
      height: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: "var(--gb-ink-300)",
    }}
  >
    <Package size={26} strokeWidth={1.5} />
  </div>
);

/** Renders the order's actual front cover — same layout/photos/crops as the book editor. */
export function BookOrderCoverThumb({ orderId, albumId }: { orderId: string; albumId?: string | null }) {
  const { data: bookData } = trpc.books.getByOrderId.useQuery({ orderId }, { enabled: !!orderId });

  // The cover thumb only ever needs the specific photos placed on the front
  // cover — fetch those directly by id rather than assuming they all live
  // in one linked album (a book can pull photos from anywhere).
  const frontCoverPhotoIds = useMemo(() => {
    const frontCover = bookData?.pages.find((p: any) => p.pageType === "FRONT_COVER");
    const ids = (frontCover?.photos ?? [])
      .map((p: any) => p?.photoId)
      .filter((id: string | undefined): id is string => !!id);
    return Array.from(new Set(ids));
  }, [bookData]);

  const photoQueries = trpc.useQueries((t) =>
    frontCoverPhotoIds.map((id) => t.photos.getById({ id })),
  );

  const productId = bookData?.product?.id ?? "hardcover-21x21";
  const bookModel = productModels[productId] ?? productModels["hardcover-21x21"];

  const photosById = useMemo(() => {
    const map: BookEditorPhotosForRenderById = {};
    photoQueries.forEach((q) => {
      const photo = q.data as any;
      if (!photo) return;
      map[photo.id] = {
        id: photo.id,
        filename: photo.filename,
        width: photo.width,
        height: photo.height,
        metadata: { width: photo.width ?? 0, height: photo.height ?? 0 },
      };
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoQueries]);

  if (!bookData) return <Placeholder />;

  const book = bookModel.fromServer({
    pages: bookData.pages.map((p: any) => ({
      ...p,
      photos: (p.photos ?? []) as any,
      texts: p.texts ?? [],
      colors: p.colors ?? [],
      backgrounds: p.backgrounds ?? [],
    })),
  });

  return (
    <BookCoverThumb
      bookModel={bookModel}
      frontCoverPage={book.frontCoverPage}
      photosById={photosById}
      albumId={albumId}
      orderId={orderId}
    />
  );
}

/** Renders a fanned stack of the print order's actual photos. */
export function PrintOrderCoverThumb({ orderId }: { orderId: string }) {
  const { data: printInfo } = trpc.printInfo.get.useQuery({ orderId });
  const photoIds = (printInfo?.items ?? []).slice(0, THUMB_PHOTO_COUNT).map((item: any) => item.photoId);
  const urlQueries = trpc.useQueries((t) =>
    photoIds.map((photoId: string) => t.photos.getSignedUrl({ photoId, size: "thumb" })),
  );
  const photoUrls = urlQueries.map((q) => q.data?.url).filter((url): url is string => !!url);

  if (photoUrls.length === 0) return <PrintStackThumb photoUrls={[defaultPrintPhoto]} />;
  return <PrintStackThumb photoUrls={photoUrls} />;
}

/** Picks the right real-cover renderer for an order (book front cover vs print photo stack).
 * No product at all (not just PHOTO_PRINT) also renders the print thumb — a
 * pro client project can have a real order with no format chosen yet (see
 * ProService.createClientPrintDraft), and BOOK never lacks a product once
 * its own order exists, so a missing product only ever means "print,
 * pending a format". */
export function OrderCoverThumb({ order }: { order: OrderLike }) {
  if (order.product?.type !== "BOOK") return <PrintOrderCoverThumb orderId={order.id} />;
  return <BookOrderCoverThumb orderId={order.id} albumId={order.albumId} />;
}

/**
 * Where "Continue"/"Resume" should take the user for a draft. Books always
 * resume straight into the editor. For prints, having *photos* in the draft
 * isn't enough to mean "resume at checkout" — PrintUnitEditorPage syncs its
 * curated pool to the order live, as soon as photos are picked, well before
 * the user ever leaves that page. The real signal that they've actually
 * finished editing is crop info: it only gets written once that page's own
 * Continue button is pressed (each item's crop is computed then, on submit
 * — see PrintUnitEditorPage's handleSubmit), so its presence means editing
 * is done, not just started. No crop info yet (including the "no photos at
 * all" case) sends them back to the editor, with the picker modal
 * reopening. Pass `enabled: false` for orders that aren't drafts (e.g. a
 * "recent creations" rail mixing drafts with completed orders) to skip the
 * extra printInfo lookup entirely.
 */
export function useOrderContinueUrl(order: OrderLike, { enabled = true }: { enabled?: boolean } = {}): string {
  const isBook = order.product?.type === "BOOK";
  const { data: printInfo } = trpc.printInfo.get.useQuery(
    { orderId: order.id },
    { enabled: enabled && !isBook },
  );
  if (isBook) {
    return `/print/${order.id}/book/edit?albumId=${order.albumId ?? ""}`;
  }
  const hasReviewedCrops = (printInfo?.items ?? []).some((item: any) => item.cropInfo != null);
  const step = hasReviewedCrops ? "unit/delivery" : "unit/select";
  return `/print/${order.id}/${step}?albumId=${order.albumId ?? ""}`;
}
