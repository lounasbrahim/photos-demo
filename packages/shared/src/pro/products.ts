/** Product types a pro can create on behalf of a client. */
export type ProProductType = "BOOK" | "PHOTO_PRINT";

export type ProCreatableProduct = {
  productId: string;
  type: ProProductType;
  /** i18n key under the `pro` namespace */
  labelKey: string;
  descriptionKey: string;
  implemented: boolean;
};

/**
 * Registry of products pros can create for clients.
 * Add new entries here when a product flow is ready — the UI and API both use this list.
 */
export const PRO_CREATABLE_PRODUCTS: ProCreatableProduct[] = [
  {
    productId: "hardcover-21x21",
    type: "BOOK",
    labelKey: "product_book",
    descriptionKey: "product_book_desc",
    implemented: true,
  },
  {
    productId: "photo-print-10x15",
    type: "PHOTO_PRINT",
    labelKey: "product_prints",
    descriptionKey: "product_prints_desc",
    implemented: true,
  },
];

export function getProProjectEditPath(
  orderId: string,
  productType: ProProductType,
  albumId?: string | null,
): string {
  const qs = albumId ? `?albumId=${albumId}` : "";
  switch (productType) {
    case "BOOK":
      return `/print/${orderId}/book/edit${qs}`;
    case "PHOTO_PRINT":
      return `/print/${orderId}/unit/select${qs}`;
    default:
      return `/orders/${orderId}`;
  }
}

export function isProCreatableProductType(type: string): type is ProProductType {
  return type === "BOOK" || type === "PHOTO_PRINT";
}
