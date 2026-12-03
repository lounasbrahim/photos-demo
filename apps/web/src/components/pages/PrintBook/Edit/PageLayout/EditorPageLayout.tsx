import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { useMedia } from "react-use";
import { useSelector } from "@xstate/react";
import { BookEditorMode } from "../types";
import { useTranslation } from "react-i18next";
import { classNames } from "@hubside/ui";
import { X } from "lucide-react";
import type { PhotoDescription, PhotoFrameDescription, TextDescription } from "@/locales/lib/bookCommons";
import { layoutById, getBackgroundTexture, resolveCoverFontCss, resolveTextSizeScale, resolveTextOverlayBackground, resolveTextOverlayPadding, resolveTextOverlayWidth, DEFAULT_TEXT_OVERLAY_PADDING, TEXT_SHADOW_CSS, lightenColor, DEFAULT_COVER_LAYOUT_COLORS, DEFAULT_COVER_LAYOUT_TEXTURES, DEFAULT_COVER_LAYOUT_FONT } from "@/locales/lib/bookCommons";
import { useBookContext, useBookEditorContext, useFrontCoverPage, useBookActions } from "../Context";
import { useBookEditorUI } from "../BookEditorUIContext";
import { useBookPageContext } from "../Layout/PageContext";
import { getPhotoSlotPosition, getTextSlotPosition, getTextOverlayPosition, clampSlotOutOfSpine, getSpineTextInfo } from "./PageLayout.helpers";
import { PrintBookPhoto } from "../Photo/PrintBookPhoto";
import { PrintBookText } from "../Text/PrintBookText";
import { pageIndexToPageType } from "./pageIndexToPageType";
import { BackCoverFooter } from "./Editor/BackCoverFooter";
import styles from "./Editor/EditorPageLayout.module.css";

// Same duration as the Sort screen's own page-reorder FLIP animation
// (Spreads.tsx) — switching a page's layout template only ever changes
// slot *position* (typing, cropping, replacing a photo, etc. don't touch
// getPhotoSlotPosition's output), so framer-motion's `layout` prop here has
// nothing else to accidentally animate; it just smoothly moves/resizes
// each slot into its new spot instead of snapping.
const SLOT_LAYOUT_TRANSITION = { duration: 0.4 };

type Props = {
  // Mobile cover editor only: front and back are shown glued edge to edge
  // as one flat unfolded spread with a single dedicated spine strip between
  // them (see CoverEditorScreen's own .previewSpine) instead of relying on
  // either cover's own spine representation, which — drawn independently on
  // each side, meant for viewing either one on its own — could only ever
  // show a doubled-up strip (colour + text duplicated) or, once that was
  // hidden, still leave the dashed fold guide plus its safe-zone margin
  // reserved on both sides, widening the *apparent* spine beyond
  // .previewSpine's own true width. This flag drops the coloured strip, the
  // dashed guide, AND the photo/text safe-zone clamping (spineWidth below)
  // together — front and back use their full own width right up to the
  // seam, exactly as they would as genuinely separate panels next to a
  // separate spine, which is what .previewSpine now actually is.
  hideSpine?: boolean;
};

export const EditorPageLayout = ({ hideSpine }: Props = {}) => {
  // `hideSpine` is only ever passed truthy from CoverEditorScreen — mobile's
  // "choose your cover" screen — which reuses it here as the signal to also
  // skip framer-motion's `layout` FLIP animation on the slots below. That
  // screen already animates a lot at once when switching cover layouts (the
  // sheet resizing, the spine strip re-measuring, sometimes a scroll-snap
  // settle) — piling the slot-reflow animation on top of that read as janky
  // there, so slots snap straight to their new spot instead. Every other
  // usage (the regular desktop/mobile page editor) keeps the animated
  // reflow, unaffected.
  // Content pages (not covers) skip the slot-reflow FLIP animation on
  // mobile: on that narrow single-page view, pages already snap in/out via
  // the scroll-snap carousel, so an extra 0.4s of slots sliding into place
  // on top of that read as sluggish rather than smooth. Covers keep their
  // own hideSpine-driven skip logic, untouched.
  //
  // On desktop, EVERY page's EditorPageLayout is mounted at once (Spreads.tsx
  // has no windowing/virtualization, unlike PageEditorScreen's RENDER_WINDOW
  // on mobile) — a 122-page book means ~120+ of these all opt into framer-
  // motion's `layout` FLIP tracking simultaneously even though only one page
  // is actually changing. That glut is what made the reflow look janky and
  // occasionally start from a stale rect instead of the page's actual last
  // position (verified live via Chrome devtools: 126 layout containers/137
  // tracked slots mounted at once on a single edit). Only the page currently
  // being edited (editLayout.pageIndex) needs the animated reflow — every
  // other page's slots can just snap straight to position, which is
  // invisible anyway since they're not the one on screen changing.
  const isMobile = useMedia("(max-width: 1023px)");
  const { t } = useTranslation("print");
  const { bookModel } = useBookContext();
  const frontCoverPage = useFrontCoverPage();
  const { removeSlotWithAutoLayout } = useBookActions();
  const { service } = useBookEditorContext();
  const { page, pageIndex } = useBookPageContext();
  const { selectedSlot, setSelectedSlot } = useBookEditorUI();
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const isSort = useSelector(service, (s) => s.matches(BookEditorMode.SORT));
  // Sort mode's slots aren't clickable/selectable (see PrintBookPhoto.tsx's
  // own isSort gate) — without this, a selection made just before entering
  // Sort could leave this slot's green border + delete button showing on
  // top of the drag-to-reorder view.
  const isSlotSelectedOnThisPage = !isSort && selectedSlot?.pageIndex === pageIndex;

  // Deselects on any click outside the delete button itself — including a
  // click on a different slot, which then immediately re-selects itself via
  // its own onClick (PrintBookPhoto.tsx), so selection just moves there with
  // no visible flicker in between.
  useEffect(() => {
    if (!isSlotSelectedOnThisPage) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (deleteButtonRef.current?.contains(e.target as Node)) return;
      setSelectedSlot(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isSlotSelectedOnThisPage, setSelectedSlot]);
  const editedPageIndex = useSelector(service, (s) => s.context.editLayout?.pageIndex);
  const layoutId = page.layout.id;
  const layouts = layoutById(bookModel.product.id);
  const layout = layouts[layoutId];

  if (!layout) return null;

  const pageType = pageIndexToPageType(pageIndex);
  const canvasDescription = (bookModel.product as any)[pageType];
  if (!canvasDescription) return null;

  const canvasSize = canvasDescription.size;
  const isFrontCover = pageIndex === "frontCover";
  const isBackCover = pageIndex === "backCover";
  const skipLayoutAnimation =
    !!hideSpine ||
    (isMobile && !isFrontCover && !isBackCover) ||
    (!isMobile && editedPageIndex !== pageIndex);
  // An explicit Background > Couleur pick (page.colors) always wins. With no
  // explicit pick, the back cover matches the front cover's colour (real or
  // default) instead of its own layout's default, so the cover-wrap reads as
  // one consistent colour rather than two unrelated ones — including
  // "coverEmpty": with no colour anywhere in the chain, plain white, never a
  // decorative pattern. Any other page falls back to its own layout's
  // default — never written back to page.colors, so it stays reserved to
  // this layout: switching to a different (still-uncoloured) layout shows
  // *that* layout's own default.
  const frontCoverColor = frontCoverPage.colors?.[0] ?? DEFAULT_COVER_LAYOUT_COLORS[frontCoverPage.layout.id] ?? null;
  const backgroundColor =
    page.colors?.[0]
    ?? (isBackCover ? frontCoverColor : null)
    ?? DEFAULT_COVER_LAYOUT_COLORS[layoutId]
    ?? "#fff";
  // An explicit Text > Police/Taille pick always wins; with none, this
  // layout's own default font applies (see DEFAULT_COVER_LAYOUT_FONT).
  const defaultFont = DEFAULT_COVER_LAYOUT_FONT[layoutId];
  const fontFamily = resolveCoverFontCss(page.fontFamily ?? defaultFont?.fontFamily ?? null);
  const textScale = resolveTextSizeScale(page.fontSize ?? defaultFont?.fontSize ?? null);
  const textColor = page.textColor ?? undefined;
  const fontWeight = page.fontWeight ?? defaultFont?.fontWeight ?? undefined;
  const fontStyle = page.fontStyle ?? defaultFont?.fontStyle ?? undefined;
  const textShadow = page.textShadow ? TEXT_SHADOW_CSS : undefined;
  const isCenterOverlay = layoutId === "coverPhotoCenterText";
  // For "coverPhotoCenterText" the title sits over a full-bleed photo and
  // always gets a readable backdrop by default. For other layouts the text
  // background box is opt-in (transparent until the user picks a colour).
  const overlayBackground = isCenterOverlay || page.textOverlayColor
    ? resolveTextOverlayBackground(page.textOverlayColor, page.textOverlayOpacity)
    : "transparent";
  const overlayPadding = page.textOverlayPadding
    ? resolveTextOverlayPadding(page.textOverlayPadding)
    : isCenterOverlay
      ? DEFAULT_TEXT_OVERLAY_PADDING
      : 0;

  // Cover pages border the book's spine: the front cover on its left edge,
  // the back cover on its right edge. Show a fold guide there so the user
  // doesn't place important content in the area that wraps onto the spine.
  const spineWidth = !hideSpine ? bookModel.product.spine?.width : undefined;
  const spineFoldOffset =
    spineWidth && (isFrontCover || isBackCover) ? `${(spineWidth / canvasSize.width) * 100}%` : null;

  // Same fallback rule as colour: an explicit Background > Motif pick always
  // wins; with none, this layout's own default texture applies on either
  // cover face (see DEFAULT_COVER_LAYOUT_TEXTURES) — e.g. coverPolaroid4Back
  // needs its own "floral-back" default independent of coverPolaroid4's
  // front-specific one. Most layouts still only register a front-side
  // default (coverEmpty), so this is a no-op for them on the back cover,
  // which then falls back to its resolved colour instead (see
  // `backgroundColor` above).
  const backgroundTexture = getBackgroundTexture(
    page.backgroundTexture
      ?? ((isFrontCover || isBackCover) ? DEFAULT_COVER_LAYOUT_TEXTURES[layoutId] : null)
      ?? null,
  );

  // "coverPhotoCaption": a full-width photo above a solid caption band below
  // it (the page's own background colour, showing through). "coverTitleTop":
  // the mirror image — a solid title band above a full-width photo below it.
  // Mark the seam with a thin bar in a lighter tint of that colour —
  // unclamped, so it reads as one continuous accent running through the
  // spine zone too.
  const captionDividerPct =
    layoutId === "coverPhotoCaption" && layout.photos?.[0]
      ? ((layout.photos[0].top + layout.photos[0].height) / canvasSize.height) * 100
      : layoutId === "coverTitleTop" && layout.photos?.[0]
        ? (layout.photos[0].top / canvasSize.height) * 100
        : null;
  const captionDividerColor = backgroundColor !== "transparent" ? lightenColor(backgroundColor) : null;

  // Position for the selected slot's own delete button (removeSlotWithAutoLayout)
  // — rendered once here at the .layout level, straddling the slot's
  // top-left corner, rather than nested inside that slot's own motion.div.
  // .slot clips to its mask shape (circle/heart/rounded) via its own
  // overflow:hidden, so a badge positioned half outside the slot would just
  // get clipped there; .layout doesn't clip this tightly (only at the page
  // edge), so mirroring the same position math one level up avoids that
  // entirely — same reasoning as BookPage.tsx's own corner brackets (its
  // .pageOuter wrapper) elsewhere in this feature.
  const selectedSlotPhotoDesc = isSlotSelectedOnThisPage
    ? layout.photos?.[selectedSlot!.photoIndex]
    : undefined;
  const selectedSlotPosition = selectedSlotPhotoDesc
    ? (() => {
        const raw = getPhotoSlotPosition(selectedSlotPhotoDesc, canvasSize);
        return spineWidth && (isFrontCover || isBackCover)
          ? {
              ...raw,
              ...clampSlotOutOfSpine(raw, {
                spineWidth,
                canvasWidth: canvasSize.width,
                edge: isFrontCover ? "left" : "right",
              }),
            }
          : raw;
      })()
    : null;

  // Spine text/style — shared with CoverEditorScreen's own combined-spread
  // spine overlay so the two never drift apart (see getSpineTextInfo).
  const {
    isSoftcover,
    displayText: spineDisplayText,
    textColor: spineTextColor,
    fontFamily: spineFontFamily,
  } = getSpineTextInfo(frontCoverPage, bookModel.product.id);

  return (
    <div className={styles.layout} style={{ backgroundColor }}>
      {backgroundTexture && (
        <div
          className={styles.backgroundTexture}
          style={{ backgroundImage: `url(${backgroundTexture.src})` }}
          aria-hidden="true"
        />
      )}

      {/* Spine zone: narrow strip at the fold guide edge showing the spine text.
          Front cover → left edge; back cover → right edge. spineFoldOffset
          alone already covers hideSpine (spineWidth is undefined then).
          Excludes coverPolaroid4: getSpineTextInfo's displayText is texts[0]
          (the main title) for every layout except coverPolaroid4, which has
          its own dedicated spine field (texts[2]) instead — showing texts[0]
          small and unrotated here would just duplicate (with the wrong
          content) what CoverPolaroid4FrontBand's own cream-margin title
          already renders correctly for that layout. */}
      {spineFoldOffset && (isFrontCover || isBackCover) && frontCoverPage.layout.id !== "coverPolaroid4" && (
        <div
          className={styles.spineZone}
          style={{
            width: spineFoldOffset,
            ...(isFrontCover ? { left: 0 } : { right: 0 }),
          }}
          aria-hidden="true"
        >
          {spineDisplayText && (
            <span
              className={styles.spineZoneText}
              style={{
                ...(spineTextColor ? { color: spineTextColor } : {}),
                ...(spineFontFamily ? { fontFamily: spineFontFamily } : {}),
              }}
            >
              {spineDisplayText}
            </span>
          )}
        </div>
      )}

      {spineFoldOffset && (
        <div
          className={styles.spineFold}
          style={isFrontCover ? { left: spineFoldOffset } : { right: spineFoldOffset }}
        />
      )}

      {captionDividerPct != null && captionDividerColor && (
        <div
          className={styles.captionDivider}
          style={{ top: `${captionDividerPct}%`, background: captionDividerColor }}
          aria-hidden="true"
        />
      )}

      {isBackCover && <BackCoverFooter />}

      {/* Polaroid-style mats — solid-colour cards rendered behind their photo */}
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
          <motion.div
            key={frameIndex}
            layout={!skipLayoutAnimation}
            transition={SLOT_LAYOUT_TRANSITION}
            className={styles.photoFrame}
            style={{ ...framePosition, background: frameDesc.color ?? "#ede2e2" }}
            aria-hidden="true"
          />
        );
      })}

      {/* Photo slots — PrintBookPhoto handles drop zones, controls, empty messages */}
      {layout.photos?.map((photoDesc: PhotoDescription, photoIndex: number) => {
        const rawPhotoPosition = getPhotoSlotPosition(photoDesc, canvasSize);
        // Clamp cover photos so they stop at the spine fold guide instead of
        // bleeding onto the spine. Front cover: spine on the left edge; back
        // cover: spine on the right. Matches the PDF, where the spine is a
        // clean, separate strip.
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
        return (
        <motion.div
          key={photoIndex}
          layout={!skipLayoutAnimation}
          transition={SLOT_LAYOUT_TRANSITION}
          className={classNames(
            styles.slot,
            photoDesc.mask === "circle" && styles.slot_circle,
            photoDesc.mask === "heart" && styles.slot_heart,
            photoDesc.mask === "rounded" && styles.slot_rounded,
            layoutId === "coverPhotoCenterText" && styles.slot_aboveTextOnHover,
          )}
          style={photoPosition}
        >
          <PrintBookPhoto
            key={`${layoutId}-${photoIndex}`}
            slotInfo={{ pageIndex, photoIndex }}
            page={page}
            pageWidthFraction={photoDesc.width / canvasSize.width}
            slotSizeMm={{ width: photoDesc.width, height: photoDesc.height }}
            mask={photoDesc.mask}
          />
        </motion.div>
        );
      })}

      {selectedSlotPosition && (
        <button
          ref={deleteButtonRef}
          type="button"
          className={classNames(
            styles.deleteSlotButton,
            // "1photo3" is a single full-bleed slot spanning the entire
            // page (top:0, left:0, width/height === canvasSize) — the
            // usual corner offset straddles the slot's own edge, which
            // here is also the page's edge, pushing the button half off
            // the canvas. Inset it instead so it stays fully clickable.
            layoutId === "1photo3" && styles.deleteSlotButton_inset,
          )}
          title={t("book_editor.slot.delete", "Delete this slot")}
          style={{ top: selectedSlotPosition.top, left: selectedSlotPosition.left }}
          onClick={(e) => {
            e.stopPropagation();
            removeSlotWithAutoLayout(pageIndex, selectedSlot!.photoIndex);
            setSelectedSlot(null);
          }}
        >
          <X size={14} strokeWidth={2.5} />
        </button>
      )}

      {/* Text slots — PrintBookText handles inline editing.
          coverPolaroid4 keeps a non-empty layout.texts purely so
          BookSidebar's hasTextSlot shows the "Text" tab at all — its actual
          on-canvas title/subtitle is a custom rotated overlay rendered by
          Spreads.tsx's CoverSpread, so skip the normal horizontal slot here
          to avoid rendering the same texts[0]/[1] a second time. */}
      {layoutId !== "coverPolaroid4" && layout.texts?.map((textDesc: TextDescription, textIndex: number) => {
        const textPosition = getTextSlotPosition(textDesc, canvasSize);
        // Best-effort — this layout's texts/photos arrays have no explicit
        // pairing (a caption isn't "attached" to any one specific photo
        // slot in the data), so "the combined footprint of every photo on
        // this page" is a heuristic stand-in for "the layout's own width",
        // not a precise pairing. The *combined* span (leftmost photo edge
        // to rightmost photo edge), not just the widest single photo —
        // a multi-photo grid (e.g. 4 photos in a row) can have each
        // individual photo far narrower than the grid as a whole, and a
        // caption spanning the whole grid is the normal case, not an
        // overflow. Several existing layouts (circular/masked photos with
        // a caption band, decorative title layouts) still deliberately
        // author a text slot wider than this combined span — capping here
        // means those now render narrower than their own authored width
        // instead, a visual trade-off accepted in favour of never letting
        // text/its background overflow past every photo on the page.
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

        // Clamp the overlay so it doesn't bleed into the spine fold zone.
        // Front cover: spine is on the left edge. Back cover: spine is on the right edge.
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
        return (
        <motion.div
          // Remounts (and fades in) only when the *font itself* changes —
          // text content/typing isn't part of the key, so this never fires
          // mid-edit. font-family has no continuous in-between state for a
          // browser to interpolate (unlike colour or position), so a plain
          // CSS transition can't animate it at all; fading the swap instead
          // is what reads as a transition rather than an instant snap.
          key={`${textIndex}-${fontFamily ?? "default"}`}
          initial={{ opacity: 0.35, filter: "blur(2px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          transition={{ duration: 0.28, ease: "easeOut" }}
          className={classNames(
            styles.text,
            isCenterOverlay ? styles.text_centerOverlay : styles.text_overlay,
          )}
          style={{
            ...overlayPosition,
            ...(fontFamily ? { fontFamily } : {}),
            ...(fontWeight ? { fontWeight } : {}),
            "--page-font-weight": fontWeight ?? "500",
            ...(fontStyle ? { fontStyle } : {}),
            "--text-scale": textScale,
            ...(textColor ? { "--text-color": textColor } : {}),
            ...(textShadow ? { "--text-shadow": textShadow } : {}),
            "--overlay-bg": overlayBackground,
            "--overlay-padding": `${overlayPadding}cqw`,
            // Caps the actual text content at the layout's own natural text
            // width, regardless of how wide the background/highlight box
            // itself is dragged (Edit > Text > Background's width slider) —
            // was centerOverlay-only; regular (.text_overlay) layouts had no
            // such cap, so widening that slider stretched the real text
            // past what the layout intended, not just the background box
            // behind it.
            "--text-content-width": `${textContentWidthPercent}%`,
          } as CSSProperties}
        >
          <PrintBookText
            key={`${layoutId}-${textIndex}`}
            text={page.texts?.[textIndex] ?? ""}
            slotInfo={{ pageIndex, textIndex }}
            maxLength={251}
            fontSize={textDesc.fontStyle}
            maxLines={textDesc.maxLines}
          />
        </motion.div>
        );
      })}
    </div>
  );
};
