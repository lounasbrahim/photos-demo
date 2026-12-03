// ─── Core types (ported from photos-commons) ─────────────────────────────────

export type CropInfo = {
  top: number;
  left: number;
  width: number;
  height: number;
  rotation?: number;
  /** Horizontal mirror, set from BookEditorCropDialog's own flip button —
   * undefined and false both mean "not flipped", same convention as
   * PrintUnit's own PrintCropInfo. */
  flipped?: boolean;
};

export type Maybe<T> = T | null;

export type BookPagePhoto = {
  photoId: string;
  cropInfo?: CropInfo;
  /** CSS filter class name applied at render time (e.g. "filterAden") */
  filter?: string;
} | null;

export type GenericLayout = { id: string };

export type GenericBookPage = {
  layout: GenericLayout;
  photos: Maybe<BookPagePhoto>[];
  texts: string[] | null;
  colors: string[] | null;
  backgrounds: string[] | null;
  coverTemplateId: string | null;
  /** Decorative full-bleed texture image drawn over `colors[0]` (any page). */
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
};

export type Book = {
  frontCoverPage: GenericBookPage;
  pages: GenericBookPage[];
  backCoverPage: GenericBookPage;
};

// ─── Photo type for rendering ─────────────────────────────────────────────────

export type PhotoForRender = {
  id: string;
  filename: string | null;
  filesize?: number | null;
  contentHash?: string | null;
  width: number | null;
  height: number | null;
  /** ISO timestamp the photo was taken/created, used for date sorting */
  createdAt?: string | null;
  /** Pre-fetched or lazily loaded preview URL */
  previewUrl?: string;
  /** Pre-fetched or lazily loaded full-size URL */
  fullsizeUrl?: string;
  /** Pre-fetched or lazily loaded thumbnail URL */
  thumbnailUrl?: string;
  /** Alias for cropPhoto/isPhotoAcceptable utilities that need {width,height} */
  metadata: { width: number; height: number };
};

export type BookEditorPhotosForRenderById = Record<string, PhotoForRender>;

// ─── Product types ─────────────────────────────────────────────────────────────

export type Size = { width: number; height: number };
export type Color = string;

export type Cover = {
  size: Size;
  printable: boolean;
  background: Color;
  possibleLayouts: readonly string[];
  defaultLayout: string;
};

export type Pages = {
  size: Size;
  possibleLayouts: readonly string[];
  defaultLayout: string;
};

export type Product = {
  readonly id: string;
  readonly type: string;
  readonly cost: number;
  /** Human-readable format label shown at checkout (e.g. "21×27 cm"). */
  readonly formatLabel?: string;
  readonly minPages: number;
  readonly maxPages?: number;
  readonly spine?: Size;
  readonly front?: Cover;
  readonly back?: Cover;
  readonly pages?: Pages;
  readonly offsets?: { before: number; after: number };
  readonly margins?: { top: number; right: number; bottom: number; left: number };
};

// ─── Layout types ──────────────────────────────────────────────────────────────

export type PhotoDescription = {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly mask?: "circle" | "square" | "heart" | "rounded";
};

export type TextDescription = {
  readonly topCenter: number;
  readonly left: number;
  readonly width: number;
  readonly maxLines: number;
  readonly fontStyle: "lg" | "md";
};

/** A solid-colour mat/card rendered behind a photo — e.g. a Polaroid-style
 * white border that stays white regardless of the page's own background
 * colour (unlike a plain margin, which just reveals the page background). */
export type PhotoFrameDescription = {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly color?: string;
};

export type LayoutDescription = {
  readonly photos?: readonly PhotoDescription[];
  readonly texts?: readonly TextDescription[];
  readonly photoFrames?: readonly PhotoFrameDescription[];
};
