import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CircleAlert } from "lucide-react";
import { SectionLoader } from "@/components/atoms";
import { trpc } from "@/locales/lib/trpc";
import { useAuthentication } from "@/components/providers";
import { getPhotoResolutionLevel, getEffectivePhotoDimensions } from "@/locales/lib/bookCommons";
import {
  useSaveDelivery,
  useLoadDelivery,
  useClearDelivery,
  useClearSelectedPhotos,
  useClearCropSettings,
} from "../hooks/useSessionStorage";
import { usePrintUnitProduct } from "../hooks/usePrintUnitProduct";
import { CheckoutView, type CheckoutFormValues } from "../../shared/CheckoutView";
import { formToShipTo, shipToToForm } from "../../shared/checkoutConvert";
import { PrintStackThumb } from "./PrintStackThumb";
import styles from "@/styles/checkout.module.css";

const THUMB_PHOTO_COUNT = 3;

export const PrintUnitDeliveryPage = () => {
  const { t } = useTranslation(["print"]);
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { user } = useAuthentication();

  const albumId = new URLSearchParams(window.location.search).get("albumId") ?? undefined;
  const { productId, widthMm, heightMm, sizeLabel, priceDA } = usePrintUnitProduct(orderId);

  const storedDelivery = useLoadDelivery(orderId);
  const saveDelivery = useSaveDelivery(orderId);

  const { data: printInfo } = trpc.printInfo.get.useQuery(
    { orderId: orderId! },
    { enabled: !!orderId },
  );

  // Distinct photos vs. total prints ordered — a photo printed 3x is 3
  // units for pricing/credits, set per-print in PrintUnitEditorPage (no
  // more single whole-order quantity multiplier here).
  const photoCount = printInfo?.items?.length ?? 0;
  const totalPrintCount = (printInfo?.items ?? []).reduce((sum, item) => sum + (item.quantity ?? 1), 0);
  const thumbPhotoIds = (printInfo?.items ?? []).slice(0, THUMB_PHOTO_COUNT).map((item) => item.photoId);
  const thumbUrlQueries = trpc.useQueries((t) =>
    thumbPhotoIds.map((photoId) => t.photos.getSignedUrl({ photoId, size: "medium" })),
  );
  const thumbPhotoUrls = thumbUrlQueries
    .map((q) => q.data?.url)
    .filter((url): url is string => !!url);

  const { data: credits } = trpc.credits.get.useQuery();
  const setShipTo = trpc.orders.setShipTo.useMutation();
  const confirmOrder = trpc.orders.confirm.useMutation();
  const clearSelected = useClearSelectedPhotos(orderId, albumId);
  const clearCrop = useClearCropSettings(orderId);
  const clearDelivery = useClearDelivery(orderId);
  const utils = trpc.useUtils();

  // Batched (single request) fetch of each print's photo metadata, so the
  // low-resolution warning can account for crop/zoom the same way the photo
  // book flow does — a photo that's fine uncropped can still print blurry
  // once zoomed in.
  const printItems = printInfo?.items ?? [];
  const photoQueries = trpc.useQueries((t) =>
    printItems.map((item) => t.photos.getById({ id: item.photoId })),
  );
  const lowResPhotoLabels = useMemo(() => {
    const labels: string[] = [];
    printItems.forEach((item, i) => {
      const photo = photoQueries[i]?.data;
      if (!photo?.width || !photo?.height) return;
      const effective = getEffectivePhotoDimensions(photo.width, photo.height, item.cropInfo);
      if (getPhotoResolutionLevel(effective.width, effective.height, widthMm, heightMm) !== "ok") {
        labels.push(t("print:unit_delivery.photo_label", "Photo {{n}}", { n: i + 1 }));
      }
    });
    return labels;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printItems, photoQueries, t, widthMm, heightMm]);
  const [lowResBannerDismissed, setLowResBannerDismissed] = useState(false);
  const showLowResBanner = lowResPhotoLabels.length > 0 && !lowResBannerDismissed;

  if (!orderId) return <SectionLoader expanded />;

  const handleConfirm = async (formValues: CheckoutFormValues, _paymentMode: "credits" | "cod" | "card") => {
    const email = user?.email ?? storedDelivery?.email ?? "";
    const shipTo = formToShipTo(formValues, email);
    saveDelivery(shipTo);

    await setShipTo.mutateAsync({ orderId, shipTo });
    // quantity is fixed at 1 here — per-print quantities are already
    // baked into the order's unit count server-side (see
    // OrdersService.getUnitCount), so multiplying by an order-level
    // quantity on top would double-count them.
    await confirmOrder.mutateAsync({ orderId, productId, quantity: 1 });
    clearSelected();
    clearCrop();
    clearDelivery();
    utils.orders.list.invalidate();
    navigate(`/print/${orderId}/unit/summary${albumId ? `?albumId=${albumId}` : ""}`, {
      state: { isSent: true, photoCount: totalPrintCount, deliveryInfo: shipTo },
    });
  };

  const photoLabel = totalPrintCount > 0
    ? t("print:unit_delivery.photo_count", "{{count}} photo{{suffix}}", {
        count: totalPrintCount,
        suffix: totalPrintCount !== 1 ? "s" : "",
      })
    : "…";
  const totalCredits = totalPrintCount;
  const totalDA = totalPrintCount * priceDA;

  return (
    <CheckoutView
      noticeBanner={
        showLowResBanner ? (
          <div className={styles.warningBanner} role="alert">
            <CircleAlert size={16} className={styles.warningBannerIcon} />
            <span className={styles.warningBannerText}>
                {t("print:unit_delivery.low_res_title", "Certaines photos peuvent être floues à l'impression")}
            </span>
            <button
              className={styles.warningBannerClose}
              onClick={() => setLowResBannerDismissed(true)}
              aria-label={t("print:unit_delivery.close_aria", "Fermer")}
            >
              &times;
            </button>
          </div>
        ) : undefined
      }
      stepCount={4}
      currentStep={2}
      backUrl={`/print/${orderId}/unit/select${albumId ? `?albumId=${albumId}` : ""}`}
      itemThumbContent={
        thumbPhotoUrls.length > 0 ? <PrintStackThumb photoUrls={thumbPhotoUrls} /> : undefined
      }
      itemTitle={t("print:unit_delivery.item_title", "Tirages photo")}
      itemMeta={`${sizeLabel} · ${photoLabel}`}
      summaryRows={[
        { label: t("print:unit_delivery.summary.photos", "Photos"), value: String(photoCount) },
        { label: t("print:unit_delivery.summary.format", "Format"), value: sizeLabel },
        { label: t("print:unit_delivery.summary.paper", "Papier"), value: t("print:unit_delivery.summary.paper_glossy", "Glacé") },
        { label: t("print:unit_delivery.summary.total_prints", "Tirages"), value: String(totalPrintCount) },
        { label: t("print:unit_delivery.summary.credits", "Crédits"), value: String(totalCredits), isTotal: true },
      ]}
      summaryRowsDA={[
        { label: t("print:unit_delivery.summary.photos", "Photos"), value: String(photoCount) },
        { label: t("print:unit_delivery.summary.format", "Format"), value: sizeLabel },
        { label: t("print:unit_delivery.summary.paper", "Papier"), value: t("print:unit_delivery.summary.paper_glossy", "Glacé") },
        { label: t("print:unit_delivery.summary.total_prints", "Tirages"), value: String(totalPrintCount) },
        { label: t("print:unit_delivery.summary.total", "Total"), value: `${totalDA} DA`, isTotal: true },
      ]}
      actionBarLabel={t("print:unit_delivery.summary.credits", "Crédits")}
      actionBarValue={String(totalCredits)}
      actionBarLabelDA={t("print:unit_delivery.summary.total", "Total")}
      actionBarValueDA={`${totalDA} DA`}
      creditsBalance={credits?.printCredits}
      initialValues={shipToToForm(storedDelivery)}
      onConfirm={handleConfirm}
    />
  );
};
