import { trpc } from "@/locales/lib/trpc";
import { PRINT_WIDTH_MM, PRINT_HEIGHT_MM, UNIT_PRINT_PRODUCT_ID } from "../PrintUnit.const";

/**
 * Resolves the actual chosen print product for an order (via its own
 * productId, set at creation by PrintUnitProductPicker) and exposes the
 * dimensions/price every step of the flow needs — Select (min resolution),
 * Check (crop aspect ratio), Delivery (resolution warning + summary rows).
 * Falls back to the 10×15 defaults while the order/product queries are
 * still loading, or if productId is somehow missing, so every caller
 * always gets a usable value instead of having to null-check separately.
 */
export function usePrintUnitProduct(orderId: string | undefined) {
  const { data: order, isLoading: orderLoading } = trpc.orders.getById.useQuery(
    { id: orderId! },
    { enabled: !!orderId },
  );
  const productId = order?.productId ?? UNIT_PRINT_PRODUCT_ID;
  const { data: product, isLoading: productLoading } = trpc.products.getById.useQuery(
    { id: productId },
    { enabled: !!productId },
  );

  const catalog = product?.specs?.catalog;
  const widthMm = catalog?.widthMm ?? PRINT_WIDTH_MM;
  const heightMm = catalog?.heightMm ?? PRINT_HEIGHT_MM;

  return {
    productId,
    product,
    isLoading: (!!orderId && orderLoading) || productLoading,
    widthMm,
    heightMm,
    aspectRatio: widthMm / heightMm,
    sizeLabel: catalog?.sizeLabel ?? "10×15 cm",
    priceDA: catalog?.priceDA ?? 15,
    // "Recto-Verso" (see the seed's own photoPrintProducts) or "—" for
    // every regular single-sided format.
    isRectoVerso: catalog?.binding === "Recto-Verso",
    isSquare: widthMm === heightMm,
  };
}
