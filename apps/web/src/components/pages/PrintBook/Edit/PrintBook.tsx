import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { SectionLoader, Illustrations } from "@/components/atoms";
import { EmptyPage } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";
import { productModels } from "@/locales/lib/bookCommons";
import { getPrintFlowBackUrl } from "@/locales/lib/printFlowBack";

import { BookContextProvider } from "./Context";
import { BookEditorMode } from "./types";
import { PrintBookView } from "./PrintBookView";
import {
  useBookFlowDataExtended,
  type BookFlowDataWithBook,
} from "../hooks/bookFlowData";
import {
  usePrintStepValidation,
  Checks,
} from "../hooks/usePrintStepValidation";
import { useLoadCoverFonts } from "../hooks/useLoadCoverFonts";
import { PrintBookProductPickerRoute } from "../ProductPicker/PrintBookProductPicker";

const albumId = () =>
  new URLSearchParams(window.location.search).get("albumId") ?? undefined;

export const PrintBookEditByOrder = ({ orderId }: { orderId: string }) => {
  const { t } = useTranslation(["common", "print"]);
  const albumQueryId = albumId();
  const navigate = useNavigate();
  useLoadCoverFonts();

  // Only worth polling at all if a guest could actually be looking at this
  // book right now — i.e. there's a live (non-revoked, non-expired) share
  // link. `getShare` already returns null once expired (BooksService.
  // getShare), so its mere presence is exactly that check. Starts `false`
  // and updates via the effect below once we know either way, since we
  // need `bookData.id` (from the query this itself gates) before we can
  // even ask.
  const [hasActiveShare, setHasActiveShare] = useState(false);

  const { data: bookData, isLoading: bookLoading, isError: bookError } =
    trpc.books.getByOrderId.useQuery({ orderId }, {
      retry: false,
      // Lets the pro notice a share-link guest's edits without needing to
      // manually reload — the poll only flags it (see hasRemoteUpdate
      // below), it never auto-merges into the live local edit state, which
      // would risk clobbering an in-flight optimistic save.
      refetchInterval: hasActiveShare ? 15000 : false,
    });

  const { data: existingShare } = trpc.books.getShare.useQuery(
    { bookId: bookData?.id ?? "" },
    { enabled: !!bookData?.id },
  );
  useEffect(() => {
    setHasActiveShare(!!existingShare);
  }, [existingShare]);

  const { data: order } = trpc.orders.getById.useQuery({ id: orderId });

  // Compares each poll's `updatedAt` against whatever this session last
  // knew about — a mismatch means the book changed server-side since. But
  // *this* session's own edits also bump updatedAt (and, for the owner,
  // trigger an immediate refetch via useOptimisticMutations' invalidate) —
  // without suppressedRef, saving your own change would immediately flag
  // itself as "updated elsewhere". BookContextProvider's onLocalMutation
  // fires synchronously right before that invalidate, for exactly this.
  const hydratedUpdatedAtRef = useRef<string | null>(null);
  const suppressNextRemoteUpdateRef = useRef(false);
  const [hasRemoteUpdate, setHasRemoteUpdate] = useState(false);
  useEffect(() => {
    if (!bookData?.updatedAt) return;
    const updatedAt = String(bookData.updatedAt);
    if (hydratedUpdatedAtRef.current === null) {
      hydratedUpdatedAtRef.current = updatedAt;
      return;
    }
    if (updatedAt !== hydratedUpdatedAtRef.current) {
      if (suppressNextRemoteUpdateRef.current) {
        suppressNextRemoteUpdateRef.current = false;
      } else {
        setHasRemoteUpdate(true);
      }
      hydratedUpdatedAtRef.current = updatedAt;
    }
  }, [bookData?.updatedAt]);

  const flowDataResponse = useBookFlowDataExtended({
    albumId: albumQueryId,
    orderId,
  });

  const { isValidating, flowData } = usePrintStepValidation<BookFlowDataWithBook>(
    flowDataResponse,
    [Checks.ORDER_CREATED],
    { albumId: albumQueryId, clientId: order?.clientId },
  );

  const errorBackUrl = getPrintFlowBackUrl({
    clientId: order?.clientId,
    albumId: albumQueryId,
    fallback: "/albums",
  });

  if (bookError || flowDataResponse.error) {
    return (
      <div style={{ height: "100vh", display: "flex", alignItems: "center", backgroundColor: "var(--gb-cream)" }}>
        <EmptyPage
          title={t("print:book_step_selection.errors.not_found_title", "Project not found")}
          illustration={Illustrations.AlbumEmpty}
        >
          <p style={{
            marginTop: "-10px",
            marginBottom: "24px",
            color: "var(--gb-ink-500)",
            maxWidth: "300px",
            lineHeight: "1.5",
          }}>
            {t("print:book_step_selection.errors.not_found_message", "The requested project could not be loaded. It might have been deleted or the link is invalid.")}
          </p>
          <button
            type="button"
            onClick={() => navigate(errorBackUrl)}
            style={{
              padding: "12px 28px",
              borderRadius: "var(--gb-radius-pill)",
              backgroundColor: "var(--gb-green-500)",
              color: "#fff",
              border: "var(--gb-stroke) solid var(--gb-outline)",
              boxShadow: "var(--gb-shadow-hard-sm)",
              fontFamily: "var(--gb-font-display)",
              fontWeight: "700",
              fontSize: "14px",
              cursor: "pointer",
            }}
          >
            {t("common:back_to_albums", "Back to albums")}
          </button>
        </EmptyPage>
      </div>
    );
  }

  if (isValidating || !flowData || bookLoading || !bookData || !order) {
    return <SectionLoader expanded immediate />;
  }

  // Once submitted, the book is locked (BooksService.assertBookEditable
  // rejects the mutations server-side) — enter straight into preview mode
  // instead of the interactive editor, which also hides the sidebar/toolbar
  // by design (see PrintBook.module.css's .layout_preview).
  const isLocked = order.status !== "CREATING";

  const productId = bookData.product?.id ?? "hardcover-21x21";
  const bookModel = productModels[productId] ?? productModels["hardcover-21x21"];
  const book = bookModel.fromServer({
    pages: bookData.pages.map((p) => ({
      ...p,
      photos: (p.photos ?? []) as any,
      texts: p.texts ?? [],
      colors: p.colors ?? [],
      backgrounds: p.backgrounds ?? [],
    })),
  });

  return (
    <BookContextProvider
      bookModel={bookModel}
      initialBook={book}
      photosById={flowData.photosById}
      albumId={albumQueryId}
      orderId={orderId}
      bookId={bookData.id}
      initialBookMode={isLocked ? BookEditorMode.PREVIEW : undefined}
      initialCuratedPhotoIds={bookData.curatedPhotoIds}
      onLocalMutation={() => { suppressNextRemoteUpdateRef.current = true; }}
    >
      <PrintBookView
        hasRemoteUpdate={hasRemoteUpdate}
        onDismissRemoteUpdate={() => setHasRemoteUpdate(false)}
      />
    </BookContextProvider>
  );
};

export const PrintBookEdit = () => {
  const { orderId } = useParams<{ orderId?: string }>();
  return orderId ? (
    // key forces a full remount per order — otherwise navigating from one
    // book's editor straight to another's (same route, different orderId)
    // reuses this subtree, and all its local state (curatedPhotoIds,
    // showPhotoSelection, etc.) would leak from the previous book instead
    // of resetting for the new one.
    <PrintBookEditByOrder key={orderId} orderId={orderId} />
  ) : (
    <PrintBookProductPickerRoute />
  );
};
