import { useParams, useNavigate, useLocation } from "react-router-dom";
import { trpc } from "@/locales/lib/trpc";
import { productModels } from "@/locales/lib/bookCommons";
import { getPrintFlowBackUrl } from "@/locales/lib/printFlowBack";
import { PrintBookSummaryView } from "./PrintBookSummaryView";
import { NotFoundPage } from "../../NotFoundPage/NotFoundPage";

export const PrintBookSummary = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const albumId = new URLSearchParams(window.location.search).get("albumId") ?? undefined;
  const navigate = useNavigate();
  const location = useLocation();

  const navState = location.state as {
    isSent?: boolean;
    totalPages?: number;
    deliveryInfo?: any;
  } | null;

  const { data: bookData, isError: bookError } = trpc.books.getByOrderId.useQuery(
    { orderId: orderId! },
    { enabled: !!orderId && !navState?.totalPages },
  );
  const { data: order, isError: orderError } = trpc.orders.getById.useQuery(
    { id: orderId! },
    { enabled: !!orderId && !navState?.deliveryInfo },
  );

  const productId = bookData?.product?.id ?? "hardcover-21x21";
  const bookModel = productModels[productId] ?? productModels["hardcover-21x21"];
  const totalDuration = bookModel?.meta?.totalDuration ?? 10;

  const totalPages    = navState?.totalPages    ?? (bookData?.pages?.length ?? 0);
  const deliveryInfo  = navState?.deliveryInfo  ?? (order?.shipTo as any) ?? null;

  const estimatedDelivery = (() => {
    const d = new Date();
    d.setDate(d.getDate() + totalDuration);
    return d.toLocaleDateString(undefined, { month: "long", day: "numeric" });
  })();

  if (bookError || orderError) return <NotFoundPage />;

  const isLoading = !navState?.isSent && !order;

  const backUrl = getPrintFlowBackUrl({
    clientId: order?.clientId,
    albumId,
    fallback: "/albums",
  });

  return (
    <PrintBookSummaryView
      orderId={orderId!}
      albumId={albumId}
      backUrl={backUrl}
      totalPages={totalPages}
      deliveryInfo={deliveryInfo}
      estimatedDelivery={estimatedDelivery}
      isLoading={isLoading}
      onDone={() => navigate("/orders")}
    />
  );
};
