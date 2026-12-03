import formatCarreImage from "@/assets/format carré.png";
import formatPortraitImage from "@/assets/format portrait.png";

export type BookProductCatalogMeta = {
  shortName: string;
  sizeLabel: string;
  priceDA: number;
  binding: string;
  /** CSS aspect-ratio value for format preview thumbnail */
  aspectRatio: string;
  /** Preview photo shown on the format picker card (client-only asset, never sent by the API) */
  previewImage?: string;
  badge?: string;
};

/** Display metadata for book products (DB specs.catalog is the source of truth). */
export type BookProductCatalogEntry = BookProductCatalogMeta & {
  pages: number;
};

const FALLBACK_CATALOG: Record<string, BookProductCatalogEntry> = {
  "hardcover-21x21": {
    shortName: "Carré",
    sizeLabel: "21×21 cm",
    pages: 24,
    priceDA: 2900,
    binding: "Couverture rigide",
    aspectRatio: "1 / 1",
    previewImage: formatCarreImage,
    badge: "Populaire",
  },
  "hardcover-21x27": {
    shortName: "Portrait",
    sizeLabel: "21×27 cm",
    pages: 24,
    priceDA: 3200,
    binding: "Couverture rigide",
    aspectRatio: "213 / 270",
    previewImage: formatPortraitImage,
  },
  "softcover-21x21": {
    shortName: "Carré",
    sizeLabel: "21×21 cm",
    pages: 24,
    priceDA: 2200,
    binding: "Couverture souple",
    aspectRatio: "1 / 1",
    // TODO: swap for a dedicated softcover product photo once available.
    previewImage: formatCarreImage,
  },
  "softcover-21x27": {
    shortName: "Portrait",
    sizeLabel: "21×27 cm",
    pages: 24,
    priceDA: 2500,
    binding: "Couverture souple",
    aspectRatio: "213 / 270",
    // TODO: swap for a dedicated softcover product photo once available.
    previewImage: formatPortraitImage,
  },
};

/** Product ids with a working editor + renderer implementation. */
export const IMPLEMENTED_BOOK_PRODUCT_IDS = Object.keys(FALLBACK_CATALOG);

/** Price per content page beyond the catalog's base page count. */
export const EXTRA_PAGE_PRICE_DA = 80;

type ApiBookProduct = {
  id: string;
  specs: {
    minPages?: number;
    maxPages?: number;
    pages?: { width: number; height: number };
    catalog?: BookProductCatalogMeta;
  };
};

export const getBookCatalogEntry = (
  productId: string,
): BookProductCatalogEntry | undefined => FALLBACK_CATALOG[productId];

export const catalogFromBookProduct = (
  product: ApiBookProduct,
): BookProductCatalogEntry | null => {
  const fallback = getBookCatalogEntry(product.id);
  const catalog = product.specs.catalog;
  const pages =
    product.specs.minPages ??
    product.specs.maxPages ??
    fallback?.pages ??
    24;

  if (catalog) {
    return { ...catalog, pages, previewImage: fallback?.previewImage };
  }

  if (!fallback) return null;

  const pageSize = product.specs.pages;
  const sizeLabel =
    pageSize != null
      ? `${Math.round(pageSize.width / 10)}×${Math.round(pageSize.height / 10)} cm`
      : fallback.sizeLabel;

  return {
    ...fallback,
    sizeLabel,
    pages,
  };
};

export const isImplementedBookProduct = (productId: string) =>
  IMPLEMENTED_BOOK_PRODUCT_IDS.includes(productId);

export type Binding = "rigide" | "souple";
export type Shape = "carre" | "portrait";

/** Binding is encoded in the product id prefix (hardcover-* vs softcover-*). */
export const bindingOf = (productId: string): Binding =>
  productId.startsWith("softcover-") ? "souple" : "rigide";

/** Shape is encoded in the product id suffix (*-21x21 vs *-21x27). */
export const shapeOf = (productId: string): Shape =>
  productId.endsWith("21x21") ? "carre" : "portrait";

/** Same shape, other binding — the only axis ProductEditDialog lets an
 * existing book change (shape/format is locked once pages exist, see
 * BooksService.setProduct on the server). */
export const siblingProductId = (productId: string, binding: Binding): string =>
  `${binding === "rigide" ? "hardcover" : "softcover"}-${productId.slice(productId.indexOf("-") + 1)}`;
