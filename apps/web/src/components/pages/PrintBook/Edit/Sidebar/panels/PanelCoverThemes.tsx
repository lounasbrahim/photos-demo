import { classNames } from "@hubside/ui";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { useMedia } from "react-use";
import { ScrollFadeEdges } from "@/components/atoms";
import { useHorizontalScrollEdges } from "@/components/hooks";
import { COVER_TEMPLATES, getCoverTemplate, layoutById } from "@/locales/lib/bookCommons";
import { useBookContext, useBookEditorContext, useBookData, useBookActions } from "../../Context";
import type { PageIndex } from "../../types";
import { scrollBookPageIntoView } from "../../Layout/Spreads.hooks";
import panelStyles from "./Panels.module.css";

type Props = {
  pageIndex: PageIndex;
  // Owned by CoverEditorScreen (see PanelLayouts' own isExpanded, which this
  // mirrors) — mobile defaults to the compact horizontal carousel below,
  // switching to the same full vertical grid desktop always uses once the
  // shared expand toggle is tapped.
  isExpanded?: boolean;
};

export const PanelCoverThemes = ({ pageIndex, isExpanded = false }: Props) => {
  const { bookModel, product } = useBookContext();
  const { service } = useBookEditorContext();
  const { allPages } = useBookData();
  const { setPageCoverTemplate } = useBookActions();
  const isMobile = useMedia("(max-width: 1023px)");
  const useCarousel = isMobile && !isExpanded;
  const themeScroll = useHorizontalScrollEdges<HTMLUListElement>();
  const page = allPages[pageIndex];
  const activeTemplateId = page.coverTemplateId;
  const activeTemplate = getCoverTemplate(activeTemplateId);

  // Each thumbnail is a real back|spine|front spread render, so it should
  // keep that spread's own aspect ratio (2 covers side by side) instead of
  // a flat 2/1 baked into the CSS — right for a square format (21×21, front
  // ~219×223 → ~1.96/1) but visibly too wide for portrait (21×27, front
  // ~219×277 → ~1.58/1), cropping the top/bottom off the thumbnail image.
  // Computed from *this* product's own front cover size rather than
  // hardcoded, same as CoverSpreadCanvas's own frontCoverAspectRatio.
  const frontSize = (product as any).front?.size;
  const spreadAspectRatio = frontSize ? (2 * frontSize.width) / frontSize.height : 2;
  // Square (21×21) products get their own reshot spread render — a portrait
  // (21×27) one stretched/cropped to the square ratio looks off — falling
  // back to the portrait thumbnail for any template that hasn't been
  // reshot yet. Checked via the front cover's own width/height ratio rather
  // than `product.id` — the main EU square hardcover's id is just "2" (see
  // bookCommons/product.ts), it doesn't contain "21x21" at all. Not an exact
  // width === height check either: every "square" product's front is a few
  // mm taller than wide (e.g. 219×223), while portrait products sit way
  // further off (219×277) — every square product's ratio is >= ~0.9, every
  // portrait one is <= ~0.79, so 0.85 cleanly separates the two.
  const isSquareFormat = !!frontSize && frontSize.width / frontSize.height > 0.85;

  const handleSelect = (templateId: string) => {
    setPageCoverTemplate(pageIndex, templateId);

    // setPageCoverTemplate commits the new layoutId into `book` state
    // immediately, but this page's on-canvas preview (Spreads.hooks.ts'
    // usePreviewPage) ignores that while EDIT_LAYOUT is active for it,
    // preferring the *machine's own* editLayout.layoutId instead — which
    // this click never touches, so it stays pointed at whatever layout was
    // showing before. That's why the change only became visible after
    // leaving edit mode (which drops editLayout entirely, falling back to
    // the real, already-updated page). Re-sending EDIT_LAYOUT with the
    // template's actual resolved layoutId keeps the two in sync so the
    // preview updates immediately, same as clicking a Classique layout
    // thumbnail already does via its own applyLayout/EDIT_LAYOUT dispatch.
    const template = getCoverTemplate(templateId);
    if (!template) return;
    const layouts = layoutById(bookModel.product.id);
    const frontLayoutId = template.layoutId ?? "coverFramedPhoto";
    const backLayoutId = layouts[`${frontLayoutId}Back`] ? `${frontLayoutId}Back` : frontLayoutId;
    const resolvedLayoutId = pageIndex === "backCover" ? backLayoutId : frontLayoutId;
    service.send("EDIT_LAYOUT", { pageIndex, layoutId: resolvedLayoutId });

    // Desktop's sidebar is docked beside the page grid — see
    // scrollBookPageIntoView's own doc comment. Same recipe as
    // PanelLayouts' own applyLayout (Classique tab); this is Thèmes' own
    // equivalent "apply" action.
    if (!isMobile) scrollBookPageIntoView(pageIndex);
  };

  const renderCell = (template: (typeof COVER_TEMPLATES)[number]) => {
    const isSelected = template.id === activeTemplate?.id;
    const thumbnail = (isSquareFormat && template.thumbnailSquare) || template.thumbnail;
    return (
      <li
        key={template.id}
        className={classNames(panelStyles.coverThemeCell, useCarousel && panelStyles.coverThemeCarouselCell)}
      >
        <button
          type="button"
          className={classNames(
            panelStyles.coverThemeButton,
            thumbnail && panelStyles.coverThemeButton_spread,
            isSelected && panelStyles.coverThemeButton_selected,
          )}
          style={thumbnail ? { aspectRatio: spreadAspectRatio } : { backgroundColor: template.backgroundColor }}
          onClick={() => handleSelect(template.id)}
          aria-pressed={isSelected}
        >
          {thumbnail ? (
            <img
              src={thumbnail}
              alt={template.label}
              className={panelStyles.textureThumb}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className={panelStyles.coverThemePreviewPhoto} />
          )}
          {isSelected && (
            // Same recipe as the Font tab's own selected-check badge
            // (PanelText.tsx's fontCarouselCheck) — small green circle
            // + white check, spring-in, top-right.
            <motion.span
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", damping: 25, stiffness: 450 }}
              className={panelStyles.fontCarouselCheck}
              aria-hidden
            >
              <Check size={11} strokeWidth={3} />
            </motion.span>
          )}
        </button>
      </li>
    );
  };

  // Mobile defaults to the same compact horizontal carousel PanelLayouts'
  // "Classique" tab uses — the expand toggle (shared with PanelLayouts, see
  // BookSidebar's onLayoutTabActiveChange) switches to the full vertical
  // scroll grid instead. Desktop is unaffected — always the vertical grid.
  return useCarousel ? (
    <div style={{ position: "relative" }}>
      <ul ref={themeScroll.ref} className={panelStyles.coverThemeCarousel}>
        {COVER_TEMPLATES.map((template) => renderCell(template))}
      </ul>
      <ScrollFadeEdges canScrollLeft={themeScroll.canScrollLeft} canScrollRight={themeScroll.canScrollRight} />
    </div>
  ) : (
    <div style={{ padding: "8px", ...(isMobile ? { overflowY: "auto" } : {}) }}>
      <ul className={classNames(panelStyles.coverThemeGrid, panelStyles.coverThemeGrid_wide)}>
        {COVER_TEMPLATES.map((template) => renderCell(template))}
      </ul>
    </div>
  );
};
