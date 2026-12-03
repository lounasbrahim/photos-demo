import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { useSelector } from "@xstate/react";
import { classNames } from "@hubside/ui";
import { ChevronDown, ChevronUp, Type, Palette, Highlighter, Bold, Italic, Minus, Plus, Check } from "lucide-react";
import { Skeleton, ScrollFadeEdges } from "@/components/atoms";
import { useHorizontalScrollEdges } from "@/components/hooks";
import {
  COVER_FONTS,
  TEXT_SIZES,
  PRINT_SAFE_COLORS,
  CUSTOM_TEXT_SIZE_PX_MIN,
  CUSTOM_TEXT_SIZE_PX_MAX,
  CUSTOM_TEXT_SIZE_PX_STEP,
  TEXT_OVERLAY_PADDING_MIN,
  TEXT_OVERLAY_PADDING_MAX,
  TEXT_OVERLAY_PADDING_STEP,
  TEXT_OVERLAY_OPACITY_MIN,
  TEXT_OVERLAY_OPACITY_MAX,
  TEXT_OVERLAY_OPACITY_STEP,
  TEXT_OVERLAY_WIDTH_MIN,
  TEXT_OVERLAY_WIDTH_MAX,
  TEXT_OVERLAY_WIDTH_STEP,
  resolveTextSizeScale,
  resolveTextOverlayPadding,
  resolveTextOverlayOpacity,
  resolveTextOverlayWidth,
  pxToTextScale,
  textScaleToPx,
  layoutById,
  DEFAULT_COVER_LAYOUT_FONT,
} from "@/locales/lib/bookCommons";
import { useBookData, useBookActions, useBookContext, useSidebarNavContext } from "../../Context";
import type { StyleTab } from "../../Context/sidebarNav.machine";
import type { PageIndex } from "../../types";
import { scrollBookPageIntoView } from "../../Layout/Spreads.hooks";
import { SidebarTabs } from "../SidebarTabs";
import { getTextSlotPosition } from "../../PageLayout/PageLayout.helpers";
import { pageIndexToPageType } from "../../PageLayout/pageIndexToPageType";
import panelStyles from "./Panels.module.css";

// Mobile cover's Design carousel has its own 4 Text sub-tabs (Text/Font/
// Colour/Overlay — see EditSidebar's textSubTab) — each mode shows just
// that slice, with no tab switcher of its own (that row already is one).
// "fontAll" bundles family+style+size together (one tab, matching the
// reference); "overlayAll" bundles the overlay box's colour+opacity+
// padding+width the same way. Omitted (desktop, or a content page's
// standalone Text tab) keeps the original all-in-one-panel, 3-internal-tabs
// behaviour.
// Matches the style-tab slide's own `transition={{ duration: 0.22 }}` below
// (plus a little slack) — the point of this delay is to guarantee the real
// font-loading check below never starts before that animation is done.
const TAB_SLIDE_DURATION_MS = 260;

// Enough cells to fill the carousel's visible width/height without
// overdoing it — exact count doesn't matter much since it's a scrolling
// grid either way.
const FONT_SKELETON_COUNT = 12;

/**
 * Same grid/cell shape as the real font carousel below (.fontCarousel/
 * .fontCarouselOption), just with two Skeleton bars in place of the name/
 * sample text — swapping this for the real carousel once fonts are ready
 * doesn't shift anything, unlike a centered spinner replacing the whole
 * block would.
 */
const FontCarouselSkeleton = ({ expanded }: { expanded: boolean }) => (
  <ul className={classNames(panelStyles.fontCarousel, expanded && panelStyles.fontCarousel_expanded)}>
    {Array.from({ length: FONT_SKELETON_COUNT }, (_, i) => (
      <li key={i}>
        <div className={panelStyles.fontCarouselOption}>
          <Skeleton width="70%" height={15} />
          <Skeleton width="28%" height={12} style={{ marginTop: 4 }} />
        </div>
      </li>
    ))}
  </ul>
);

// PanelText re-renders on every keystroke in the title textarea (setPageText,
// always mounted alongside whichever style tab is active), which used to
// re-render every inline-JSX font/colour swatch too (COVER_FONTS is 57
// items, PRINT_SAFE_COLORS 48) for a reason unrelated to fonts/colours —
// same bug class as PrintUnit's PrintItemCard and BookSidebar's photo
// cells, just needing extraction into real components first since these
// were built as raw JSX inside `.map()` rather than a named component.
// `font`/`color` are always the same reference/value across renders (both
// come from module-level constant arrays, never recreated), so only
// `isSelected`/`selected` need comparing — `onSelect` is deliberately
// excluded, same reasoning as every other fix like this this session.
type FontCarouselOptionProps = {
  font: (typeof COVER_FONTS)[number];
  isSelected: boolean;
  onSelect: () => void;
};
const fontCarouselOptionPropsEqual = (prev: FontCarouselOptionProps, next: FontCarouselOptionProps) =>
  prev.font === next.font && prev.isSelected === next.isSelected;

const FontCarouselOption = memo(({ font, isSelected, onSelect }: FontCarouselOptionProps) => (
  <li>
    <button
      type="button"
      aria-pressed={isSelected}
      className={classNames(
        panelStyles.fontCarouselOption,
        isSelected && panelStyles.fontCarouselOption_selected,
      )}
      onClick={onSelect}
    >
      <span className={panelStyles.fontCarouselName} style={{ fontFamily: font.css }}>
        {font.label}
      </span>
      <span className={panelStyles.fontCarouselSample} style={{ fontFamily: font.css }}>
        Aa
      </span>
      {isSelected && (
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
), fontCarouselOptionPropsEqual);

type ColorSwatchProps = { color: string; selected: boolean; onSelect: () => void };
const colorSwatchPropsEqual = (prev: ColorSwatchProps, next: ColorSwatchProps) =>
  prev.color === next.color && prev.selected === next.selected;

const ColorSwatch = memo(({ color, selected, onSelect }: ColorSwatchProps) => (
  <button
    type="button"
    className={classNames(panelStyles.colorSwatch, selected && panelStyles.colorSwatch_selected)}
    style={{ backgroundColor: color }}
    onClick={onSelect}
    aria-label={color}
    aria-pressed={selected}
  />
), colorSwatchPropsEqual);

type TextMode = "text" | "fontAll" | "fontColour" | "overlayAll";
type Props = {
  pageIndex: PageIndex;
  mode?: TextMode;
  textIndex?: number;
  // Owned by CoverEditorScreen/PageEditorScreen (their own isLayoutExpanded,
  // flipped by panelWrap's own swipe-up/down gesture and its expand
  // button), threaded down through EditSidebar as a plain prop — same
  // contract as PanelLayouts'/PanelMyAlbums' own isExpanded. Swaps the font/
  // colour/overlay-colour carousels below from their compact mobile row to
  // a full vertical grid, same as Layout/Photos/Background already do.
  isExpanded?: boolean;
};

// Same slide direction convention as PanelBackground's own Couleur/Motif
// switch: moving right in tab order enters from the right and exits left,
// moving left does the reverse.
const styleTabSlideVariants = {
  enter: (direction: number) => ({ x: direction > 0 ? "100%" : "-100%", opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction > 0 ? "-100%" : "100%", opacity: 0 }),
};

const toPlainText = (html: string) =>
  html.replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "");

const MAX_LINES = 5;
const MAX_LINE_CHARS = 125;
const toHtml = (plain: string) =>
  plain.split("\n").slice(0, MAX_LINES).map((l) => l.slice(0, MAX_LINE_CHARS)).join("<br>");

export const PanelText = ({ pageIndex, mode, textIndex = 0, isExpanded = false }: Props) => {
  const { t } = useTranslation("print");
  const isMobile = useMedia("(max-width: 1023px)");
  const useCarousel = isMobile && !isExpanded;
  // Edge fades for the two real .fontCarousel instances below (mode
  // "fontAll"'s own carousel, and mode !=="fontAll"'s mobile-only one) —
  // each is its own DOM element, so each gets its own hook instance. The
  // FontCarouselSkeleton above renders a *third* .fontCarousel (its own
  // loading placeholder) that doesn't need this — nothing to scroll to on
  // a skeleton.
  const fontAllScroll = useHorizontalScrollEdges<HTMLUListElement>();
  const fontMobileScroll = useHorizontalScrollEdges<HTMLUListElement>();
  // Same idea for the two .colorGrid_carousel instances further below
  // (the text-colour grid, and the overlay-colour grid).
  const textColorScroll = useHorizontalScrollEdges<HTMLDivElement>();
  const overlayColorScroll = useHorizontalScrollEdges<HTMLDivElement>();
  const { allPages } = useBookData();
  const {
    setPageText,
    setPageFontFamily,
    setPageFontSize,
    setPageTextColor,
    setPageFontWeight,
    setPageFontStyle,
    setPageTextOverlayColor,
    setPageTextOverlayPadding,
    setPageTextOverlayOpacity,
    setPageTextOverlayWidth,
  } = useBookActions();
  const { bookModel, shareToken, sharePermission } = useBookContext();
  const { service: sidebarNavService } = useSidebarNavContext();
  const setTextFocused = (value: boolean) => sidebarNavService.send({ type: "SET_TEXT_FOCUSED", value });
  // Desktop's sidebar is docked beside the page grid — see
  // scrollBookPageIntoView's own doc comment. Only wraps the *discrete*
  // pick actions (weight/style toggle, font/size/colour pick) — not
  // setPageText's own onChange (fires on every keystroke) or the
  // opacity/padding/width sliders, where re-scrolling on every tick would
  // be exactly the kind of jank this is meant to avoid.
  const withScroll =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      fn(...args);
      if (!isMobile) scrollBookPageIntoView(pageIndex);
    };
  const handleSetFontFamily = withScroll(setPageFontFamily);
  const handleSetFontSize = withScroll(setPageFontSize);
  const handleSetTextColor = withScroll(setPageTextColor);
  const handleSetFontWeight = withScroll(setPageFontWeight);
  const handleSetFontStyle = withScroll(setPageFontStyle);
  const handleSetTextOverlayColor = withScroll(setPageTextOverlayColor);
  // "add_photos" guests may reword text but the font/colour/background
  // controls below stay locked server-side (PAGE_STRUCTURE_KEYS) — hide
  // them rather than show controls that would get silently rejected.
  const canEditStyle = !shareToken || sharePermission === "edit";
  const page = allPages[pageIndex];
  const title = page.texts?.[textIndex] ?? "";
  // Softcover's spine is a thin dos-carré-collé strip, permanently too
  // narrow for legible title text — same rule as book-renderer's Spine.tsx
  // and this file's own getSpineTextInfo (never page-count-dependent).
  // Surfaced here (not just silently blank on the spine) since this is
  // where the title actually gets typed.
  const isSoftcoverSpine = pageIndex === "frontCover" && bookModel.product.id.startsWith("softcover-");
  // An explicit Text > Police/Taille pick always wins; with none, this
  // layout's own default font applies (see DEFAULT_COVER_LAYOUT_FONT) — same
  // fallback rule as the live canvas (EditorPageLayout), so the panel shows
  // what's actually rendered instead of a generic Poppins/M placeholder.
  const defaultFont = DEFAULT_COVER_LAYOUT_FONT[page.layout.id];
  const activeFont = page.fontFamily ?? defaultFont?.fontFamily ?? null;
  const activeSize = page.fontSize ?? defaultFont?.fontSize ?? "md";
  const textScale = resolveTextSizeScale(page.fontSize ?? defaultFont?.fontSize ?? null);
  const activeColor = page.textColor ?? null;
  const isBold = (page.fontWeight ?? defaultFont?.fontWeight) === "bold";
  const isItalic = (page.fontStyle ?? defaultFont?.fontStyle) === "italic";
  const activeOverlayColor = page.textOverlayColor ?? null;
  const overlayPadding = resolveTextOverlayPadding(page.textOverlayPadding);
  const overlayOpacity = resolveTextOverlayOpacity(page.textOverlayOpacity);

  const layouts = layoutById(bookModel.product.id);
  const textDesc = layouts[page.layout.id]?.texts?.[textIndex];
  const canvasSize = (bookModel.product as any)[pageIndexToPageType(pageIndex)]?.size;
  const isCenterOverlay = page.layout.id === "coverPhotoCenterText";
  const baseOverlayWidth = isCenterOverlay
    ? 100
    : textDesc && canvasSize
      ? parseFloat(getTextSlotPosition(textDesc, canvasSize).width)
      : 100;
  const overlayWidth = resolveTextOverlayWidth(page.textOverlayWidth, baseOverlayWidth);

  const selectedFontMetadata = COVER_FONTS.find((f) => f.id === (activeFont ?? "poppins"));

  // The font carousel below live-styles every COVER_FONTS entry (currently
  // ~50) with its real `font.css` family — real, non-trivial style-recalc/
  // layout work on ~100 text nodes, and each family that's still mid-download
  // when it gets applied swaps in (forcing another reflow of that cell)
  // whenever its file actually arrives. Landing either of those in the same
  // frame(s) as this panel's slide-in transition is what reads as the font
  // tab "lagging a bit". So instead of applying every family's style up
  // front and letting the browser's own swap-ins land whenever they land,
  // this waits for the slide to actually finish, then for the browser's real
  // `document.fonts.ready` (every family COVER_FONTS references either
  // already loaded or failed — see useLoadCoverFonts, which explicitly
  // requests every one of them the moment the editor mounts, well before
  // this tab is ever opened) before revealing the carousel at all. A loader
  // covers that (typically brief, since useLoadCoverFonts already gave every
  // family a head start) gap instead of showing unstyled placeholder text.
  const [isFontsReady, setIsFontsReady] = useState(false);
  useEffect(() => {
    if (isFontsReady) return;
    let cancelled = false;
    const timeout = setTimeout(() => {
      document.fonts.ready.then(() => {
        if (!cancelled) setIsFontsReady(true);
      });
    }, TAB_SLIDE_DURATION_MS);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const canBold = selectedFontMetadata?.supportsBold ?? false;
  const canItalic = selectedFontMetadata?.supportsItalic ?? false;

  // styleTab/styleTabDirection now live in sidebarNavMachine (see
  // Context/sidebarNav.machine.ts) alongside the rest of the sidebar's
  // navigation state.
  const styleTab = useSelector(sidebarNavService, (s) => s.context.styleTab);
  const styleTabDirection = useSelector(sidebarNavService, (s) => s.context.styleTabDirection);
  const switchStyleTab = (tab: StyleTab) => sidebarNavService.send({ type: "SWITCH_STYLE_TAB", tab });
  const [isFontMenuOpen, setIsFontMenuOpen] = useState(false);
  const [overlayColorsExpanded, setOverlayColorsExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const focusTextareaNow = () => {
    // Deliberately RESET_STYLE_TAB_FOR_FOCUS, not switchStyleTab("font") —
    // preserves a pre-existing quirk where this particular jump-to-Font
    // never animated a slide direction (see that event's own comment).
    sidebarNavService.send("RESET_STYLE_TAB_FOR_FOCUS");
    const tryFocus = () => {
      const el = textareaRef.current;
      if (!el) return false;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      return true;
    };
    requestAnimationFrame(() => {
      if (!tryFocus()) {
        setTimeout(tryFocus, 100);
        setTimeout(tryFocus, 300);
      }
    });
  };

  // Desktop/mobile-cover: EditSidebar (and PrintBookText) bump
  // focusTextareaRequestId on the sidebarNav machine instead of calling
  // focusTextarea directly, since this component's tab content is wrapped in
  // an ancestor AnimatePresence mode="popLayout" — it may not mount until well
  // after that counter changes (whichever tab was showing before has to
  // finish exiting first). A level-triggered comparison (not a subscription)
  // is what makes this immune to that late mount — deliberately no
  // dependency array, so it re-checks on whichever render actually has a
  // mounted textarea, not just the first one. Same pattern as
  // bookEditor.machine's photoPromptPulse counter.
  const focusTextareaRequestId = useSelector(sidebarNavService, (s) => s.context.focusTextareaRequestId);
  const lastSeenFocusRequestRef = useRef<number | null>(null);
  useEffect(() => {
    if (lastSeenFocusRequestRef.current === null) {
      lastSeenFocusRequestRef.current = focusTextareaRequestId;
      focusTextareaNow();
    } else if (focusTextareaRequestId !== lastSeenFocusRequestRef.current) {
      lastSeenFocusRequestRef.current = focusTextareaRequestId;
      focusTextareaNow();
    }
  });
  const fontMenuRef = useRef<HTMLDivElement>(null);
  const fontMenuListRef = useRef<HTMLUListElement>(null);
  // The font dropdown is portaled straight to <body> (see the render below)
  // — the sidebar's own scrollable panel area (BookSidebar.tsx's .accordion,
  // `overflow: hidden`) was clipping the list partway down whenever the
  // Font button sat low enough in the panel, cutting off the last option(s)
  // instead of the panel scrolling far enough to reveal them. `position:
  // fixed` computed from the button's own rect sidesteps that clipping
  // entirely, at the cost of needing to track that rect ourselves.
  const [fontMenuPosition, setFontMenuPosition] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!isFontMenuOpen) return;
    const updatePosition = () => {
      const btn = fontMenuRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      setFontMenuPosition({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    };
    updatePosition();
    // Capture phase: catches scroll on the sidebar's own scrollable
    // ancestor too, not just window-level scrolling (scroll events don't
    // bubble, but they do reach capture-phase listeners on ancestors).
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [isFontMenuOpen]);

  // Local state for numeric inputs to allow typing partial values without immediate clamping
  const [localTextSize, setLocalTextSize] = useState<string>("");
  const [localOpacity, setLocalOpacity] = useState<string>("");
  const [localPadding, setLocalPadding] = useState<string>("");
  const [localWidth, setLocalWidth] = useState<string>("");

  useEffect(() => { setLocalTextSize(String(textScaleToPx(textScale))); }, [textScale]);
  useEffect(() => { setLocalOpacity(String(overlayOpacity)); }, [overlayOpacity]);
  useEffect(() => { setLocalPadding(String(overlayPadding)); }, [overlayPadding]);
  useEffect(() => { setLocalWidth(String(Math.round(overlayWidth))); }, [overlayWidth]);

  useEffect(() => {
    if (!isFontMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      // The menu itself is portaled to <body> (see render below), so it's
      // no longer a DOM descendant of fontMenuRef — has to be checked
      // separately, or clicking any option would immediately "outside
      // click" close the menu before its own onClick got to run.
      if (fontMenuRef.current?.contains(target)) return;
      if (fontMenuListRef.current?.contains(target)) return;
      setIsFontMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isFontMenuOpen]);

  // A granular mode (mobile cover's Design carousel) shows exactly one
  // slice of content and no tab switcher at all — the carousel above is
  // already the switcher. Omitted (desktop, or a content page's own Text
  // tab) keeps the original single panel with its own font/colour/
  // background tabs.
  const isGranular = mode !== undefined;
  const styleTabs = [
    { id: "font", label: t("book_sidebar.tabPanels.text.font_label", "Font"), icon: <Type size={16} /> },
    { id: "color", label: t("book_sidebar.tabPanels.text.color_label", "Colour"), icon: <Palette size={16} /> },
    { id: "background", label: t("book_sidebar.tabPanels.text.background_label", "Background"), icon: <Highlighter size={16} /> },
  ];

  // "fontAll"/"fontColour"/"overlayAll" each show only their own slice
  // ("text" returns early above, its own full-bleed textarea) — undefined
  // (desktop / a content page's own Text tab) shows everything together,
  // as before.
  const showTextarea = mode === undefined;
  const showFont = mode === undefined ? styleTab === "font" : mode === "fontAll";
  const showFontSize = mode === undefined ? styleTab === "font" : mode === "fontAll";
  const showColor = mode === undefined ? styleTab === "color" : mode === "fontColour";
  const showOverlayColor = mode === undefined ? styleTab === "background" : mode === "overlayAll";
  const showOverlaySize = mode === undefined ? styleTab === "background" : mode === "overlayAll";

  // TextEditorScreen's own "Text" tab: the textarea itself is the whole
  // tab content (no label, no border/box), sized to MAX_LINES (2) rather
  // than stretched to fill the tab area. Same value/onChange/onKeyDown
  // rules as the regular textarea below — only the presentation differs.
  if (mode === "text") {
    return (
      <textarea
        ref={textareaRef}
        id="page-text-input"
        className={panelStyles.textInput_fullBleed}
        value={toPlainText(title)}
        // Same hint the canvas itself already shows for an empty cover
        // title slot (PrintBookText.tsx's own isCoverSlot placeholder) —
        // this textarea had none of its own before, so an empty title
        // just looked like a blank box until you noticed the canvas
        // behind it.
        placeholder={t("print:book_editor.default_title", "Mon titre")}
        rows={MAX_LINES}
        onChange={(e) => setPageText(pageIndex, textIndex, toHtml(e.target.value))}
        onKeyDown={(e) => {
          const ta = e.currentTarget;
          const val = ta.value;
          const lines = val.split("\n");
          if (e.key === "Enter" && lines.length >= MAX_LINES) { e.preventDefault(); return; }
          // Block printable characters when the current line is at the per-line limit.
          if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
            const cur = ta.selectionStart ?? 0;
            const lineStart = val.lastIndexOf("\n", cur - 1) + 1;
            const lineEnd = val.indexOf("\n", cur);
            const lineLen = (lineEnd === -1 ? val.length : lineEnd) - lineStart;
            if (lineLen >= MAX_LINE_CHARS) e.preventDefault();
          }
        }}
        onFocus={() => setTextFocused(true)}
        onBlur={() => setTextFocused(false)}
      />
    );
  }

  return (
    <div>
      {showTextarea && (
        <div style={{ padding: "8px" }}>
          <label className={panelStyles.fieldLabel} htmlFor="page-text-input">
            {t("book_sidebar.tabPanels.text.title_label", "Text")}
          </label>
          <textarea
            ref={textareaRef}
            id="page-text-input"
            className={panelStyles.textInput}
            value={toPlainText(title)}
            rows={3}
            onChange={(e) => setPageText(pageIndex, textIndex, toHtml(e.target.value))}
            onKeyDown={(e) => {
              const ta = e.currentTarget;
              const val = ta.value;
              const lines = val.split("\n");
              if (e.key === "Enter" && lines.length >= MAX_LINES) { e.preventDefault(); return; }
              // Block printable characters when the current line is at the per-line limit.
              if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
                const cur = ta.selectionStart ?? 0;
                const lineStart = val.lastIndexOf("\n", cur - 1) + 1;
                const lineEnd = val.indexOf("\n", cur);
                const lineLen = (lineEnd === -1 ? val.length : lineEnd) - lineStart;
                if (lineLen >= MAX_LINE_CHARS) e.preventDefault();
              }
            }}
            onFocus={() => setTextFocused(true)}
            onBlur={() => setTextFocused(false)}
          />
          {isSoftcoverSpine && (
            <p className={panelStyles.softcoverSpineNote}>
              {t(
                "book_sidebar.tabPanels.text.softcover_spine_note",
                "Softcover books print without a title on the spine — switch to hardcover if you'd like your title there.",
              )}
            </p>
          )}
        </div>
      )}

      {canEditStyle && !isGranular && (
      <div style={{ marginTop: 16 }}>
        <SidebarTabs tabs={styleTabs} activeTab={styleTab} onChange={(id) => switchStyleTab(id as StyleTab)} variant="segmented" />
      </div>
      )}

      {canEditStyle && (
      <div style={{ marginTop: isGranular ? 0 : 12, padding: "8px", position: "relative", overflow: "hidden" }}>
      <AnimatePresence mode="popLayout" initial={false} custom={styleTabDirection}>
      <motion.div
        key={styleTab}
        custom={styleTabDirection}
        variants={styleTabSlideVariants}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{ duration: 0.22, ease: "easeInOut" }}
      >
        {/* Mobile Font tab (TextEditorScreen): style + size together, no
            labels, a stepper instead of a S/M/L grid + separate custom-size
            slider — matches the reference exactly. Font family carousel
            comes after (see below), not before, unlike the desktop order. */}
        {showFont && mode === "fontAll" && (
          <div className={panelStyles.styleSizeRow}>
            {(canBold || canItalic) && (
              <div className={panelStyles.styleToggleGroup}>
                {canBold && (
                  <button
                    type="button"
                    className={classNames(panelStyles.styleToggleBtn, isBold && panelStyles.styleToggleBtn_selected)}
                    onClick={() => handleSetFontWeight(pageIndex, isBold ? "normal" : "bold")}
                    aria-pressed={isBold}
                    aria-label={t("book_sidebar.tabPanels.text.bold", "Bold")}
                  >
                    <Bold size={18} />
                  </button>
                )}
                {canItalic && (
                  <button
                    type="button"
                    className={classNames(panelStyles.styleToggleBtn, isItalic && panelStyles.styleToggleBtn_selected)}
                    onClick={() => handleSetFontStyle(pageIndex, isItalic ? "normal" : "italic")}
                    aria-pressed={isItalic}
                    aria-label={t("book_sidebar.tabPanels.text.italic", "Italic")}
                  >
                    <Italic size={18} />
                  </button>
                )}
              </div>
            )}
            <input
              type="range"
              className={panelStyles.slider}
              min={CUSTOM_TEXT_SIZE_PX_MIN}
              max={CUSTOM_TEXT_SIZE_PX_MAX}
              step={CUSTOM_TEXT_SIZE_PX_STEP}
              value={textScaleToPx(textScale)}
              onChange={(e) => setPageFontSize(pageIndex, String(pxToTextScale(Number(e.target.value))))}
              aria-label={t("book_sidebar.tabPanels.text.size_label", "Size")}
            />
            <div className={panelStyles.sizeStepper}>
              <button
                type="button"
                className={panelStyles.sizeStepperBtn}
                onClick={() => handleSetFontSize(
                  pageIndex,
                  String(pxToTextScale(Math.max(CUSTOM_TEXT_SIZE_PX_MIN, textScaleToPx(textScale) - CUSTOM_TEXT_SIZE_PX_STEP))),
                )}
                aria-label={t("book_sidebar.tabPanels.text.size_decrease", "Decrease size")}
              >
                <Minus size={16} />
              </button>
              <span className={panelStyles.sizeStepperValue}>{textScaleToPx(textScale)}</span>
              <button
                type="button"
                className={panelStyles.sizeStepperBtn}
                onClick={() => handleSetFontSize(
                  pageIndex,
                  String(pxToTextScale(Math.min(CUSTOM_TEXT_SIZE_PX_MAX, textScaleToPx(textScale) + CUSTOM_TEXT_SIZE_PX_STEP))),
                )}
                aria-label={t("book_sidebar.tabPanels.text.size_increase", "Increase size")}
              >
                <Plus size={16} />
              </button>
            </div>
          </div>
        )}

        {showFont && mode === "fontAll" && (
          isFontsReady ? (
            // Font family carousel — after style/size for this mode. Expanded
            // (!useCarousel): same cards, laid out as a vertical wrapping grid
            // instead of a horizontally-scrolling 2-row strip — see
            // .fontCarousel_expanded's own comment.
            <div style={{ position: "relative", marginTop: 16 }}>
              <ul
                ref={fontAllScroll.ref}
                className={classNames(panelStyles.fontCarousel, !useCarousel && panelStyles.fontCarousel_expanded)}
              >
                {COVER_FONTS.map((font) => (
                  <FontCarouselOption
                    key={font.id}
                    font={font}
                    isSelected={(activeFont ?? "poppins") === font.id}
                    onSelect={() => handleSetFontFamily(pageIndex, font.id)}
                  />
                ))}
              </ul>
              {useCarousel && (
                <ScrollFadeEdges
                  canScrollLeft={fontAllScroll.canScrollLeft}
                  canScrollRight={fontAllScroll.canScrollRight}
                />
              )}
            </div>
          ) : (
            <div style={{ marginTop: 16 }}>
              <FontCarouselSkeleton expanded={!useCarousel} />
            </div>
          )
        )}

        {showFont && mode !== "fontAll" && (
          <>
            <p className={panelStyles.fieldLabel}>
              {t("book_sidebar.tabPanels.text.font_label", "Font")}
            </p>
            {isMobile ? (
              // Mobile: every font fits in a 2-row carousel, picked
              // directly — no dropdown to open first.
              isFontsReady ? (
                <div style={{ position: "relative" }}>
                  <ul ref={fontMobileScroll.ref} className={panelStyles.fontCarousel}>
                    {COVER_FONTS.map((font) => (
                      <FontCarouselOption
                        key={font.id}
                        font={font}
                        isSelected={(activeFont ?? "poppins") === font.id}
                        onSelect={() => handleSetFontFamily(pageIndex, font.id)}
                      />
                    ))}
                  </ul>
                  <ScrollFadeEdges
                    canScrollLeft={fontMobileScroll.canScrollLeft}
                    canScrollRight={fontMobileScroll.canScrollRight}
                  />
                </div>
              ) : (
                <FontCarouselSkeleton expanded={false} />
              )
            ) : (
              <div className={panelStyles.fontSelectWrapper} ref={fontMenuRef}>
                <button
                  type="button"
                  className={panelStyles.fontSelectButton}
                  style={{ fontFamily: selectedFontMetadata?.css }}
                  onClick={() => setIsFontMenuOpen((open) => !open)}
                  aria-haspopup="listbox"
                  aria-expanded={isFontMenuOpen}
                >
                  {selectedFontMetadata?.label}
                  <ChevronDown size={16} className={panelStyles.fontSelectIcon} />
                </button>
                {isFontMenuOpen && fontMenuPosition && createPortal(
                  <ul
                    ref={fontMenuListRef}
                    className={panelStyles.fontSelectMenu}
                    role="listbox"
                    style={{
                      position: "fixed",
                      top: fontMenuPosition.top,
                      left: fontMenuPosition.left,
                      width: fontMenuPosition.width,
                    }}
                  >
                    {COVER_FONTS.map((font) => (
                      <li key={font.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={(activeFont ?? "poppins") === font.id}
                          className={classNames(
                            panelStyles.fontSelectOption,
                            (activeFont ?? "poppins") === font.id && panelStyles.fontSelectOption_selected,
                          )}
                          style={{ fontFamily: font.css }}
                          onClick={() => {
                            handleSetFontFamily(pageIndex, font.id);
                            setIsFontMenuOpen(false);
                          }}
                        >
                          {font.label}
                        </button>
                      </li>
                    ))}
                  </ul>,
                  document.body,
                )}
              </div>
            )}

            {(canBold || canItalic) && (
              <>
                <p className={panelStyles.fieldLabel} style={{ marginTop: 16 }}>
                  {t("book_sidebar.tabPanels.text.style_label", "Style")}
                </p>
                <div className={panelStyles.styleToggleGrid}>
                  {canBold && (
                    <button
                      type="button"
                      className={classNames(panelStyles.sizeOption, isBold && panelStyles.sizeOption_selected)}
                      onClick={() => handleSetFontWeight(pageIndex, isBold ? "normal" : "bold")}
                      aria-pressed={isBold}
                      aria-label={t("book_sidebar.tabPanels.text.bold", "Bold")}
                    >
                      <Bold size={16} />
                    </button>
                  )}
                  {canItalic && (
                    <button
                      type="button"
                      className={classNames(panelStyles.sizeOption, isItalic && panelStyles.sizeOption_selected)}
                      onClick={() => handleSetFontStyle(pageIndex, isItalic ? "normal" : "italic")}
                      aria-pressed={isItalic}
                      aria-label={t("book_sidebar.tabPanels.text.italic", "Italic")}
                    >
                      <Italic size={16} />
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {showFontSize && mode !== "fontAll" && (
          <>
            <p className={panelStyles.fieldLabel} style={{ marginTop: showFont ? 16 : 0 }}>
              {t("book_sidebar.tabPanels.text.size_label", "Size")}
            </p>
            <div className={panelStyles.sizeGrid}>
              {TEXT_SIZES.map((size) => (
                <button
                  key={size.id}
                  type="button"
                  className={classNames(
                    panelStyles.sizeOption,
                    activeSize === size.id && panelStyles.sizeOption_selected,
                  )}
                  onClick={() => handleSetFontSize(pageIndex, size.id)}
                >
                  {size.label}
                </button>
              ))}
            </div>

            <p className={panelStyles.fieldLabel} style={{ marginTop: 16 }}>
              {t("book_sidebar.tabPanels.text.custom_size_label", "Custom size")}
            </p>
            <div className={panelStyles.sliderRow}>
              <input
                type="range"
                className={panelStyles.slider}
                min={CUSTOM_TEXT_SIZE_PX_MIN}
                max={CUSTOM_TEXT_SIZE_PX_MAX}
                step={CUSTOM_TEXT_SIZE_PX_STEP}
                value={textScaleToPx(textScale)}
                onChange={(e) => setPageFontSize(pageIndex, String(pxToTextScale(Number(e.target.value))))}
              />
              <input
                type="number"
                className={panelStyles.sliderInput}
                min={CUSTOM_TEXT_SIZE_PX_MIN}
                max={CUSTOM_TEXT_SIZE_PX_MAX}
                step={CUSTOM_TEXT_SIZE_PX_STEP}
                value={localTextSize}
                onChange={(e) => {
                  setLocalTextSize(e.target.value);
                  const val = Number(e.target.value);
                  if (e.target.value !== "" && !isNaN(val) && val >= CUSTOM_TEXT_SIZE_PX_MIN && val <= CUSTOM_TEXT_SIZE_PX_MAX) {
                    setPageFontSize(pageIndex, String(pxToTextScale(val)));
                  }
                }}
                onBlur={() => {
                  const val = Math.max(CUSTOM_TEXT_SIZE_PX_MIN, Math.min(CUSTOM_TEXT_SIZE_PX_MAX, Number(localTextSize) || CUSTOM_TEXT_SIZE_PX_MIN));
                  setLocalTextSize(String(val));
                  setPageFontSize(pageIndex, String(pxToTextScale(val)));
                }}
              />
            </div>
          </>
        )}

        {showColor && (
          <div style={{ position: "relative" }}>
            <div
              ref={textColorScroll.ref}
              className={classNames(
                panelStyles.colorGrid,
                useCarousel && panelStyles.colorGrid_carousel,
                useCarousel && panelStyles.colorGrid_carousel_3row,
              )}
            >
              {PRINT_SAFE_COLORS.map((color) => (
                <ColorSwatch
                  key={color}
                  color={color}
                  selected={activeColor === color}
                  onSelect={() => handleSetTextColor(pageIndex, color)}
                />
              ))}
            </div>
            {useCarousel && (
              <ScrollFadeEdges
                canScrollLeft={textColorScroll.canScrollLeft}
                canScrollRight={textColorScroll.canScrollRight}
              />
            )}
          </div>
        )}

        {showOverlayColor && (
          <>
            {mode !== "overlayAll" && (
              <p className={panelStyles.fieldLabel}>
                {t("book_sidebar.tabPanels.background.overlay_color_label", "Overlay colour")}
              </p>
            )}
            {/* Unlike Layout/Photos/Background/the text-colour grid above,
                this one stays a horizontal carousel even once the panel
                itself is expanded — just a taller one (5 rows instead of
                1), rather than switching to a full vertical grid. Mobile
                either way shows every colour directly (nothing to expand/
                collapse there); only desktop keeps its own collapsed-grid +
                "see all colours" toggle below, unrelated to panelWrap's own
                expand state. */}
            <div style={{ position: "relative" }}>
              <div
                ref={overlayColorScroll.ref}
                className={classNames(
                  panelStyles.colorGrid,
                  isMobile && panelStyles.colorGrid_carousel,
                  isMobile && !useCarousel && panelStyles.colorGrid_carousel_5row,
                  !isMobile && !overlayColorsExpanded && panelStyles.colorGrid_collapsed,
                )}
              >
                <button
                  type="button"
                  className={classNames(
                    panelStyles.colorSwatch,
                    panelStyles.colorSwatch_none,
                    activeOverlayColor === "transparent" && panelStyles.colorSwatch_selected,
                  )}
                  onClick={() => handleSetTextOverlayColor(pageIndex, "transparent")}
                  aria-label={t("book_sidebar.tabPanels.background.overlay_none", "None")}
                  aria-pressed={activeOverlayColor === "transparent"}
                />
                {(isMobile || overlayColorsExpanded ? PRINT_SAFE_COLORS : PRINT_SAFE_COLORS.slice(0, 17)).map((color) => (
                  <ColorSwatch
                    key={color}
                    color={color}
                    selected={activeOverlayColor === color}
                    onSelect={() => handleSetTextOverlayColor(pageIndex, color)}
                  />
                ))}
              </div>
              {isMobile && (
                <ScrollFadeEdges
                  canScrollLeft={overlayColorScroll.canScrollLeft}
                  canScrollRight={overlayColorScroll.canScrollRight}
                />
              )}
            </div>
            {!isMobile && (
              <div className={panelStyles.expandColorsRow}>
                <button
                  type="button"
                  className={panelStyles.expandColorsButton}
                  onClick={() => setOverlayColorsExpanded((v) => !v)}
                >
                  {overlayColorsExpanded
                    ? t("book_sidebar.tabPanels.background.colors_collapse", "Voir moins")
                    : t("book_sidebar.tabPanels.background.colors_expand", "Voir toutes les couleurs")}
                  {overlayColorsExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>
            )}
          </>
        )}

        {showOverlaySize && (
          <>
            {/* .overlaySliderField wraps each label+slider+input group so
                short-viewport screens (@media max-height, see
                Panels.module.css) can lay all three out on one row instead
                of the label sitting above — the spacing between groups
                (moved here from the <p>'s own inline style) stays a
                wrapper-level margin either way. */}
            <div className={panelStyles.overlaySliderField} style={{ marginTop: showOverlayColor ? 16 : 0 }}>
              <p className={panelStyles.fieldLabel}>
                {t("book_sidebar.tabPanels.background.overlay_opacity_label", "Opacity")}
              </p>
              <div className={panelStyles.sliderRow}>
                <input
                  type="range"
                  className={panelStyles.slider}
                  min={TEXT_OVERLAY_OPACITY_MIN}
                  max={TEXT_OVERLAY_OPACITY_MAX}
                  step={TEXT_OVERLAY_OPACITY_STEP}
                  value={overlayOpacity}
                  disabled={activeOverlayColor === "transparent"}
                  onChange={(e) => setPageTextOverlayOpacity(pageIndex, e.target.value)}
                />
                <input
                  type="number"
                  className={panelStyles.sliderInput}
                  min={TEXT_OVERLAY_OPACITY_MIN}
                  max={TEXT_OVERLAY_OPACITY_MAX}
                  step={TEXT_OVERLAY_OPACITY_STEP}
                  value={localOpacity}
                  disabled={activeOverlayColor === "transparent"}
                  onChange={(e) => {
                    setLocalOpacity(e.target.value);
                    const val = Number(e.target.value);
                    if (e.target.value !== "" && !isNaN(val) && val >= TEXT_OVERLAY_OPACITY_MIN && val <= TEXT_OVERLAY_OPACITY_MAX) {
                      setPageTextOverlayOpacity(pageIndex, String(val));
                    }
                  }}
                  onBlur={() => {
                    const val = Math.max(TEXT_OVERLAY_OPACITY_MIN, Math.min(TEXT_OVERLAY_OPACITY_MAX, Number(localOpacity) || TEXT_OVERLAY_OPACITY_MIN));
                    setLocalOpacity(String(val));
                    setPageTextOverlayOpacity(pageIndex, String(val));
                  }}
                />
              </div>
            </div>

            <div className={panelStyles.overlaySliderField} style={{ marginTop: 16 }}>
              <p className={panelStyles.fieldLabel}>
                {t("book_sidebar.tabPanels.background.overlay_padding_label", "Padding")}
              </p>
              <div className={panelStyles.sliderRow}>
                <input
                  type="range"
                  className={panelStyles.slider}
                  min={TEXT_OVERLAY_PADDING_MIN}
                  max={TEXT_OVERLAY_PADDING_MAX}
                  step={TEXT_OVERLAY_PADDING_STEP}
                  value={overlayPadding}
                  onChange={(e) => setPageTextOverlayPadding(pageIndex, e.target.value)}
                />
                <input
                  type="number"
                  className={panelStyles.sliderInput}
                  min={TEXT_OVERLAY_PADDING_MIN}
                  max={TEXT_OVERLAY_PADDING_MAX}
                  step={TEXT_OVERLAY_PADDING_STEP}
                  value={localPadding}
                  onChange={(e) => {
                    setLocalPadding(e.target.value);
                    const val = Number(e.target.value);
                    if (e.target.value !== "" && !isNaN(val) && val >= TEXT_OVERLAY_PADDING_MIN && val <= TEXT_OVERLAY_PADDING_MAX) {
                      setPageTextOverlayPadding(pageIndex, String(val));
                    }
                  }}
                  onBlur={() => {
                    const val = Math.max(TEXT_OVERLAY_PADDING_MIN, Math.min(TEXT_OVERLAY_PADDING_MAX, Number(localPadding) || TEXT_OVERLAY_PADDING_MIN));
                    setLocalPadding(String(val));
                    setPageTextOverlayPadding(pageIndex, String(val));
                  }}
                />
              </div>
            </div>

            <div className={panelStyles.overlaySliderField} style={{ marginTop: 16 }}>
              <p className={panelStyles.fieldLabel}>
                {t("book_sidebar.tabPanels.background.overlay_width_label", "Width")}
              </p>
              <div className={panelStyles.sliderRow}>
                <input
                  type="range"
                  className={panelStyles.slider}
                  min={TEXT_OVERLAY_WIDTH_MIN}
                  max={TEXT_OVERLAY_WIDTH_MAX}
                  step={TEXT_OVERLAY_WIDTH_STEP}
                  value={Math.round(overlayWidth)}
                  onChange={(e) => setPageTextOverlayWidth(pageIndex, e.target.value)}
                />
                <input
                  type="number"
                  className={panelStyles.sliderInput}
                  min={TEXT_OVERLAY_WIDTH_MIN}
                  max={TEXT_OVERLAY_WIDTH_MAX}
                  step={TEXT_OVERLAY_WIDTH_STEP}
                  value={localWidth}
                  onChange={(e) => {
                    setLocalWidth(e.target.value);
                    const val = Number(e.target.value);
                    if (e.target.value !== "" && !isNaN(val) && val >= TEXT_OVERLAY_WIDTH_MIN && val <= TEXT_OVERLAY_WIDTH_MAX) {
                      setPageTextOverlayWidth(pageIndex, String(val));
                    }
                  }}
                  onBlur={() => {
                    const val = Math.max(TEXT_OVERLAY_WIDTH_MIN, Math.min(TEXT_OVERLAY_WIDTH_MAX, Number(localWidth) || TEXT_OVERLAY_WIDTH_MIN));
                    setLocalWidth(String(val));
                    setPageTextOverlayWidth(pageIndex, String(val));
                  }}
                />
              </div>
            </div>
          </>
        )}
      </motion.div>
      </AnimatePresence>
      </div>
      )}
    </div>
  );
};
