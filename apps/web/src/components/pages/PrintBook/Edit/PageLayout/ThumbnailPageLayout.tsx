import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { classNames } from "@hubside/ui";
import type { PhotoDescription, PhotoFrameDescription, TextDescription } from "@/locales/lib/bookCommons";
import { layoutById, cropPhoto, getBackgroundTexture, resolveCoverFontCss, resolveTextOverlayBackground, resolveTextOverlayPadding, resolveTextOverlayWidth, DEFAULT_TEXT_OVERLAY_PADDING, DEFAULT_COVER_LAYOUT_COLORS, DEFAULT_COVER_LAYOUT_TEXTURES, DEFAULT_COVER_LAYOUT_FONT, lightenColor } from "@/locales/lib/bookCommons";
import type { CropInfo } from "@/locales/lib/bookCommons";
// Straight from ./BookContext, not the ../Context barrel — see
// BookCoverThumb.tsx's own identical comment: this component (used both
// inside the live editor and standalone for read-only cover thumbnails at
// checkout) only ever needs useBookContext, but the barrel also re-exports
// BookEditorContext/BookManagerContext, pulling in @dnd-kit + xstate for
// any consumer that imports through it — including the checkout-only case
// where none of that is ever used.
import { useBookContext } from "../Context/BookContext";
import { useBookPageContext } from "../Layout/PageContext";
import { getPhotoSlotPosition, getTextSlotPosition, getTextOverlayPosition, clampSlotOutOfSpine } from "./PageLayout.helpers";
import { CroppedPhotoInBook } from "../CroppedPhotoInBook";
import { pageIndexToPageType } from "./pageIndexToPageType";
import defaultPhoto from "@/assets/image defualt /melanie-rosillo-galvan-r1k3KJTV9yM-unsplash.jpg";
import styles from "./Thumbnail/ThumbnailPageLayout.module.css";

type Props = { recropToDefault?: boolean; className?: string };

export const ThumbnailPageLayout = ({ recropToDefault = false, className }: Props) => {
  const { t } = useTranslation(["print"]);
  const { bookModel, photosById } = useBookContext();
  const { page, pageIndex } = useBookPageContext();
  const layouts = layoutById(bookModel.product.id);
  const layout = layouts[page.layout.id];

  if (!layout) return null;

  const pageType = pageIndexToPageType(pageIndex);
  const canvasDescription = (bookModel.product as any)[pageType];
  if (!canvasDescription) return null;

  const canvasSize = canvasDescription.size;
  // Same rule as the live canvas (EditorPageLayout): an explicit Background >
  // Couleur pick wins; otherwise fall back to *this* candidate layout's own
  // default. In the layout-picker grid, each cell overrides only
  // `layout.id` (see BookSidebar's renderCell) — keying the fallback off
  // `page.layout.id` here is what makes every thumbnail show its own
  // distinct default colour instead of whichever colour the real page
  // currently has.
  const backgroundColor = page.colors?.[0] ?? DEFAULT_COVER_LAYOUT_COLORS[page.layout.id] ?? "transparent";
  const fontFamily = resolveCoverFontCss(page.fontFamily ?? DEFAULT_COVER_LAYOUT_FONT[page.layout.id]?.fontFamily ?? null);
  const isCenterOverlay = page.layout.id === "coverPhotoCenterText";
  const overlayBackground = isCenterOverlay || page.textOverlayColor
    ? resolveTextOverlayBackground(page.textOverlayColor, page.textOverlayOpacity)
    : "transparent";
  const overlayPadding = page.textOverlayPadding
    ? resolveTextOverlayPadding(page.textOverlayPadding)
    : isCenterOverlay
      ? DEFAULT_TEXT_OVERLAY_PADDING
      : 0;

  // Covers get a spine strip along their bound edge, like a real book cover
  // — front cover: left edge; back cover: right edge (mirrors EditorPageLayout).
  const isFrontCover = pageIndex === "frontCover";
  const isBackCover = pageIndex === "backCover";
  const isCover = isFrontCover || isBackCover;

  // Same fallback rule as colour (see EditorPageLayout): each thumbnail
  // shows *this* candidate layout's own default texture when no explicit
  // pick exists, keyed off page.layout.id (the per-cell override) — front
  // cover only, the back cover never gets a decorative-pattern default.
  const backgroundTexture = getBackgroundTexture(
    page.backgroundTexture
      ?? (isFrontCover ? DEFAULT_COVER_LAYOUT_TEXTURES[page.layout.id] : null)
      ?? null,
  );

  // Same rule as EditorPageLayout: "coverPhotoCaption" marks the seam below
  // its photo, "coverTitleTop" mirrors it and marks the seam above its
  // photo — keyed off this cell's own candidate layout, not the real page's.
  const captionDividerPct =
    page.layout.id === "coverPhotoCaption" && layout.photos?.[0]
      ? ((layout.photos[0].top + layout.photos[0].height) / canvasSize.height) * 100
      : page.layout.id === "coverTitleTop" && layout.photos?.[0]
        ? (layout.photos[0].top / canvasSize.height) * 100
        : null;
  const captionDividerColor = backgroundColor !== "transparent" ? lightenColor(backgroundColor) : null;
  const spineWidth = bookModel.product.spine?.width;
  const spinePct = spineWidth && (isFrontCover || isBackCover) ? (spineWidth / canvasSize.width) * 100 : null;

  // Stripped, no "Mon titre" fallback baked in — content pages render an
  // empty slot as styles.textBars (two plain wireframe bars, matching
  // PrintBookText's old emptyBarsHtml) instead of substitute copy, so this
  // needs the real emptiness (an empty string) rather than always getting
  // something displayable back. Covers still show the "Mon titre" sample
  // text instead of bars (plainTextOrDefault below) — see isCover's own
  // branch further down. "Mon titre" itself is treated the same as empty
  // either way, for the same reason as PrintBookText's own isEmpty — books
  // saved before this default-fill was removed may still have that generic
  // sample stored as a real value.
  const plainText = (raw: string | null | undefined) => {
    const stripped = (raw ?? "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<p>(.*?)<\/p>/gs, "$1 ")
      .replace(/<[^>]+>/g, "")
      .trim();
    return stripped === "Mon titre" ? "" : stripped;
  };
  const plainTextOrDefault = (raw: string | null | undefined) =>
    plainText(raw) || t("print:book_editor.default_title", "Mon titre");

  return (
    <div className={classNames(styles.layout, className)} style={{ backgroundColor }}>
      {backgroundTexture && (
        <div
          className={styles.backgroundTexture}
          style={{ backgroundImage: `url(${backgroundTexture.src})` }}
          aria-hidden="true"
        />
      )}
      {captionDividerPct != null && captionDividerColor && (
        <div
          className={styles.captionDivider}
          style={{ top: `${captionDividerPct}%`, background: captionDividerColor }}
          aria-hidden="true"
        />
      )}
      {layout.photoFrames?.map((frameDesc: PhotoFrameDescription, frameIndex: number) => {
        const rawFramePosition = getPhotoSlotPosition(frameDesc, canvasSize);
        const framePosition =
          spineWidth && (isFrontCover || isBackCover)
            ? {
                ...rawFramePosition,
                ...clampSlotOutOfSpine(rawFramePosition, {
                  spineWidth,
                  canvasWidth: canvasSize.width,
                  edge: isFrontCover ? "left" : "right",
                }),
              }
            : rawFramePosition;
        return (
          <div
            key={frameIndex}
            className={styles.photoFrame}
            style={{ ...framePosition, background: frameDesc.color ?? "#ede2e2" }}
            aria-hidden="true"
          />
        );
      })}
      {layout.photos?.map((photoDesc: PhotoDescription, photoIndex: number) => {
        const pagePhoto = page.photos?.[photoIndex];
        const rawPhotoPosition = getPhotoSlotPosition(photoDesc, canvasSize);
        // Keep photos off the spine strip, like a real book cover.
        const photoPosition =
          spineWidth && (isFrontCover || isBackCover)
            ? {
                ...rawPhotoPosition,
                ...clampSlotOutOfSpine(rawPhotoPosition, {
                  spineWidth,
                  canvasWidth: canvasSize.width,
                  edge: isFrontCover ? "left" : "right",
                }),
              }
            : rawPhotoPosition;

        if (!pagePhoto?.photoId || !pagePhoto.cropInfo) {
          return (
            <div
              key={photoIndex}
              className={classNames(
                styles.slot,
                isCover ? styles.placeholder : styles.placeholder_page,
                photoDesc.mask === "circle" && styles.mask_circle,
                photoDesc.mask === "heart" && styles.mask_heart,
                photoDesc.mask === "rounded" && styles.mask_rounded,
              )}
              style={photoPosition}
            >
              {isCover && <img src={defaultPhoto} alt="" className={styles.defaultPhoto} />}
            </div>
          );
        }

        const photo = photosById[pagePhoto.photoId];
        if (!photo) {
          return (
            <div
              key={photoIndex}
              className={classNames(
                styles.slot,
                isCover ? styles.placeholder : styles.placeholder_page,
                photoDesc.mask === "circle" && styles.mask_circle,
                photoDesc.mask === "heart" && styles.mask_heart,
                photoDesc.mask === "rounded" && styles.mask_rounded,
              )}
              style={photoPosition}
            >
              {isCover && <img src={defaultPhoto} alt="" className={styles.defaultPhoto} />}
            </div>
          );
        }

        const defaultRatio = photoDesc.width / photoDesc.height;
        const cropInfo: CropInfo = recropToDefault && photo.metadata.width && photo.metadata.height
          ? cropPhoto(photo, defaultRatio)
          : (pagePhoto.cropInfo as CropInfo);

        return (
          <div
            key={photoIndex}
            className={classNames(
              styles.slot,
              photoDesc.mask === "circle" && styles.mask_circle,
              photoDesc.mask === "heart" && styles.mask_heart,
              photoDesc.mask === "rounded" && styles.mask_rounded,
            )}
            style={photoPosition}
          >
            <CroppedPhotoInBook
              photoId={pagePhoto.photoId}
              cropInfo={cropInfo}
              filter={(pagePhoto as any).filter}
              size="thumb"
              naturalWidth={photo.metadata.width}
              naturalHeight={photo.metadata.height}
              cardRatio={defaultRatio}
            />
          </div>
        );
      })}
      {layout.texts?.map((_textDesc: TextDescription, textIndex: number) => {
        const textPosition = getTextSlotPosition(_textDesc, canvasSize);
        // Same best-effort cap as EditorPageLayout.tsx's own — see its
        // comment for why "combined span of every photo on the page"
        // (leftmost edge to rightmost edge, not just the widest single
        // photo — a multi-photo grid's caption normally spans the whole
        // grid) is a heuristic stand-in, not a real pairing, and why this
        // can narrow a few layouts' deliberately-wide caption bands below
        // their own authored width.
        const photosWidthPercent = layout.photos?.length
          ? ((Math.max(...layout.photos.map((p) => p.left + p.width))
              - Math.min(...layout.photos.map((p) => p.left))) / canvasSize.width) * 100
          : null;
        const rawTextWidthPercent = parseFloat(textPosition.width);
        const textWidthPercent = photosWidthPercent != null
          ? Math.min(rawTextWidthPercent, photosWidthPercent)
          : rawTextWidthPercent;
        const overlayWidthPercent = resolveTextOverlayWidth(page.textOverlayWidth, isCenterOverlay ? 100 : textWidthPercent);
        const rawOverlayPosition = getTextOverlayPosition(textPosition, overlayWidthPercent);
        // Keep the text overlay off the spine strip too.
        const overlayPosition =
          spineWidth && (isFrontCover || isBackCover)
            ? {
                ...rawOverlayPosition,
                ...clampSlotOutOfSpine(rawOverlayPosition, {
                  spineWidth,
                  canvasWidth: canvasSize.width,
                  edge: isFrontCover ? "left" : "right",
                }),
              }
            : rawOverlayPosition;
        const finalOverlayWidth = parseFloat(overlayPosition.width);
        const textContentWidthPercent = finalOverlayWidth > 0
          ? Math.min(100, (textWidthPercent / finalOverlayWidth) * 100)
          : 100;
        const isTextEmpty = !plainText(page.texts?.[textIndex]);
        return (
          <div
            key={textIndex}
            className={classNames(styles.text, isCenterOverlay ? styles.text_centerOverlay : styles.text_overlay)}
            style={{
              ...overlayPosition,
              ...(fontFamily ? { fontFamily } : {}),
              "--overlay-bg": overlayBackground,
              "--overlay-padding": `${overlayPadding}cqw`,
              // Same per-style size as the real book (PrintBookText.module.css):
              // "lg" 3.865cqw, "md" 2.32cqw — a flat size made thumbnail text
              // wrap to extra lines it never takes in the actual book.
              "--thumb-font-size": _textDesc.fontStyle === "lg" ? "3.865cqw" : "2.32cqw",
              // Caps the text/bars at the layout's own natural text width
              // regardless of how wide the background box is dragged — same
              // fix as EditorPageLayout.tsx's own (previously
              // centerOverlay-only) --text-content-width.
              "--text-content-width": `${textContentWidthPercent}%`,
            } as CSSProperties}
          >
            {isTextEmpty && !isCover ? (
              <div className={styles.textBars} aria-hidden="true">
                <div className={classNames(styles.textBar, styles.textBar_full)} />
                <div className={classNames(styles.textBar, styles.textBar_short)} />
              </div>
            ) : (
              <div className={styles.textPlaceholder}>{plainTextOrDefault(page.texts?.[textIndex])}</div>
            )}
          </div>
        );
      })}
      {spinePct != null && (
        <div
          className={styles.spine}
          style={{
            ...(isFrontCover ? { left: 0 } : { right: 0 }),
            width: `${spinePct}%`,
            background: backgroundColor,
            // Fold shadow always faces inward, toward the rest of the cover.
            boxShadow: isFrontCover
              ? "inset -2px 0 3px rgba(0, 0, 0, 0.08)"
              : "inset 2px 0 3px rgba(0, 0, 0, 0.08)",
          }}
          aria-hidden="true"
        />
      )}
    </div>
  );
};
