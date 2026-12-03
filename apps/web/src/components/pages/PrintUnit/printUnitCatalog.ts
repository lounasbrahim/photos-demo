export type PrintCatalogMeta = {
  shortName: string;
  sizeLabel: string;
  priceDA: number;
  binding: string;
  aspectRatio: string;
  badge?: string;
  widthMm?: number;
  heightMm?: number;
};

type ApiPrintProduct = {
  id: string;
  type: string;
  active: boolean;
  specs: { catalog?: PrintCatalogMeta };
};

/** PHOTO_PRINT products, sorted by print surface area (smallest first) so
 * the picker's card order stays stable regardless of DB insertion order —
 * matches how the reference format picker lists small-to-large. */
export function listPrintProducts(products: ApiPrintProduct[] | undefined) {
  return (products ?? [])
    .filter((p) => p.type === "PHOTO_PRINT" && p.active)
    .filter((p) => p.specs.catalog?.widthMm && p.specs.catalog?.heightMm)
    .sort((a, b) => {
      const areaA = a.specs.catalog!.widthMm! * a.specs.catalog!.heightMm!;
      const areaB = b.specs.catalog!.widthMm! * b.specs.catalog!.heightMm!;
      return areaA - areaB;
    });
}
