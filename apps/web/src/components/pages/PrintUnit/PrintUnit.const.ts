export const PREFIX = "unitPrint";
export const SELECTED_PHOTOS_KEY = "selectedPhotos";
export const CURATED_PHOTOS_KEY = "curatedPhotos";
export const CROP_SETTINGS_KEY = "cropSettings";
export const DELIVERY_KEY = "delivery";
/** Per-item quantity + Recto-Verso caption text, keyed by photoId — see
 * PrintUnitEditorPage/useEditorItemsMeta. */
export const EDITOR_META_KEY = "editorMeta";

/** Minimum resolution required for a photo to be eligible for printing, at
 * the default 10×15 format — kept as a fallback for use before a product's
 * actual dimensions have loaded. Prefer PrintUnit.utils.ts's
 * minPixelsForPrint(widthMm, heightMm) once the chosen product is known,
 * since a larger enlargement needs more pixels to stay sharp. */
export const PHOTO_MIN_LONG = 1200;
export const PHOTO_MIN_SHORT = 800;

/** Minimum number of photos required to start a print order. */
export const MIN_PHOTOS = 1;

/** Default print format — 10 cm × 15 cm, portrait. Fallback only, used
 * before a product's actual specs.catalog dimensions have loaded — prefer
 * usePrintUnitProduct()'s widthMm/heightMm/aspectRatio once available. */
export const PRINT_ASPECT_RATIO = 10 / 15; // width / height
export const PRINT_WIDTH_MM = 100;
export const PRINT_HEIGHT_MM = 150;

/** The polaroid caption band's share of the mat's own height — always
 * this, regardless of borderWidthMm (which only ever drives the left/
 * right/top side, "polaroid_border" only — plain "polaroid" has none).
 * Shared between PrintUnitEditorPage.tsx's own render geometry and
 * PrintUnit.utils.ts's computeCropWindowRatio, which both have to agree
 * on the exact same mat proportions or a saved crop renders differently
 * in the crop dialog than on the actual card. */
export const POLAROID_PAD_BOTTOM = 22;

/** Default/fallback product id for unit prints — used when landing on the
 * flow without going through PrintUnitProductPicker first (e.g. an old
 * bookmarked link straight to /print/unit/select). */
export const UNIT_PRINT_PRODUCT_ID = "photo-print-10x15";

/** Estimated manufacturing + shipping duration (days). */
export const MANUFACTURING_DURATION = 3;
export const TOTAL_DURATION = 6;
