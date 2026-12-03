import { trpc } from "@/locales/lib/trpc";

export const PRO_PROJECTS_PATH = "/pro/projects";

/** Exit target when leaving a consumer print flow (album or shop entry). */
export function getPrintFlowBackUrl(opts: {
  clientId?: string | null;
  albumId?: string;
  fallback: string;
}): string {
  if (opts.clientId) return PRO_PROJECTS_PATH;
  if (opts.albumId) return `/albums/${opts.albumId}`;
  return opts.fallback;
}

/** Back from the book editor — pro projects, or the format picker step. */
export function getPrintBookEditorBackUrl(opts: {
  clientId?: string | null;
  albumId?: string;
}): string {
  if (opts.clientId) return PRO_PROJECTS_PATH;
  if (opts.albumId) return `/print/book?albumId=${opts.albumId}`;
  return "/print/book";
}

function usePrintFlowOrder(orderId?: string, albumId?: string) {
  const { data: orderFromId } = trpc.orders.getById.useQuery(
    { id: orderId! },
    { enabled: !!orderId },
  );
  const { data: draft } = trpc.books.getDraftByAlbum.useQuery(
    { albumId: albumId! },
    { enabled: !orderId && !!albumId },
  );
  const draftOrderId = draft?.orderId;
  const { data: orderFromDraft } = trpc.orders.getById.useQuery(
    { id: draftOrderId ?? "" },
    { enabled: !orderId && !!draftOrderId },
  );

  return orderFromId ?? orderFromDraft;
}

export function usePrintFlowBackUrl(options: {
  orderId?: string;
  albumId?: string;
  fallback: string;
}) {
  const order = usePrintFlowOrder(options.orderId, options.albumId);
  return getPrintFlowBackUrl({
    clientId: order?.clientId,
    albumId: options.albumId,
    fallback: options.fallback,
  });
}

export function usePrintBookEditorBackUrl(options: {
  orderId?: string;
  albumId?: string;
}) {
  const order = usePrintFlowOrder(options.orderId, options.albumId);
  return getPrintBookEditorBackUrl({
    clientId: order?.clientId,
    albumId: options.albumId,
  });
}
