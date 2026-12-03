import { useMedia } from "react-use";
import { classNames } from "@hubside/ui";
import { resolveTextSizeScale, resolveCoverFontCss, DEFAULT_COVER_LAYOUT_FONT } from "@/locales/lib/bookCommons";
import { PrintBookText } from "../Text/PrintBookText";
import { useBookContext, useBookData } from "../Context";
import { getSpineTextInfo } from "../PageLayout/PageLayout.helpers";
import styles from "./BookLayout.module.css";

type Props = {
  // "row": a flex-row sibling of the two cover panels (CoverSpreadCanvas's
  // own combined back|spine|front layout) — the default, height comes for
  // free from the row's align-items:stretch.
  // "overlay-left"/"overlay-right": absolutely positioned against a
  // `position: relative` ancestor's own edge instead (BookFlipView's single-
  // cover .coverCanvas, which has no spine panel of its own to be a row
  // sibling in) — front cover's spine-adjacent edge is its left, back
  // cover's is its right, same convention as EditorPageLayout's spineZone.
  position?: "row" | "overlay-left" | "overlay-right";
};

/**
 * The physical spine strip: solid colour + the spine's own independent
 * title (texts[2], falling back to texts[0] for every layout except
 * coverPolaroid4 — see getSpineTextInfo). Extracted from CoverSpreadCanvas
 * so BookFlipView's single-cover "book" preview can show the same spine,
 * correctly styled, instead of EditorPageLayout's old generic spineZone
 * (unstyled, unrotated, and — for coverPolaroid4 — showing the wrong text
 * entirely, since that layout's spine field isn't texts[0]).
 */
export const CoverSpine = ({ position = "row" }: Props) => {
  const { product } = useBookContext();
  const { book } = useBookData();
  const isMobile = useMedia("(max-width: 1023px)");

  const spineWidth = (product as any).spine?.width;
  if (!spineWidth) return null;

  const spineInfo = getSpineTextInfo(book.frontCoverPage, (product as any).id);
  const frontLayoutId = book.frontCoverPage.layout.id;

  // Same fixed on-screen widths as CoverSpreadCanvas's own combined spread
  // (not proportional to the physical spineWidth mm value) — keeps the
  // spine's look consistent across both preview modes.
  const spineDisplayWidth = spineInfo.isSoftcover
    ? (isMobile ? 8 : 13.85)
    : (isMobile ? 11 : 20);

  const coverTextColor = spineInfo.textColor ?? "#000";
  const coverDefaultFont = DEFAULT_COVER_LAYOUT_FONT[frontLayoutId];
  const coverFontStyle = book.frontCoverPage.fontStyle ?? coverDefaultFont?.fontStyle ?? undefined;
  const coverSecondaryFontFamily =
    frontLayoutId === "coverPolaroid4" ? resolveCoverFontCss("cassandre-rm-medium") : undefined;

  const spineBackgroundColor =
    frontLayoutId === "coverPolaroid4"
      ? (book.frontCoverPage.colors?.[0] ?? "#F3EAE1")
      : spineInfo.backgroundColor;

  // Negative offset, not 0 — this needs to sit OUTSIDE the cover canvas's
  // own box, just before its edge (like a real spine actually would,
  // adjacent to the cover rather than printed on top of it), not overlap
  // the canvas's own content: coverPolaroid4's cream band already starts
  // its own left/right edge near 0 (CoverPolaroid4CreamBand's
  // .coverCreamTextRotator, left: 8.05%), so a flush left:0/right:0 spine
  // here would sit on top of/underneath that band instead of beside it.
  const overlayStyle: React.CSSProperties =
    position === "row"
      ? {}
      : {
          position: "absolute",
          top: 0,
          height: "100%",
          zIndex: 2,
          ...(position === "overlay-left"
            ? { left: -spineDisplayWidth }
            : { right: -spineDisplayWidth }),
        };

  return (
    <div
      className={classNames(styles.coverSpine, spineInfo.isSoftcover && styles.coverSpine_soft)}
      style={{ width: spineDisplayWidth, backgroundColor: spineBackgroundColor, ...overlayStyle }}
      aria-hidden="true"
    >
      {!spineInfo.isSoftcover && (
        <div
          style={{
            ["--text-color" as string]: coverTextColor,
            ["--page-font-weight" as string]: "500",
            ...(coverSecondaryFontFamily
              ? { fontFamily: coverSecondaryFontFamily }
              : spineInfo.fontFamily
                ? { fontFamily: spineInfo.fontFamily }
                : {}),
            ...(coverFontStyle ? { fontStyle: coverFontStyle } : {}),
          } as React.CSSProperties}
        >
          <PrintBookText
            className={styles.coverSpineSimpleText}
            text={
              book.frontCoverPage.texts?.[2]
              || (frontLayoutId === "coverPolaroid4" ? "Marraige de Sarah et Amine - juillet 2026" : "")
            }
            slotInfo={{ pageIndex: "frontCover", textIndex: 2 }}
            maxLength={125}
            fontSize="md"
            maxLines={1}
            inlineEdit
            styleOverride={{ fontSize: "2.215cqh", height: "80cqh" }}
          />
        </div>
      )}
    </div>
  );
};
