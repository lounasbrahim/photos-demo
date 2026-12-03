import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SectionLoader } from "@/components/atoms";
import { trpc } from "@/locales/lib/trpc";
import {
  productModels,
  getBookCatalogEntry,
  getPaperFinishEntry,
  getPhotoResolutionLevel,
  getEffectivePhotoDimensions,
  DEFAULT_PAPER_FINISH,
  EXTRA_PAGE_PRICE_DA,
  type PaperFinish,
} from "@/locales/lib/bookCommons";
import { useAuthentication } from "@/components/providers";
import {
  useBookFlowDataExtended,
  type BookFlowDataWithBook,
} from "../hooks/bookFlowData";
import {
  usePrintStepValidation,
  Checks,
} from "../hooks/usePrintStepValidation";
import { useClearDelivery } from "../../PrintUnit/hooks/useSessionStorage";
import { PrintBookDeliveryView } from "./PrintBookDeliveryView";
import { BookCoverThumb } from "./BookCoverThumb";
import { PaperFinishToggle } from "../Edit/PaperFinish/PaperFinishToggle";
import { PaperFinishDialog } from "../Edit/PaperFinish/PaperFinishDialog";
import { formToShipTo, shipToToForm } from "../../shared/checkoutConvert";
import type { CheckoutFormValues } from "../../shared/CheckoutView";
import { NotFoundPage } from "../../NotFoundPage/NotFoundPage";

export const PrintBookDelivery = () => {
  const { t } = useTranslation("print");
  const { orderId } = useParams<{ orderId: string }>();
  const albumId = new URLSearchParams(window.location.search).get("albumId") ?? undefined;
  const navigate = useNavigate();
  const { user } = useAuthentication();

  const flowDataResponse = useBookFlowDataExtended({ albumId, orderId });
  const { isValidating, flowData } = usePrintStepValidation<BookFlowDataWithBook>(
    flowDataResponse,
    [Checks.ORDER_CREATED],
    { albumId },
  );

  const { data: bookData, isError: bookError } = trpc.books.getByOrderId.useQuery(
    { orderId: orderId! },
    { enabled: !!orderId },
  );

  const utils = trpc.useUtils();
  const setShipTo = trpc.orders.setShipTo.useMutation();
  const confirmOrder = trpc.orders.confirm.useMutation();
  const setPaperFinish = trpc.books.setPaperFinish.useMutation({
    onSuccess: () => utils.books.getByOrderId.invalidate({ orderId: orderId! }),
  });
  const clearDelivery = useClearDelivery(orderId);
  const [isFinishDialogOpen, setIsFinishDialogOpen] = useState(false);

  const productId = bookData?.product?.id ?? "hardcover-21x21";
  const bookModel = productModels[productId] ?? productModels["hardcover-21x21"];
  const totalPages = bookData?.pages?.length ?? 0;
  const catalogEntry = getBookCatalogEntry(productId);
  const paperFinish: PaperFinish = (bookData?.paperFinish as PaperFinish) ?? DEFAULT_PAPER_FINISH;
  const finishEntry = getPaperFinishEntry(paperFinish);
  const finishLabel = t(finishEntry.nameTKey, finishEntry.nameFallback);

  // Pricing only counts CONTENT pages — covers are never billed per-page.
  const contentPageCount = bookData?.pages?.filter((p) => p.pageType === "CONTENT").length ?? 0;
  const basePages = catalogEntry?.pages ?? 24;
  const extraPages = Math.max(0, contentPageCount - basePages);
  const extraPagesCostDA = extraPages * EXTRA_PAGE_PRICE_DA;

  // Every distinct photo actually placed on a page — fetched here (batched
  // into one request via httpBatchLink) so the low-res warning can also
  // show on this step, not just in the editor.
  const usedPhotoIds = useMemo(() => {
    const ids = new Set<string>();
    bookData?.pages?.forEach((page) => {
      (page.photos as any[] | null)?.forEach((p) => { if (p?.photoId) ids.add(p.photoId); });
    });
    return Array.from(ids);
  }, [bookData?.pages]);

  const photoQueries = trpc.useQueries((t) =>
    usedPhotoIds.map((id) => t.photos.getById({ id })),
  );

  const lowResPageLabels = useMemo(() => {
    const dimsById = new Map<string, { width: number; height: number }>();
    usedPhotoIds.forEach((id, i) => {
      const photo = photoQueries[i]?.data;
      if (photo?.width && photo?.height) dimsById.set(id, { width: photo.width, height: photo.height });
    });

    const labels: string[] = [];
    bookData?.pages?.forEach((page) => {
      const layout = bookModel.getLayoutDescription(page.layoutId);
      for (const [i, photoDesc] of (layout.photos ?? []).entries()) {
        const pagePhoto = (page.photos as any[] | null)?.[i];
        const dims = pagePhoto?.photoId ? dimsById.get(pagePhoto.photoId) : undefined;
        if (!dims) continue;
        const effective = getEffectivePhotoDimensions(dims.width, dims.height, pagePhoto.cropInfo);
        if (getPhotoResolutionLevel(effective.width, effective.height, photoDesc.width, photoDesc.height) !== "ok") {
          labels.push(
            page.pageType === "FRONT_COVER" ? "Couverture avant"
              : page.pageType === "BACK_COVER" ? "Couverture arrière"
              : `Page ${page.pageIndex}`,
          );
          break;
        }
      }
    });
    return labels;
  }, [bookData?.pages, bookModel, usedPhotoIds, photoQueries]);

  if (flowDataResponse.error || bookError) return <NotFoundPage />;
  if (isValidating || !flowData?.orderId) return <SectionLoader expanded />;

  const book = bookData
    ? bookModel.fromServer({
        pages: bookData.pages.map((p) => ({
          ...p,
          photos: (p.photos ?? []) as any,
          texts: p.texts ?? [],
          colors: p.colors ?? [],
          backgrounds: p.backgrounds ?? [],
        })),
      })
    : null;

  const itemThumbContent = book ? (
    <BookCoverThumb
      bookModel={bookModel}
      frontCoverPage={book.frontCoverPage}
      photosById={flowData.photosById}
      albumId={albumId}
      orderId={flowData.orderId}
    />
  ) : undefined;

  const handleSubmit = async (formValues: CheckoutFormValues, _paymentMode: "credits" | "cod" | "card", quantity: number) => {
    const email = user?.email ?? "";
    const shipTo = formToShipTo(formValues, email);
    await setShipTo.mutateAsync({ orderId: flowData.orderId!, shipTo: shipTo as any });
    await confirmOrder.mutateAsync({ orderId: flowData.orderId!, productId, quantity });
    clearDelivery();
    utils.orders.list.invalidate();
    navigate(
      `/print/${orderId}/book/summary${albumId ? `?albumId=${albumId}` : ""}`,
      { state: { isSent: true, totalPages, deliveryInfo: shipTo } },
    );
  };

  return (
    <PrintBookDeliveryView
      orderId={flowData.orderId}
      albumId={albumId}
      shipTo={flowData.shipTo}
      submit={handleSubmit}
      backUrl={`/print/${orderId}/book/edit${albumId ? `?albumId=${albumId}` : ""}`}
      itemThumbContent={itemThumbContent}
      totalPages={totalPages}
      formatLabel={bookModel.meta.formatLabel}
      priceDA={catalogEntry?.priceDA ?? 2900}
      bindingLabel={catalogEntry?.binding ?? "Rigide"}
      finishLabel={finishLabel}
      basePages={basePages}
      extraPages={extraPages}
      extraPagesCostDA={extraPagesCostDA}
      lowResPageLabels={lowResPageLabels}
      finishToggle={
        <PaperFinishToggle
          currentFinish={paperFinish}
          disabled={setPaperFinish.isPending}
          onOpen={() => setIsFinishDialogOpen(true)}
        />
      }
      finishDialog={
        <PaperFinishDialog
          isOpen={isFinishDialogOpen}
          currentFinish={paperFinish}
          isSaving={setPaperFinish.isPending}
          onClose={() => setIsFinishDialogOpen(false)}
          onValidate={(finish) => {
            if (!bookData?.id) return;
            setPaperFinish.mutate(
              { bookId: bookData.id, paperFinish: finish },
              { onSuccess: () => setIsFinishDialogOpen(false) },
            );
          }}
        />
      }
      creditsBalance={flowData.bookCredits}
      initialValues={shipToToForm(flowData.shipTo as any)}
    />
  );
};
