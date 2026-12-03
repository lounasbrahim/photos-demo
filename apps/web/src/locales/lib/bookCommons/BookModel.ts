import { produce } from "immer";
import type {
  Book,
  GenericBookPage,
  BookPagePhoto,
  CropInfo,
  Maybe,
  PhotoForRender,
  Product,
} from "./types";
import { cropPhoto, cropImage } from "./cropPhoto";
import { layoutById } from "./layouts";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const buildPhoto = (
  photo: { id: string; metadata: { width: number; height: number } },
  aspectRatio: number,
): Maybe<BookPagePhoto> => ({
  photoId: photo.id,
  cropInfo: cropPhoto(photo, aspectRatio),
});

const newPage = (
  layouts: ReturnType<typeof layoutById>,
  layoutId: string,
  init: { photos?: Array<{ id: string; metadata: { width: number; height: number } }>; texts?: string[]; colors?: string[] } = {},
): GenericBookPage => {
  const layout = layouts[layoutId] ?? {};

  return {
    layout: { id: layoutId },
    photos:
      init.photos?.map((photo, photoIndex) => {
        const photoDesc = layout.photos?.[photoIndex];
        if (!photoDesc) return null;
        const aspectRatio = photoDesc.width / photoDesc.height;
        return buildPhoto(photo, aspectRatio);
      }) ?? [],
    texts: init.texts ?? null,
    colors: init.colors ?? null,
    backgrounds: null,
    coverTemplateId: null,
    backgroundTexture: null,
    fontFamily: null,
    fontSize: null,
    textColor: null,
    fontWeight: null,
    fontStyle: null,
    textShadow: null,
    textOverlayColor: null,
    textOverlayPadding: null,
    textOverlayOpacity: null,
    textOverlayWidth: null,
  };
};

// ─── BookModel ────────────────────────────────────────────────────────────────

export class BookModel {
  private layouts: ReturnType<typeof layoutById>;

  constructor(public readonly product: Product) {
    this.layouts = layoutById(product.id);
  }

  getLayoutDescription(layoutId: string) {
    return this.layouts[layoutId] ?? {};
  }

  getPagePhotoAspectRatio(page: GenericBookPage, photoIndex: number): number {
    const layout = this.layouts[page.layout.id];
    const photoDesc = layout?.photos?.[photoIndex];
    if (!photoDesc) return 1;
    return photoDesc.width / photoDesc.height;
  }

  cropPhoto(
    metadata: { width: number; height: number },
    aspectRatio: number,
  ): CropInfo {
    return cropImage(metadata.width, metadata.height, aspectRatio);
  }

  isPhotoAcceptable(
    photo: PhotoForRender,
    cropInfo: CropInfo,
    pageWidthFraction: number,
    _pageType: string,
  ): boolean {
    const { width, height } = photo.metadata;
    if (!width || !height) return false;

    // Minimum resolution: enough DPI for print quality at 300 DPI
    // 21cm ≈ 826px at 100DPI — use a loose minimum
    const MIN_DIM = 800;
    const shortSide = Math.min(width, height);
    return shortSide >= MIN_DIM;
  }

  // ─── fromServer: convert DB book rows → Book object ───────────────────────

  fromServer(bookData: {
    pages: Array<{
      pageType: "FRONT_COVER" | "CONTENT" | "BACK_COVER";
      pageIndex: number;
      layoutId: string;
      photos: Maybe<BookPagePhoto>[];
      texts: string[];
      colors: string[];
      backgrounds: string[];
      coverTemplateId: string | null;
      backgroundTexture: string | null;
      fontFamily: string | null;
      fontSize: string | null;
      textColor: string | null;
      fontWeight: string | null;
      fontStyle: string | null;
      textShadow: string | null;
      textOverlayColor: string | null;
      textOverlayPadding: string | null;
      textOverlayOpacity: string | null;
      textOverlayWidth: string | null;
    }>;
  }): Book {
    const frontPage = bookData.pages.find((p) => p.pageType === "FRONT_COVER");
    const backPage = bookData.pages.find((p) => p.pageType === "BACK_COVER");
    const contentPages = bookData.pages
      .filter((p) => p.pageType === "CONTENT")
      .sort((a, b) => a.pageIndex - b.pageIndex);

    const toGenericPage = (p: typeof bookData["pages"][0]): GenericBookPage => ({
      layout: { id: p.layoutId },
      photos: (p.photos ?? []) as Maybe<BookPagePhoto>[],
      texts: p.texts ?? null,
      colors: p.colors ?? null,
      backgrounds: p.backgrounds ?? null,
      coverTemplateId: p.coverTemplateId ?? null,
      backgroundTexture: p.backgroundTexture ?? null,
      fontFamily: p.fontFamily ?? null,
      fontSize: p.fontSize ?? null,
      textColor: p.textColor ?? null,
      fontWeight: p.fontWeight ?? null,
      fontStyle: p.fontStyle ?? null,
      textShadow: p.textShadow ?? null,
      textOverlayColor: p.textOverlayColor ?? null,
      textOverlayPadding: p.textOverlayPadding ?? null,
      textOverlayOpacity: p.textOverlayOpacity ?? null,
      textOverlayWidth: p.textOverlayWidth ?? null,
    });

    return {
      frontCoverPage: frontPage
        ? toGenericPage(frontPage)
        : newPage(this.layouts, this.product.front?.defaultLayout ?? "emptyCover"),
      pages: contentPages.map(toGenericPage),
      backCoverPage: backPage
        ? toGenericPage(backPage)
        : newPage(this.layouts, this.product.back?.defaultLayout ?? "emptyCover"),
    };
  }

  // ─── Meta for summary page ────────────────────────────────────────────────

  get meta() {
    return {
      formatLabel: this.product.formatLabel ?? "21×21 cm",
      formatTKey: "print:book_formats.21x21",
      coverTypeTKey: "print:book_cover_types.hardcover",
      paperTypeTKey: "print:book_paper_types.glossy",
      totalDuration: 10,
      manufacturingDuration: 5,
    };
  }
}
