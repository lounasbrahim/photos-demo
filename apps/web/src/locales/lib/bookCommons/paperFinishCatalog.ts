import glossyPreview from "@/assets/book-paper-glossy.jpg";
import mattePreview from "@/assets/book-paper-matte.jpg";

export type PaperFinish = "matte" | "glossy";

export type PaperFinishCatalogEntry = {
  id: PaperFinish;
  nameTKey: string;
  nameFallback: string;
  descriptionTKey: string;
  descriptionFallback: string;
  /** Display-only delta added to the base price. 0 = included / no extra charge. */
  priceDeltaDA: number;
  previewImage: string;
};

export const DEFAULT_PAPER_FINISH: PaperFinish = "glossy";

export const PAPER_FINISH_CATALOG: Record<PaperFinish, PaperFinishCatalogEntry> = {
  glossy: {
    id: "glossy",
    nameTKey: "print:book_paper_finish.glossy_name",
    nameFallback: "Glossy",
    descriptionTKey: "print:book_paper_finish.glossy_desc",
    descriptionFallback: "Glossy finish with deep contrast and vibrant colours.",
    priceDeltaDA: 0,
    previewImage: glossyPreview,
  },
  matte: {
    id: "matte",
    nameTKey: "print:book_paper_finish.matte_name",
    nameFallback: "Matte",
    descriptionTKey: "print:book_paper_finish.matte_desc",
    descriptionFallback: "Matte finish with no reflections.",
    priceDeltaDA: 0,
    previewImage: mattePreview,
  },
};

export const getPaperFinishEntry = (finish: PaperFinish): PaperFinishCatalogEntry =>
  PAPER_FINISH_CATALOG[finish] ?? PAPER_FINISH_CATALOG[DEFAULT_PAPER_FINISH];
