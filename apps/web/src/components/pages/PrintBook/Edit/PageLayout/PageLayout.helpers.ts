import type { GenericBookPage, PhotoDescription, TextDescription } from "@/locales/lib/bookCommons";
import { resolveCoverFontCss, DEFAULT_COVER_LAYOUT_FONT, DEFAULT_COVER_LAYOUT_COLORS } from "@/locales/lib/bookCommons";

type Size = { width: number; height: number };

export const getPhotoSlotPosition = (
  photoDesc: PhotoDescription,
  size: Size,
  productId = "2",
) => ({
  left:
    productId === "2"
      ? `${(photoDesc.left / size.width) * 100}%`
      : `${((photoDesc.left + 10) / size.width) * 100}%`,
  top: `${(photoDesc.top / size.height) * 100}%`,
  width: `${(photoDesc.width / size.width) * 100}%`,
  height: `${(photoDesc.height / size.height) * 100}%`,
});

export const getTextSlotPosition = (
  textDesc: TextDescription,
  size: Size,
  productId = "2",
) => ({
  left:
    productId === "2"
      ? `${(textDesc.left / size.width) * 100}%`
      : `${((textDesc.left + 10) / size.width) * 100}%`,
  top: `${(textDesc.topCenter / size.height) * 100}%`,
  width: `${(textDesc.width / size.width) * 100}%`,
});

/**
 * Clamp a slot (photo or text overlay) so it never intrudes into the spine
 * fold zone — the narrow strip between the cover edge and the fold guide that
 * wraps onto the spine. The front cover's spine is on its left edge, the back
 * cover's on its right. Content placed there would bleed onto the spine; in
 * the PDF the spine is a clean, separate strip, so the editor must match.
 *
 * `left`/`width` are percentages of the cover width. The returned position
 * keeps the same units and only shrinks the slot on the spine side.
 */
export const clampSlotOutOfSpine = (
  position: { left: string; width: string },
  opts: { spineWidth: number; canvasWidth: number; edge: "left" | "right" },
): { left: string; width: string } => {
  const spinePct = (opts.spineWidth / opts.canvasWidth) * 100;
  let left = parseFloat(position.left);
  let width = parseFloat(position.width);

  if (opts.edge === "left") {
    if (left < spinePct) {
      width = Math.max(0, width - (spinePct - left));
      left = spinePct;
    }
  } else {
    const maxRight = 100 - spinePct;
    if (left + width > maxRight) {
      width = Math.max(0, maxRight - left);
    }
  }

  return { left: `${left}%`, width: `${width}%` };
};

/**
 * Resize the text overlay box to `overlayWidthPercent` of the cover/page
 * width, staying centred on the text's horizontal centre. At 100% the box
 * spans the full page (no space left on either side). The result is clamped
 * to the page bounds (0%-100%).
 */
export const getTextOverlayPosition = (
  textPosition: ReturnType<typeof getTextSlotPosition>,
  overlayWidthPercent: number,
) => {
  const baseLeft = parseFloat(textPosition.left);
  const baseWidth = parseFloat(textPosition.width);
  const width = Math.min(Math.max(overlayWidthPercent, 0), 100);
  const left = Math.min(Math.max(baseLeft + (baseWidth - width) / 2, 0), 100 - width);
  return { ...textPosition, left: `${left}%`, width: `${width}%` };
};

/**
 * Spine title text + its styling — always sourced from the front cover page,
 * same as the PDF's own Spine renderer (packages/book-renderer/.../Spine.tsx),
 * shared here so EditorPageLayout's per-cover spine zone and
 * CoverEditorScreen's own combined-spread spine overlay never drift apart.
 * Softcover's spine is a thin dos-carré-collé strip, too narrow for legible
 * title text (unlike hardcover's wider casewrap spine) — never show text
 * there.
 */
export const getSpineTextInfo = (frontCoverPage: GenericBookPage, productId: string) => {
  const isSoftcover = productId.startsWith("softcover-");
  const rawText = isSoftcover ? "" : (frontCoverPage.texts?.[0] ?? "");
  const displayText = rawText
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<p>(.*?)<\/p>/gs, "$1 ")
    .replace(/<[^>]+>/g, "")
    .trim();
  const textColor = frontCoverPage.textColor ?? undefined;
  const fontFamily = resolveCoverFontCss(
    frontCoverPage.fontFamily ?? DEFAULT_COVER_LAYOUT_FONT[frontCoverPage.layout.id]?.fontFamily ?? null,
  );
  // Same formula as the PDF's own Spine.tsx `spineColor` — always the front
  // cover's resolved colour (explicit pick, else its layout default, else
  // white), never the back cover's, so the spine reads as a continuation of
  // the front rather than a mismatched gap between the two. This is
  // separate from EditorPageLayout's own `frontCoverColor` local (which
  // stays nullable, feeding *its* back-cover-falls-back-to-front chain) —
  // baking in the "#fff" default here would wrongly short-circuit that
  // chain before it can reach the back cover's own layout default.
  const backgroundColor =
    frontCoverPage.colors?.[0] ?? DEFAULT_COVER_LAYOUT_COLORS[frontCoverPage.layout.id] ?? "#fff";
  return { isSoftcover, displayText, textColor, fontFamily, backgroundColor };
};
