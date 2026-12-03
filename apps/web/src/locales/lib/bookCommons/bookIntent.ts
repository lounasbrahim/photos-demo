const PREFERRED_PRODUCT_KEY = "preferredBookProductId";

export const BOOK_PRODUCT_IDS = {
  square: "hardcover-21x21",
  portrait: "hardcover-21x27",
} as const;

export const readBookProductIdFromSearch = (
  params: URLSearchParams,
): string | null =>
  params.get("bookProductId") ?? params.get("productId");

export const persistPreferredBookProductId = (productId: string) => {
  sessionStorage.setItem(PREFERRED_PRODUCT_KEY, productId);
};

export const getPreferredBookProductId = (): string | null =>
  sessionStorage.getItem(PREFERRED_PRODUCT_KEY);

export const buildPrintBookUrl = (
  albumId?: string | null,
  productId?: string | null,
): string => {
  const params = new URLSearchParams();
  if (albumId) params.set("albumId", albumId);
  const resolved = productId ?? getPreferredBookProductId();
  if (resolved) params.set("productId", resolved);
  const query = params.toString();
  return query ? `/print/book?${query}` : "/print/book";
};

export const buildLoginUrl = (options?: {
  bookProductId?: string;
  redirect?: string;
}): string => {
  const params = new URLSearchParams();
  if (options?.bookProductId) {
    params.set("bookProductId", options.bookProductId);
  }
  if (options?.redirect) {
    params.set("redirect", options.redirect);
  }
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
};

export const resolvePostLoginPath = (
  searchParams: URLSearchParams,
): string => {
  const redirect = searchParams.get("redirect");
  if (redirect?.startsWith("/") && !redirect.startsWith("//")) {
    return redirect;
  }
  return "/home";
};

export const captureBookIntentFromSearch = (searchParams: URLSearchParams) => {
  const bookProductId = readBookProductIdFromSearch(searchParams);
  if (bookProductId) {
    persistPreferredBookProductId(bookProductId);
  }
};
