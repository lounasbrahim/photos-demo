import { useTranslation } from "react-i18next";
import { resolveTextSizeScale, resolveCoverFontCss, DEFAULT_COVER_LAYOUT_FONT } from "@/locales/lib/bookCommons";
import { BookPage, BookPageContextProvider } from "../Page/BookPage";
import { PageLabel } from "../PageLabel/PageLabel";
import { PrintBookText } from "../Text/PrintBookText";
import { useBookContext, useBookData } from "../Context";
import { getSpineTextInfo } from "../PageLayout/PageLayout.helpers";
import { usePreviewPage, bookPageDomId } from "./Spreads.hooks";
import { CoverSpine } from "./CoverSpine";
import styles from "./BookLayout.module.css";

// "Mon titre" is BookManagerContext's own generic placeholder
// (withDefaultTexts' DEFAULT_TEXT) — a page that had coverPolaroid4 applied
// before this template got its own sample defaults already has it baked
// into texts[0]/[1], and a plain `|| fallback` doesn't catch that (it's a
// real, non-empty string), so it's treated as "still needs this template's
// own default" here too, self-healing already-persisted data instead of
// only fixing freshly-applied pages.
const withCoverDefault = (value: string | undefined, fallback: string) =>
  !value || value.trim() === "" || value === "Mon titre" ? fallback : value;

/**
 * Back cover, spine, and front cover rendered together as one wraparound
 * spread, edge to edge. No-props — reads the book/product straight from
 * context, same as the rest of the layout tree — so it's identically
 * reusable in two very different outer chromes: desktop's CoverSpread (one
 * grid item among all the other spreads) and mobile's CoverEditorScreen
 * (a dedicated full-screen "Choose a cover" flow) — both want the *exact*
 * same combined canvas, just wrapped differently. Previously CoverEditorScreen
 * had its own separate single-side-at-a-time swipeable preview instead of
 * this, which silently lacked coverPolaroid4's whole cream-band treatment.
 */
type Props = {
  /** False for a passive preview (BookCommentsView's own per-page comment
   * browser) — forwarded to both BookPage children so they don't pick up
   * the corner-bracket "selected" affordance meant for the live, editable
   * cover on the main canvas. See BookPage.tsx's own isPageSelected doc. */
  isActive?: boolean;
};

export const CoverSpreadCanvas = ({ isActive = true }: Props = {}) => {
  const { t } = useTranslation("print");
  const { product } = useBookContext();
  const { book } = useBookData();
  const frontPreviewPage = usePreviewPage(book.frontCoverPage, "frontCover");
  const backPreviewPage = usePreviewPage(book.backCoverPage, "backCover");

  const spineWidth = (product as any).spine?.width;
  const spineInfo = getSpineTextInfo(book.frontCoverPage, (product as any).id);
  const frontLayoutId = book.frontCoverPage.layout.id;


  // Same aspect-ratio BookPage.tsx itself applies to the page it wraps
  // (productPage.size.width/height) — giving .coverCanvas this explicitly
  // too (not just relying on its BookPage child's own natural size) is what
  // lets it safely be a `container-type: size` query container below: an
  // element needs a size that doesn't depend on its children before size
  // containment can apply without collapsing. Not square for every format
  // (21x27 vs 21x21), so this can't be hardcoded to 1.
  const frontCoverSize = (product as any).front?.size;
  const backCoverSize = (product as any).back?.size;
  const frontCoverAspectRatio = frontCoverSize ? `${frontCoverSize.width} / ${frontCoverSize.height}` : "1";
  const backCoverAspectRatio = backCoverSize ? `${backCoverSize.width} / ${backCoverSize.height}` : "1";

  // Black by default (matches the request) rather than inheriting whatever
  // ambient colour would otherwise apply — an explicit Text > Couleur pick
  // still wins, same rule as everywhere else.
  const coverTextColor = spineInfo.textColor ?? "#000";

  // Font > Police/Taille/Gras/Italique picks had no effect on the cream-
  // margin title/subtitle or the spine's own title — both were hardcoded to
  // Ubuntu/500 at a fixed scale regardless of page.fontFamily/fontSize/
  // fontWeight/fontStyle. Resolved the same way EditorPageLayout does for
  // every other layout's text slots (spineInfo.fontFamily above already
  // does the fontFamily half of this).
  const coverDefaultFont = DEFAULT_COVER_LAYOUT_FONT[frontLayoutId];
  const coverTextScale = resolveTextSizeScale(
    book.frontCoverPage.fontSize ?? coverDefaultFont?.fontSize ?? null,
  );
  const coverFontWeight = book.frontCoverPage.fontWeight ?? coverDefaultFont?.fontWeight ?? undefined;
  const coverFontStyle = book.frontCoverPage.fontStyle ?? coverDefaultFont?.fontStyle ?? undefined;

  // Secondary cream-margin line + spine title always use this font, fixed —
  // like their size/weight above, independent of whatever the page's own
  // Font > Police pick (spineInfo.fontFamily) sets for the main title.
  const coverSecondaryFontFamily =
    frontLayoutId === "coverPolaroid4" ? resolveCoverFontCss("cassandre-rm-medium") : undefined;

  // Matches floral-front.png/floral-back.png's own cream spine-side margin
  // exactly (sampled from the rendered texture) — DEFAULT_COVER_LAYOUT_COLORS
  // only has print-safe swatches to pick from, and the closest one there
  // ("#FCF6ED") was a shade off, reading as two slightly different creams
  // butted together instead of one continuous surface.
  const spineBackgroundColor =
    frontLayoutId === "coverPolaroid4"
      ? (book.frontCoverPage.colors?.[0] ?? "#F3EAE1")
      : spineInfo.backgroundColor;

  return (
    <div className={styles.coverSpreadRow}>
      <PageLabel
        id={bookPageDomId("backCover")}
        label={t("book_step_selection.back_page", "Back Cover")}
        labelShort={t("book_step_selection.back_page_short", "Back")}
      >
        <div className={styles.coverCanvas} style={{ aspectRatio: backCoverAspectRatio }}>
          <BookPageContextProvider page={backPreviewPage} pageIndex="backCover" location="back">
            <BookPage hideSpine isActive={isActive} />
          </BookPageContextProvider>
          {/* Same cream band as the front cover, mirrored to the back's
              own spine-adjacent (right) edge — no text, purely decorative
              continuity across the spine. */}
          {frontLayoutId === "coverPolaroid4" && (
            <div
              className={styles.coverCreamBand}
              style={{ backgroundColor: spineBackgroundColor }}
              aria-hidden="true"
            />
          )}
        </div>
      </PageLabel>

      {!!spineWidth && <CoverSpine />}

      <PageLabel
        id={bookPageDomId("frontCover")}
        label={t("book_step_selection.cover_page", "Front Cover")}
        labelShort={t("book_step_selection.cover_page_short", "Cover")}
      >
        <div className={styles.coverCanvas} style={{ aspectRatio: frontCoverAspectRatio }}>
          <BookPageContextProvider page={frontPreviewPage} pageIndex="frontCover" location="front">
            <BookPage hideSpine isActive={isActive} />
          </BookPageContextProvider>
          {/* Title/subtitle shown vertically in floral-front's own cream
              margin — a normal horizontal block, rotated as a whole
              (rotate(-90deg) reads bottom-to-top: the pre-rotation RIGHT
              edge becomes the top). Only coverPolaroid4 has this cream
              margin at all, so scoped to it specifically rather than
              shown for every front-cover layout. Real <PrintBookText>
              (not a plain read-only span) so both lines are click-to-edit
              exactly like any other cover text slot — always rendered,
              even when empty, so PrintBookText's own placeholder is the
              (only) way to discover there's a secondary line at all. */}
          {frontLayoutId === "coverPolaroid4" && (
            <div
              className={styles.coverCreamTextRotator}
              style={{
                color: coverTextColor,
                // Own solid cream fill (same value as the spine's
                // background) instead of relying on the texture image —
                // flower2 (this layout's background now on both front and
                // back) is a plain repeating pattern with no cream margin
                // baked in.
                backgroundColor: spineBackgroundColor,
                // PrintBookText's own .value rule reads `--text-color`
                // (falling back to a fixed ink-900 grey), not the
                // inherited `color` — without this it ignored
                // coverTextColor entirely and stayed grey regardless of
                // an explicit Text > Couleur pick or this black default.
                ["--text-color" as string]: coverTextColor,
                // fontFamily deliberately NOT shared here any more — the
                // primary title and secondary line now have independent
                // fonts (see each zone's own wrapper below), unlike
                // colour/italic which both zones still share.
                ...(coverFontStyle ? { fontStyle: coverFontStyle } : {}),
              } as React.CSSProperties}
            >
              <div
                className={styles.coverCreamTextSecondary}
                // Fixed size/weight — the primary title alone follows the
                // page's Font > Taille/Gras pick, so this subtitle line
                // deliberately doesn't inherit --page-font-weight from the
                // primary zone below. --text-scale is still set (a flat
                // constant, never adjustable here) so PrintBookText's own
                // .size_md .value rule (calc(2.32cqw * var(--text-scale,1)))
                // stays proportional to this rotator's own width, same
                // mechanism as Primary's 3.865cqw, so it's correctly sized
                // regardless of how wide this canvas actually renders (a
                // flat px here doesn't work: this combined row and
                // CoverEditorScreen's single-cover preview give the cover
                // very different widths on the same phone). 1.4, not 1 (the
                // bare formula default): 2.32cqw alone read too small next
                // to Primary — this is the multiplier to retune if it still
                // isn't the right size, not the 2.32cqw base formula itself.
                style={{
                  ["--page-font-weight" as string]: "400",
                  ["--text-scale" as string]: 1.4,
                  ...(coverSecondaryFontFamily ? { fontFamily: coverSecondaryFontFamily } : {}),
                } as React.CSSProperties}
              >
                <PrintBookText
                  className={styles.coverCreamText}
                  // This template's own default sample content, shown as
                  // real (editable, non-placeholder) text until the user
                  // actually types something — same idea as
                  // DEFAULT_COVER_LAYOUT_FONT/TEXTURES/COLORS, just for
                  // text content, scoped to coverPolaroid4 specifically.
                  text={withCoverDefault(book.frontCoverPage.texts?.[1], "Marriage Sarah &amp; Amine<br>25 Juillet 2026")}
                  slotInfo={{ pageIndex: "frontCover", textIndex: 1 }}
                  maxLength={125}
                  fontSize="md"
                  maxLines={2}
                  inlineEdit
                  styleOverride={{ textAlign: "left", paddingBottom: 7 }}
                />
              </div>
              <div
                className={styles.coverCreamTextPrimary}
                style={{
                  ["--page-font-weight" as string]: coverFontWeight ?? "500",
                  ["--text-scale" as string]: coverTextScale,
                  ...(coverFontWeight ? { fontWeight: coverFontWeight } : {}),
                  ...(spineInfo.fontFamily ? { fontFamily: spineInfo.fontFamily } : {}),
                } as React.CSSProperties}
              >
                <PrintBookText
                  className={styles.coverCreamText}
                  text={withCoverDefault(book.frontCoverPage.texts?.[0], "Love")}
                  slotInfo={{ pageIndex: "frontCover", textIndex: 0 }}
                  maxLength={125}
                  fontSize="lg"
                  maxLines={2}
                  styleOverride={{ lineHeight: 1, paddingBottom: 7 }}
                />
              </div>
            </div>
          )}
        </div>
      </PageLabel>
    </div>
  );
};
