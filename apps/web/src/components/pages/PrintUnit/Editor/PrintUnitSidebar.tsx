import { useState, useEffect, useLayoutEffect, useRef, useCallback, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { classNames } from "@hubside/ui";
import { LayoutTemplate, Palette, Type, Bold, Italic, Plus, Minus, X, Check, Pencil, ChevronUp, ChevronDown, ChevronLeft, Keyboard, Ruler, Sliders, CircleAlert, ArrowUpDown, Hash } from "lucide-react";
import { AnimatePresence, motion, useDragControls, type PanInfo } from "framer-motion";
import { ScrollFadeEdges } from "@/components/atoms";
import { useHorizontalScrollEdges } from "@/components/hooks";
import { PRINT_SAFE_COLORS } from "@/locales/lib/bookCommons/printSafeColors";
import {
  COVER_FONTS,
  TEXT_SIZES,
  resolveTextSizeScale,
  textScaleToPx,
  pxToTextScale,
  CUSTOM_TEXT_SIZE_PX_MIN,
  CUSTOM_TEXT_SIZE_PX_MAX,
  CUSTOM_TEXT_SIZE_PX_STEP,
  getPaperFinishEntry,
  type PaperFinish,
} from "@/locales/lib/bookCommons";
import { SidebarTabs } from "../../PrintBook/Edit/Sidebar/SidebarTabs";
// Reused directly (not re-implemented) for the mobile top row — same
// designCarouselRow/designCarousel/designCarouselBtn/designCarouselClose/
// designCarouselBack recipe as the book editor's own combinedCoverView
// carousel (BookSidebar.tsx), including its own toolbarBtn icon+label
// button shape (PhotoControlsDialog.module.css) — copied wholesale per the
// explicit ask to mirror panelWrap's actual elements, not just its
// mechanics.
import panelStyles from "../../PrintBook/Edit/Sidebar/panels/Panels.module.css";
import photoControlsStyles from "../../PrintBook/Edit/PhotoControls/PhotoControlsDialog.module.css";

import styles from "./PrintUnitSidebar.module.css";

export type PrintLayoutType =
  | "photo"
  | "photo_border"
  | "photo_color_border"
  | "photo_half_color_border"
  | "polaroid"
  | "polaroid_border"
  | "text";

// mm — just 3 fixed presets, no continuous slider anymore.
const BORDER_WIDTH_PRESETS = [
  { id: "thin", labelKey: "border_width_thin", label: "Fine", mm: 2.5 },
  { id: "medium", labelKey: "border_width_medium", label: "Moyenne", mm: 5 },
  { id: "thick", labelKey: "border_width_thick", label: "Épaisse", mm: 7.5 },
] as const;

const SIDEBAR_VIEW_ORDER = ["layout", "border", "color", "text"];
const designPanelSlideVariants = {
  enter: (direction: number) => ({ x: direction > 0 ? "100%" : "-100%", opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction > 0 ? "-100%" : "100%", opacity: 0 }),
};

// Same spring the book editor's own mobile panelWrap uses for both expand
// and collapse (CoverEditorScreen.tsx) — one continuous-feeling motion
// rather than two different curves for each direction.
const PANEL_SPRING = { type: "spring" as const, damping: 32, stiffness: 340, mass: 0.85 };
// How far past 0 (in px) or how fast (px/s) a drag has to go before it
// commits to expanding/collapsing rather than springing back to wherever
// it started — same numbers as panelWrap's own onDragEnd.
const DRAG_OFFSET_THRESHOLD = 40;
const DRAG_VELOCITY_THRESHOLD = 300;

type Props = {
  /** Controlled (not internal) specifically so selecting a text card can
   * jump straight to this tab with the textarea focused instead of
   * always landing on Mises en page — see PrintUnitEditorPage's own
   * selectPhoto. "border" is mobile-only (see the tabs array below) — the
   * parent never sets it itself, only PrintUnitSidebar's own top row ever
   * navigates there, same as "text" already can. */
  activeTab: "layout" | "color" | "text" | "border";
  onChangeActiveTab: (tab: "layout" | "color" | "text" | "border") => void;
  /** Bumped (any change, value itself unused) to force-refocus the Texte
   * tab's textarea even when activeTab is already "text" — see the
   * focus effect below and PrintUnitEditorPage's own onAddTextClick. */
  focusTextSignal: number;
  /** Lets the zoomed PrintPreviewOverlay's own TextCardContent hide its
   * "Ajouter un texte" placeholder box while the textarea itself already
   * has focus — the textarea's own placeholder (same string) already
   * carries that hint then, so showing both at once just duplicated it. */
  onTextFocusChange?: (focused: boolean) => void;
  /** Desktop-only — collapsed to an icon-only rail by default, expanding
   * automatically once a photo is selected (see PrintUnitEditorPage's own
   * selectPhoto/onClose) — no manual toggle anymore. Mobile ignores this
   * entirely (see isMobile below). */
  isCollapsed: boolean;
  sizeLabel: string;
  priceDA: number;
  isRectoVerso: boolean;
  /** Real per-order value now (printInfos.paperFinish, see
   * PrintUnitProductPicker/PrintUnitProductEditDialog's own finish step) —
   * shown here instead of the old hardcoded "Glossy" label. */
  paperFinish: PaperFinish;
  /** Text only makes sense on the three formats it was designed for
   * (10x10, 10x15, 11x15) — everything else hides it from the layout
   * grid entirely. */
  allowText: boolean;
  /** Polaroid (with/without a border, both always with a caption) — same
   * three formats as allowText; everything else hides both from the
   * layout grid entirely. */
  allowPolaroid: boolean;
  selectedPhotoId: string | null;
  /** Desktop header's own title — which print is being edited (e.g.
   * "Print 3", same string/index PrintPreviewOverlay's own title already
   * uses for the photo currently open), not the active tab's name: the
   * tabs strip right below already says that, so the header repeating it
   * added nothing. Empty when there's no selection (empty-grid state). */
  printLabel: string;
  onAddPhotos: () => void;
  /** Opens the format picker modal — same "Edit"
   * affordance as the book editor's own ProductSummaryBar, just a plain
   * icon/button. Format/product change spins up a brand-new order via the
   * authenticated orders.create — not just "editing this print", but
   * creating a new one under the *owner's* account, which even an
   * edit-tier guest can't legitimately do (it would 401) — same "null
   * means unavailable" convention as onEnterReorderMode above, null for
   * every shareToken session regardless of permission (mirrors
   * PrintUnitEditorPage's own mobile productSummaryMobileEditBtn, gated
   * the same way). */
  onEditFormat: (() => void) | null;
  /** Enters drag-to-reorder mode (PrintUnitEditorPage's own
   * enterReorderMode) — moved here from the page header so the collapsed
   * rail carries every non-Continue header action in one place. null
   * (rather than a no-op) when reordering isn't available yet — fewer than
   * two eligible photos, or the viewer can't manage photos at all. */
  onEnterReorderMode: (() => void) | null;
  /** Opens QuantityForAllDialog (PrintUnitEditorPage's own) — sets every
   * eligible print's quantity at once instead of bumping each card's own
   * +/- one by one. Same "null means nothing to act on" convention as
   * onEnterReorderMode above (fewer than two eligible photos, or the
   * viewer can't edit style at all). */
  onSetQuantityForAll: (() => void) | null;
  layoutType: PrintLayoutType;
  /** Also doubles as the polaroid's own caption text — same rich-editing
   * fields (font/size/bold/italic/color) apply to both, same Texte tab. */
  layoutText: string;
  /** The TEXT's own colour (Texte tab's own Couleur sub-tab) — kept
   * separate from layoutBorderColor below so changing one never changes
   * the other. */
  layoutColor: string | null;
  /** The dedicated Couleurs tab's own colour — the coloured-border
   * layouts only (photo_color_border/photo_half_color_border), separate
   * from layoutColor above. */
  layoutBorderColor: string | null;
  layoutTextFont: string | null;
  /** Either a TEXT_SIZES preset id or a custom scale factor stored as a
   * numeric string — see EditorItemMeta's own doc comment. */
  layoutTextSize: string | null;
  layoutTextBold: boolean;
  layoutTextItalic: boolean;
  borderWidthMm: number;
  onChangeLayoutType: (type: PrintLayoutType) => void;
  onChangeLayoutText: (text: string) => void;
  onChangeColor: (color: string) => void;
  onChangeBorderColor: (color: string) => void;
  onChangeTextFont: (font: string) => void;
  onChangeTextSize: (size: string) => void;
  onChangeTextBold: (bold: boolean) => void;
  onChangeTextItalic: (italic: boolean) => void;
  onChangeBorderWidth: (mm: number) => void;
  onApplyToAll: () => void;
  onClose: () => void;
  /** Mobile only — how tall the bottom sheet's own *visible* region
   * currently is (its peeking collapsed height, or its full height once
   * expanded), in px. PrintUnitEditorPage reserves exactly this much space
   * at the bottom of PrintPreviewOverlay so the live preview grows to fill
   * whatever's actually left above the sheet instead of centering inside
   * the *entire* body height (unaware the sheet is covering its own
   * bottom portion) and leaving a dead gap of bare background between the
   * photo and the sheet's own top edge — matching the book editor's own
   * previewScroll, which never extends behind its own panelWrap in the
   * first place. */
  onPeekHeightChange?: (px: number) => void;
};

export const PrintUnitSidebar = ({
  activeTab,
  onChangeActiveTab,
  focusTextSignal,
  onTextFocusChange,
  isCollapsed,
  sizeLabel,
  priceDA,
  isRectoVerso,
  paperFinish,
  allowText,
  allowPolaroid,
  selectedPhotoId,
  printLabel,
  onAddPhotos,
  onEditFormat,
  onEnterReorderMode,
  onSetQuantityForAll,
  layoutType,
  layoutText,
  layoutColor,
  layoutBorderColor,
  layoutTextFont,
  layoutTextSize,
  layoutTextBold,
  layoutTextItalic,
  borderWidthMm,
  onChangeLayoutType,
  onChangeLayoutText,
  onChangeColor,
  onChangeBorderColor,
  onChangeTextFont,
  onChangeTextSize,
  onChangeTextBold,
  onChangeTextItalic,
  onChangeBorderWidth,
  onApplyToAll,
  onClose,
  onPeekHeightChange,
}: Props) => {
  const { t } = useTranslation(["print", "common"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Mobile-only Texte/Police/Couleur sub-nav (the top designCarouselRow
  // once safeActiveTab is "text" — see the mobile render branch below) —
  // exactly book editor's own textSubTab (BookSidebar.tsx), a 3-way split
  // instead of desktop's own always-visible-textarea + 2-pill Police/
  // Couleur segmented tabs (textStyleTab below), which stays untouched.
  const [mobileTextSubTab, setMobileTextSubTab] = useState<"text" | "style" | "font" | "color">("text");

  // Desktop only — copied directly from the book editor's own font
  // dropdown (PanelText.tsx's fontSelectWrapper/fontMenuRef, reusing its
  // exact panelStyles.fontSelect* classes) in place of PrintUnit's own
  // previous always-expanded bordered list: a closed button showing just
  // the current font, opening a portaled dropdown of every option on
  // click. Portaled straight to <body> (not rendered inline in the panel)
  // for the same reason book editor's own version is — the sidebar's own
  // scrollable area would otherwise clip the list partway down whenever
  // the button sits low in the panel, instead of scrolling far enough to
  // reveal the rest of it.
  const selectedFontMetadata = COVER_FONTS.find((f) => f.id === (layoutTextFont ?? "poppins"));
  const [isFontMenuOpen, setIsFontMenuOpen] = useState(false);
  const fontMenuRef = useRef<HTMLDivElement>(null);
  const fontMenuListRef = useRef<HTMLUListElement>(null);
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
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [isFontMenuOpen]);
  useEffect(() => {
    if (!isFontMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (fontMenuRef.current?.contains(target)) return;
      if (fontMenuListRef.current?.contains(target)) return;
      setIsFontMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isFontMenuOpen]);

  // focusTextSignal also in deps — the zoomed text card's own "Ajouter un
  // texte" (PrintUnitEditorPage's own onAddTextClick) bumps it on every
  // click, including when activeTab is already "text" (selectPhoto
  // already lands there for a text card, so activeTab alone wouldn't
  // change to retrigger this on a second click). Also forces mobile's own
  // Texte/Police/Couleur sub-nav (mobileTextSubTab below) back to "text" —
  // on mobile the textarea only actually mounts under that sub-tab now
  // (see the "text" branch of tabPanelBody), so without this the ref could
  // be aimed at an unmounted node if Police/Couleur was left showing from
  // a previous visit.
  useEffect(() => {
    if (activeTab !== "text") return;
    setMobileTextSubTab("text");
    textareaRef.current?.focus();
  }, [activeTab, focusTextSignal]);

  // Custom size slider's own numeric box — same "local echo, commit on
  // valid input, clamp on blur" pattern as the book editor's own PanelText
  // (its own localTextSize), kept as a separate string state rather than
  // deriving straight from the prop so a mid-typing value like "1" (on its
  // way to "18") isn't immediately clobbered back to whatever the last
  // *committed* px value was.
  const textScale = resolveTextSizeScale(layoutTextSize);
  const [localTextSize, setLocalTextSize] = useState<string>(() => String(textScaleToPx(textScale)));
  useEffect(() => {
    setLocalTextSize(String(textScaleToPx(textScale)));
  }, [textScale]);

  // Sub-tabs *inside* the Texte tab (Police / Couleur) — same nested
  // segmented-tabs idea as the book editor's own PanelText (its Font/
  // Colour/Background style tabs), just Font+size+weight/style bundled
  // into one "Police" tab instead of split further.
  const [textStyleTab, setTextStyleTab] = useState<"font" | "color">("font");
  const textStyleTabs = [
    { id: "font", label: t("print:editor.sidebar.text_font", "Police"), icon: <Type size={14} /> },
    { id: "color", label: t("print:editor.sidebar.text_color", "Couleur"), icon: <Palette size={14} /> },
  ];
  // Same designPanelSlideVariants slide/fade already used for the top-level
  // Layout/Couleurs/Texte tabs — Police/Couleur switching *inside* Texte
  // (desktop's own textStyleTab pills, mobile's mobileTextSubTab) swapped
  // instantly with no transition at all before this. Only two states, so
  // direction is trivial: "color" always slides in from the right (was
  // showing "font"), "font" always slides in from the left.
  const activeFontColorTab = isMobile ? mobileTextSubTab : textStyleTab;
  const fontColorDirection = activeFontColorTab === "color" ? 1 : -1;

  // "text" now has its own dedicated tab (font/size/bold/italic/colour
  // together, like the book editor's own PanelText) instead of sharing
  // the generic Couleurs tab with the bordered layouts.
  const hasColor = layoutType === "photo_color_border" || layoutType === "photo_half_color_border";
  const hasBorderWidth =
    layoutType === "photo_border" ||
    layoutType === "photo_color_border" ||
    layoutType === "photo_half_color_border" ||
    layoutType === "polaroid_border";

  // Layout/Couleurs/Texte only make sense once something actually *is*
  // selected — without a selectedPhotoId there's nothing for them to
  // edit. Photos isn't a tab at all: with nothing selected it's the only
  // content there is (no pill needed for a single option — see the
  // idle branch below), and once something's selected there's nothing
  // left to add-photo about, so it drops out entirely rather than
  // sitting alongside Layout/Couleurs as a third pill.
  const hasSelection = selectedPhotoId !== null;
  // "border" mobile-only — desktop keeps the width slider inline inside
  // the Layout tab's own content (below the grid, see hasBorderWidth
  // further down in tabPanelBody), same as before; mobile now splits it
  // into its own flat top-row tab instead (not a Texte-style drill-down —
  // there's nothing else nested under it, just the slider), so it doesn't
  // scroll past out of sight below a tall carousel/grid.
  const tabs = hasSelection
    ? [
        { id: "layout", label: t("print:editor.sidebar.layout_tab", "Layouts"), icon: <LayoutTemplate size={16} /> },
        ...(isMobile && hasBorderWidth
          ? [{ id: "border", label: t("print:editor.sidebar.border_tab", "Bordure"), icon: <Ruler size={16} /> }]
          : []),
        layoutType === "text" || layoutType === "polaroid" || layoutType === "polaroid_border"
          ? { id: "text", label: t("print:editor.sidebar.text_tab", "Texte"), icon: <Type size={16} /> }
          : { id: "color", label: t("print:editor.sidebar.color_tab", "Couleurs"), icon: <Palette size={16} /> },
        // Recto-Verso's own verso side always carries a caption (a
        // separate field from layoutText, see PrintUnitEditorPage's own
        // layoutText prop comment) alongside whatever the recto side's
        // own layoutType is (never "text"/"polaroid*", see allowText) —
        // so this is a genuine third pill here, not a swap of the one
        // above (Couleurs still applies to the recto side's own border).
        ...(isRectoVerso
          ? [{ id: "text", label: t("print:editor.sidebar.text_tab", "Texte"), icon: <Type size={16} /> }]
          : []),
      ]
    : [];
  // Falls back to the first available tab if the current one isn't in the
  // list above anymore (layout type changed out from under it) rather
  // than rendering a blank panel for a tab that isn't actually
  // selectable. The expanded panel is only ever reached via a selection
  // now (no more manual collapse/expand toggle, no more idle Photos
  // panel), so tabs is never actually empty here — "layout" is just a
  // type-safe fallback, not a real code path.
  const safeActiveTab = hasSelection && tabs.some((tb) => tb.id === activeTab)
    ? activeTab
    : (tabs[0]?.id ?? "layout");

  // The "text" tab is shared by both a real text-only card (layoutType
  // "text") and a polaroid's own caption (layoutType "polaroid"/
  // "polaroid_border") — both get the same full font/size/bold/italic/
  // colour editing, so the drill-down UI (mobile's own Style/Police/
  // Couleur row swap, the back-chevron replacing the close button) applies
  // whenever the Texte tab itself is active, regardless of which of the two
  // layout types it belongs to.
  const isRichText = safeActiveTab === "text";

  const prevTabRef = useRef(safeActiveTab);
  const direction = SIDEBAR_VIEW_ORDER.indexOf(safeActiveTab) > SIDEBAR_VIEW_ORDER.indexOf(prevTabRef.current) ? 1 : -1;
  useEffect(() => {
    prevTabRef.current = safeActiveTab;
  }, [safeActiveTab]);

  // ─── Mobile panelWrap — same drag-to-expand/collapse mechanism as the
  // book editor's own mobile panelWrap (CoverEditorScreen.tsx): a
  // Framer Motion drag="y" sheet, translateY-only (never animating actual
  // height — see .mobileSheet's own comment for why that matters), swiping
  // between a compact peek of whichever tab is showing and a full-screen
  // expanded view of it. Unconditionally true (not gated per-tab) — same
  // as book editor's own isLayoutTabActive, which is driven purely by
  // "is this the mobile combined view at all" (BookSidebar.tsx's own
  // combinedCoverView), never by which specific tab/sub-tab is active:
  // the grab handle, drag gesture, and expand/collapse affordance are all
  // available uniformly on Mises en page, Couleurs, Bordure, and every one
  // of Texte's own Texte/Police/Couleur sub-tabs alike — not just the two
  // tabs that happen to have a grid worth expanding into. Kept as its own
  // named constant (rather than inlining `true` at each use site below)
  // purely so a future tab that genuinely shouldn't participate has one
  // place to add an exception, not because it varies today. ─────────────
  const isCarouselTabActive = true;
  const [isExpanded, setIsExpanded] = useState(false);
  const isExpandedRef = useRef(isExpanded);
  // useLayoutEffect, not useEffect — this ref is read by the panelHeight
  // ResizeObserver below specifically to skip measuring while expanded
  // (see its own comment), but ResizeObserver callbacks fire synchronously
  // as part of the browser's layout/paint step, which happens *before* a
  // plain useEffect (deferred past paint) gets to run. Right when
  // isExpanded flips false→true, collapsedContentRef's own flex:1 kicks in
  // the very same commit, growing it to the full sheet height — a
  // ResizeObserver notification for that growth can fire while this ref is
  // still stale at its *previous* (false) value, so the guard fails to
  // skip it and setPanelHeight gets corrupted to that full height. That
  // permanently zeroes out collapsedY (wrapHeight - panelHeight), leaving
  // the sheet stuck rendering at the expanded position with no drag range
  // left to collapse back into — confirmed live, and only some of the
  // time, exactly matching a race rather than a deterministic bug.
  // useLayoutEffect runs synchronously in the same commit as the
  // isExpanded change itself, before the browser paints or fires any
  // ResizeObserver callback, closing that window entirely.
  useLayoutEffect(() => {
    isExpandedRef.current = isExpanded;
  }, [isExpanded]);
  // Resets on switching to a *different print* (selectedPhotoId changing)
  // — not on switching tabs within the same one, which now correctly
  // leaves isExpanded exactly as the user left it (isCarouselTabActive is
  // unconditionally true above, so every tab/sub-tab shares one persistent
  // expand state) — same as the book editor's own isLayoutExpanded, reset
  // by CoverEditorScreen/PageEditorScreen only when activePageIndex itself
  // changes, never by a mere tab switch.
  useEffect(() => {
    setIsExpanded(false);
  }, [selectedPhotoId]);
  // Carousel (compact row) vs full grid — same useCarousel formula as the
  // book editor's own BookSidebar.tsx (isMobile && !isExpanded), just
  // named for this component's own isCarouselTabActive gate on top.
  const useCarousel = isMobile && isCarouselTabActive && !isExpanded;

  // Edge fades for the two .colorGrid_carousel instances below (Texte's own
  // inline colour sub-tab, and the dedicated Couleurs tab) — each is its
  // own DOM element, so each gets its own hook instance rather than
  // sharing one ref between two unrelated scroll containers.
  const fontColorScroll = useHorizontalScrollEdges<HTMLDivElement>();
  const borderColorScroll = useHorizontalScrollEdges<HTMLDivElement>();

  const panelWrapRef = useRef<HTMLDivElement | null>(null);
  // The tab body's own scrollable element (.panelBody) — used by the
  // pointer-arming logic below to check *actual* scroll-boundary state
  // (scrollTop/scrollHeight), since that's genuinely the only element that
  // scrolls internally (.tabsRow above it doesn't).
  const panelContentRef = useRef<HTMLDivElement | null>(null);
  // The *whole* collapsed-state visible region — .tabsRow *and*
  // panelContentRef together, not panelContentRef alone. Collapsed height
  // has to account for .tabsRow's own space too, or collapsedY comes out
  // short by exactly .tabsRow's height and the sheet settles too far up,
  // just like the book editor's own panelScroll measurement covers "tab
  // row or grid content" as one region (see its own onPointerDown comment)
  // rather than only the grid.
  const collapsedContentRef = useRef<HTMLDivElement | null>(null);
  const dragControls = useDragControls();

  // panelHeight: the *collapsed* region's own natural height (tabs row +
  // carousel row, not the grid) — guarded so expanding never overwrites it
  // with the taller expanded height, which would collapse collapsedY
  // toward 0 and leave the sheet unable to actually slide away again (see
  // the book editor's own identical guard/comment).
  const [panelHeight, setPanelHeight] = useState(0);
  // Measured synchronously, once, right after the sheet's very first mount
  // — panelHeight (and so collapsedY, and so the sheet's own animate={{y}}
  // target below) otherwise starts at 0 for the first render, since the
  // deferred/ResizeObserver measurements just below haven't run yet.
  // wrapHeight (further down) is *already* measured this same synchronous
  // way, so that mismatch — a real wrapHeight but a still-zero panelHeight
  // — made collapsedY read as the *entire* sheet height on that first
  // frame (nearly fully collapsed) or, once wrapHeight itself hadn't
  // landed yet either, 0 (looking fully expanded) — either way, confirmed
  // live: opening the sheet visibly snapped to the wrong position for an
  // instant before correcting itself once the deferred measurement below
  // finally landed, reading as "opens expanded, then collapses" (or some
  // other wrong-then-right jump, depending on exact timing). No such
  // mid-transition tab body to worry about here unlike the deferred
  // effect right below (there's nothing *outgoing* on a fresh mount, only
  // on a later tab switch), so an immediate synchronous read is safe.
  useLayoutEffect(() => {
    const el = collapsedContentRef.current;
    if (!el || isExpandedRef.current) return;
    const h = el.getBoundingClientRect().height;
    if (h) setPanelHeight(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Measured on a short delay (not synchronously via useLayoutEffect) —
  // AnimatePresence's own transition still has the outgoing tab body
  // fading/sliding out for the ~220ms designPanelSlideVariants takes, so
  // an instant read can catch it mid-motion. 250ms clears that window;
  // ResizeObserver below still catches any *later* reflow (a font
  // finishing loading) this one-shot read can't.
  useEffect(() => {
    const timer = setTimeout(() => {
      const el = collapsedContentRef.current;
      if (!el || isExpandedRef.current) return;
      const h = el.getBoundingClientRect().height;
      if (h) setPanelHeight(h);
    }, 250);
    return () => clearTimeout(timer);
  }, [safeActiveTab]);
  useEffect(() => {
    // collapsedContentRef's own children include the tab body's motion.div,
    // remounted (new DOM node) on every tab switch via its own
    // key={safeActiveTab} — this effect has to re-run then too, or its
    // ResizeObserver keeps watching a detached subtree instead of the
    // fresh one.
    const el = collapsedContentRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      if (isExpandedRef.current) return;
      const h = entries[0]?.contentRect.height;
      if (h) setPanelHeight(h);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [safeActiveTab]);

  // wrapHeight: the sheet's own full rendered height (fixed via CSS — see
  // .mobileSheet — not measured to *discover* a size, just read back so
  // collapsedY tracks it exactly instead of a second hardcoded number
  // that could drift out of sync with the stylesheet). Same synchronous-
  // first-read-plus-ResizeObserver pairing as panelHeight above, and for
  // the same reason.
  const [wrapHeight, setWrapHeight] = useState(0);
  useLayoutEffect(() => {
    const el = panelWrapRef.current;
    if (!el) return;
    setWrapHeight(el.getBoundingClientRect().height);
  }, []);
  useEffect(() => {
    const el = panelWrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (h) setWrapHeight(h);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const collapsedY = Math.max(wrapHeight - panelHeight, 0);

  // Reports the sheet's own *visible* height — panelHeight (just the
  // peeking grab handle/tabs row/carousel) while collapsed, or the whole
  // wrapHeight once expanded (translateY 0 means the entire box is now on
  // screen) — see onPeekHeightChange's own doc comment on Props. Desktop
  // never has a sheet at all, so always reports 0 there instead of
  // whatever these measurements happen to hold (they're not meaningfully
  // driven on desktop, since the mobile branch below is what measures
  // them in the first place).
  useEffect(() => {
    if (!isMobile || !hasSelection) {
      onPeekHeightChange?.(0);
      return;
    }
    onPeekHeightChange?.(isExpanded ? wrapHeight : panelHeight);
  }, [isMobile, hasSelection, isExpanded, wrapHeight, panelHeight, onPeekHeightChange]);

  const handlePanelDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y < -DRAG_OFFSET_THRESHOLD || info.velocity.y < -DRAG_VELOCITY_THRESHOLD) {
      setIsExpanded(true);
    } else if (info.offset.y > DRAG_OFFSET_THRESHOLD || info.velocity.y > DRAG_VELOCITY_THRESHOLD) {
      setIsExpanded(false);
    }
    // Anything under both thresholds: no state change — animate's own
    // target (still whatever isExpanded already was) springs it back.
  };

  // dragListener={false} on the sheet itself means nothing drags until
  // this arms it via dragControls.start(). The grab handle (outside
  // panelContentRef) arms immediately. A pointerdown *inside*
  // panelContentRef — the tabs row or the carousel/grid itself, which
  // needs its own horizontal scroll / vertical scroll to keep working —
  // has to wait and see: only once the finger has moved past a small
  // threshold, in a mostly-vertical direction, AND the content is already
  // at the scroll edge it would go further past, does this arm the sheet
  // drag too (re-synthesizing a fresh pointerdown at the *current* finger
  // position — reusing the original React event here would leave the
  // drag visibly lagging behind the finger, since Motion's PanSession
  // anchors to wherever that first event was).
  const handlePanelPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!isCarouselTabActive) return;
      const contentEl = panelContentRef.current;
      const target = e.target as Node;
      if (!contentEl || !contentEl.contains(target)) {
        dragControls.start(e);
        return;
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const pointerId = e.pointerId;
      let decided = false;

      const cleanup = () => {
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", cleanup);
        document.removeEventListener("pointercancel", cleanup);
      };

      const onMove = (moveEvent: PointerEvent) => {
        if (decided) return;
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        // Mostly-horizontal (with a little slack for diagonal jitter) —
        // that's the carousel's own swipe, not ours; give up entirely.
        if (Math.abs(dx) > Math.abs(dy) + 4) {
          decided = true;
          cleanup();
          return;
        }
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        const atTop = contentEl.scrollTop <= 0;
        const atBottom = contentEl.scrollTop + contentEl.clientHeight >= contentEl.scrollHeight - 1;
        if (dy < 0 && !atBottom) return;
        if (dy > 0 && !atTop) return;
        decided = true;
        moveEvent.preventDefault();
        cleanup();
        dragControls.start(
          new PointerEvent("pointerdown", {
            clientX: moveEvent.clientX,
            clientY: moveEvent.clientY,
            pointerId,
            bubbles: true,
          }),
        );
      };

      document.addEventListener("pointermove", onMove, { passive: false });
      document.addEventListener("pointerup", cleanup);
      document.addEventListener("pointercancel", cleanup);
    },
    [isCarouselTabActive, dragControls],
  );

  // Shared between desktop's own inline sub-section (under the Layout
  // grid) and mobile's dedicated "Bordure" tab (safeActiveTab === "border"
  // below) — same control, just two different places to live depending on
  // whether there's a separate tab for it at all (mobile only).
  const borderWidthSlider = (
    <>
      <p className={styles.subLabel}>
        {t("print:editor.sidebar.border_width", "Largeur de bordure")}
      </p>
      <div className={styles.textSizeRow}>
        {BORDER_WIDTH_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={classNames(
              styles.textSizeOption,
              borderWidthMm === preset.mm && styles.textSizeOption_active,
            )}
            onClick={() => onChangeBorderWidth(preset.mm)}
          >
            {t(`print:editor.sidebar.${preset.labelKey}`, preset.label)}
          </button>
        ))}
      </div>
    </>
  );

  // Shared between the mobile sheet and the desktop panel — everything
  // *below* the tabs strip (the actual Layout/Couleurs/Texte/Photos body)
  // looks and behaves identically in both; only the chrome above it
  // (product bar, tab title, close button, "Appliquer à tout"'s position)
  // differs between them now, see tabsRow/mobile close button below.
  const tabPanelBody = (
      <div style={{ position: "relative", flex: useCarousel ? "none" : 1, minHeight: 0, overflow: "hidden" }}>
        {/* mode="wait" (not "popLayout") — popLayout pulls the exiting
            panel into position:absolute and lets siblings "pop" into its
            place via a layout-animation snapshot, which raced badly with
            .desktopPanel's own concurrent width:200ms transition
            (collapsed 96px → expanded 340px, triggered by the same
            selection that switches tabs): confirmed live, the *entering*
            panel — plain position:static, not even the one being popped —
            would occasionally settle at a wildly wrong negative x
            (rendering mostly off-screen to the left) once that snapshot
            was taken mid-resize. "wait" fully finishes the exit before
            mounting the next panel at all, so there's never a moment with
            two panels' layouts being reconciled against a shifting parent
            width — slightly less snappy, but the mispositioning is worse
            than losing the brief overlap. */}
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={safeActiveTab}
            ref={panelContentRef}
            custom={direction}
            variants={designPanelSlideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.22, ease: "easeInOut" }}
            className={styles.panelBody}
            style={{ width: "100%", height: useCarousel ? "auto" : "100%", boxSizing: "border-box" }}
          >
            {safeActiveTab === "layout" ? (
          <>
            {/* Mobile only — top-right of the tab's own content, above the
                grid (desktop keeps its own copy up in .header instead, see
                desktopContent above) — the mobile top row no longer has a
                title row of its own to sit inside (replaced by the
                designCarouselRow), so this is now the tab's own header
                row instead of trailing the grid below it. */}
            {isMobile && (
              <div className={styles.applyAllRow_mobile}>
                <button
                  type="button"
                  className={classNames(styles.applyAllBtn, styles.applyAllBtn_mobile)}
                  onClick={onApplyToAll}
                >
                  {t("print:editor.sidebar.apply_all", "Appliquer à tout")}
                </button>
              </div>
            )}

            <div className={classNames(styles.layoutGrid, useCarousel && styles.layoutGrid_carousel)}>
              <LayoutOption
                carousel={useCarousel}
                active={layoutType === "photo"}
                onClick={() => onChangeLayoutType("photo")}
                preview={<div className={styles.previewPhoto} />}
                label={t("print:editor.sidebar.layout_photo", "Photo")}
              />
              <LayoutOption
                carousel={useCarousel}
                active={layoutType === "photo_border"}
                onClick={() => onChangeLayoutType("photo_border")}
                preview={
                  <div className={styles.previewBordered}>
                    <div className={styles.previewPhotoInner} />
                  </div>
                }
                label={t("print:editor.sidebar.layout_photo_border", "Bordure blanche")}
              />
              <LayoutOption
                carousel={useCarousel}
                active={layoutType === "photo_color_border"}
                onClick={() => onChangeLayoutType("photo_color_border")}
                preview={
                  <div className={styles.previewColorBorder} style={{ borderColor: layoutBorderColor ?? "#e879a0" }}>
                    <div className={styles.previewPhotoInner} />
                  </div>
                }
                label={t("print:editor.sidebar.layout_photo_color_border", "Bordure couleur")}
              />
              <LayoutOption
                carousel={useCarousel}
                active={layoutType === "photo_half_color_border"}
                onClick={() => onChangeLayoutType("photo_half_color_border")}
                preview={
                  <div
                    className={styles.previewHalfBorder}
                    style={{ background: `linear-gradient(to bottom, #fff 50%, ${layoutBorderColor ?? "#e879a0"} 50%)` }}
                  >
                    <div className={styles.previewPhotoInner} />
                  </div>
                }
                label={t("print:editor.sidebar.layout_photo_half_color_border", "Bordure mi-couleur")}
              />
              {/* Both always carry a caption (itemMeta.layoutText, same
                  rich font/size/bold/italic/colour editor as a real text
                  card) — the two are distinguished by the classic white
                  polaroid mat (thin sides/top, thick bottom) being there or
                  not, never by whether text shows. */}
              {allowPolaroid && (
                <LayoutOption
                  carousel={useCarousel}
                  active={layoutType === "polaroid_border"}
                  onClick={() => onChangeLayoutType("polaroid_border")}
                  preview={
                    <div className={styles.previewPolaroid}>
                      <div className={styles.previewPolaroidWindow} />
                      <div className={styles.previewPolaroidCaptionBar} />
                    </div>
                  }
                  label={t("print:editor.sidebar.layout_polaroid_border", "Polaroid")}
                />
              )}
              {allowPolaroid && (
                <LayoutOption
                  carousel={useCarousel}
                  active={layoutType === "polaroid"}
                  onClick={() => onChangeLayoutType("polaroid")}
                  preview={
                    <div className={styles.previewPolaroidBorderless}>
                      <div className={styles.previewPolaroidWindow} />
                      <div className={styles.previewPolaroidCaptionBar} />
                    </div>
                  }
                  label={t("print:editor.sidebar.layout_polaroid", "Polaroid sans bordure")}
                />
              )}
              {allowText && (
                <LayoutOption
                  carousel={useCarousel}
                  active={layoutType === "text"}
                  onClick={() => onChangeLayoutType("text")}
                  preview={
                    <div className={styles.previewText}>
                      <div className={classNames(styles.previewTextBar, styles.previewTextBar_full)} />
                      <div className={classNames(styles.previewTextBar, styles.previewTextBar_short)} />
                    </div>
                  }
                  label={t("print:editor.sidebar.layout_text", "Texte")}
                />
              )}
            </div>

            {/* Desktop only — mobile now gets its own dedicated "Bordure"
                tab instead (see the tabs array and the safeActiveTab ===
                "border" branch below), so this stays inline here only
                where there's no separate tab for it to live in. */}
            {!isMobile && hasBorderWidth && (
              <div className={styles.subSection}>{borderWidthSlider}</div>
            )}
          </>
        ) : safeActiveTab === "border" ? (
          // Mobile-only tab (see the tabs array above) — same slider as
          // desktop's own inline copy, just as this tab's whole content
          // instead of a sub-section tacked under the Layout grid, so it
          // doesn't scroll out of sight below a tall carousel/grid.
          borderWidthSlider
        ) : safeActiveTab === "text" ? (
          <div className={styles.textStyleSection}>
            {/* Text area — desktop always shows it above the segmented
                Police/Couleur tabs (unchanged, boxed .textInput); mobile
                now only mounts it under its own "Texte" sub-tab
                (mobileTextSubTab below, driven by the top designCarouselRow
                instead of this inline segmented strip), styled as the book
                editor's own borderless .textInput_fullBleed instead — the
                whole tab's content area reads as the text field itself,
                not a boxed input sitting inside it. */}
            {(!isMobile || mobileTextSubTab === "text") && (
              isMobile ? (
                <textarea
                  ref={textareaRef}
                  className={styles.textInput_fullBleed}
                  value={layoutText}
                  maxLength={300}
                  placeholder={t("print:editor.add_text_placeholder", "Ajouter un texte")}
                  onChange={(e) => onChangeLayoutText(e.target.value)}
                  onFocus={() => onTextFocusChange?.(true)}
                  onBlur={() => onTextFocusChange?.(false)}
                />
              ) : (
                // Desktop reuses the book editor's own plain boxed
                // panelStyles.textInput directly (same class its own
                // regular, non-mobile textarea uses — PanelText.tsx's
                // showTextarea branch) instead of PrintUnit's previous
                // local copy, which had quietly drifted (cream background,
                // a different border-radius/font-size, a yellow focus ring
                // instead of the plain shadow) from what was meant to be
                // the same field. Also mirrors PanelText's own wrapping
                // div (there `padding: 8px` all round; here just top/bottom
                // per request) plus its "Text" field label above the box.
                <div style={{ paddingTop: 8, paddingBottom: 8 }}>
                  <p className={styles.subLabel}>
                    {t("print:editor.sidebar.text_tab", "Texte")}
                  </p>
                  <textarea
                    ref={textareaRef}
                    className={panelStyles.textInput}
                    value={layoutText}
                    maxLength={300}
                    placeholder={t("print:editor.add_text_placeholder", "Ajouter un texte")}
                    onChange={(e) => onChangeLayoutText(e.target.value)}
                    onFocus={() => onTextFocusChange?.(true)}
                    onBlur={() => onTextFocusChange?.(false)}
                  />
                </div>
              )
            )}

            {/* Desktop only — mobile's own Police/Couleur switch now lives
                in the top designCarouselRow (see the mobile render branch
                below), matching book editor's own drill-down (tapping
                "Text" swaps the whole row to Text/Font/Colour) instead of
                a second, nested tab strip inside the panel body. */}
            {!isMobile && (
              <SidebarTabs
                tabs={textStyleTabs}
                activeTab={textStyleTab}
                onChange={(id) => setTextStyleTab(id as "font" | "color")}
                variant="segmented"
                className={styles.textStyleTabs}
                // Compensates .textStyleTabs' own -16px side margins —
                // .tabsSegmented's own `width: 100%` (SidebarTabs.module.css)
                // doesn't stretch to absorb negative margins the way an
                // auto-width block would, so without this the box's right
                // edge lands 16px short of the panel's true right edge.
                // Inline, not a second CSS class, to guarantee it wins
                // regardless of which .module.css bundles later — see
                // .textStyleTabs' own comment.
                style={{ width: "calc(100% + 32px)" }}
              />
            )}

            {/* Mobile-only, split out of Police below: Bold/Italic +
                continuous slider + a −/value/+ stepper, copied directly
                from the book editor's own mobile Font tab (PanelText.tsx's
                mode="fontAll" branch, its own top row before the font
                carousel) — just promoted to its own tab here instead of
                sharing one with the carousel, so each sub-tab's own
                natural content height stays comparable to Texte/Couleur's.
                S/M/L/XL presets sit below, on top of the slider/stepper —
                same TEXT_SIZES row desktop's own Taille section already
                uses, no label of its own (the slider/stepper right above
                it already carries that). */}
            {isMobile && mobileTextSubTab === "style" && (
              <>
                <div className={panelStyles.styleSizeRow}>
                  <div className={panelStyles.styleToggleGroup}>
                    <button
                      type="button"
                      className={classNames(panelStyles.styleToggleBtn, layoutTextBold && panelStyles.styleToggleBtn_selected)}
                      onClick={() => onChangeTextBold(!layoutTextBold)}
                      aria-pressed={layoutTextBold}
                      aria-label={t("print:editor.sidebar.text_bold", "Bold")}
                    >
                      <Bold size={18} />
                    </button>
                    <button
                      type="button"
                      className={classNames(panelStyles.styleToggleBtn, layoutTextItalic && panelStyles.styleToggleBtn_selected)}
                      onClick={() => onChangeTextItalic(!layoutTextItalic)}
                      aria-pressed={layoutTextItalic}
                      aria-label={t("print:editor.sidebar.text_italic", "Italic")}
                    >
                      <Italic size={18} />
                    </button>
                  </div>
                  <input
                    type="range"
                    className={panelStyles.slider}
                    min={CUSTOM_TEXT_SIZE_PX_MIN}
                    max={CUSTOM_TEXT_SIZE_PX_MAX}
                    step={CUSTOM_TEXT_SIZE_PX_STEP}
                    value={textScaleToPx(textScale)}
                    onChange={(e) => onChangeTextSize(String(pxToTextScale(Number(e.target.value))))}
                    aria-label={t("print:editor.sidebar.text_size", "Taille")}
                  />
                  <div className={panelStyles.sizeStepper}>
                    <button
                      type="button"
                      className={panelStyles.sizeStepperBtn}
                      onClick={() =>
                        onChangeTextSize(
                          String(pxToTextScale(Math.max(CUSTOM_TEXT_SIZE_PX_MIN, textScaleToPx(textScale) - CUSTOM_TEXT_SIZE_PX_STEP))),
                        )
                      }
                      aria-label={t("print:editor.sidebar.text_size_decrease", "Decrease size")}
                    >
                      <Minus size={16} />
                    </button>
                    <span className={panelStyles.sizeStepperValue}>{textScaleToPx(textScale)}</span>
                    <button
                      type="button"
                      className={panelStyles.sizeStepperBtn}
                      onClick={() =>
                        onChangeTextSize(
                          String(pxToTextScale(Math.min(CUSTOM_TEXT_SIZE_PX_MAX, textScaleToPx(textScale) + CUSTOM_TEXT_SIZE_PX_STEP))),
                        )
                      }
                      aria-label={t("print:editor.sidebar.text_size_increase", "Increase size")}
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>

                <div className={styles.textSizeRow} style={{ marginTop: 14 }}>
                  {TEXT_SIZES.map((size) => (
                    <button
                      key={size.id}
                      type="button"
                      className={classNames(styles.textSizeOption, (layoutTextSize ?? "md") === size.id && styles.textSizeOption_active)}
                      onClick={() => onChangeTextSize(size.id)}
                    >
                      {size.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            <AnimatePresence mode="wait" initial={false} custom={fontColorDirection}>
            {(isMobile ? mobileTextSubTab === "font" : textStyleTab === "font") && (
              <motion.div
                key="font"
                custom={fontColorDirection}
                variants={designPanelSlideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.22, ease: "easeInOut" }}
              >
              {isMobile ? (
                // Police, mobile: just the font family carousel now — Bold/
                // Italic/size split out into their own Style tab above.
                <>
                  {/* Edge-to-edge while actually acting as a horizontal
                      carousel (useCarousel) — book editor's own
                      fontCarousel already breaks out of *its* own panel's
                      8px padding (Panels.module.css's `margin: 0 -8px`),
                      but PrintUnit's own .panelBody uses 16px, so that
                      only cancelled half of it out, leaving the carousel
                      still inset by the other 8px. Applied inline (not a
                      second CSS class alongside panelStyles.fontCarousel)
                      since a same-specificity class in a different
                      CSS-module file can lose the cascade to bundle order
                      rather than classNames() call order — confirmed by
                      the exact same issue on designCarousel's own gap
                      earlier. Only while collapsed: once expanded,
                      fontCarousel_expanded's own `margin:0` (nothing left
                      to bleed for a vertical wrapping grid) has to stay in
                      effect untouched, so this only overrides margin/
                      padding for the useCarousel case specifically. */}
                  <ul
                    className={classNames(panelStyles.fontCarousel, !useCarousel && panelStyles.fontCarousel_expanded)}
                    style={
                      useCarousel
                        ? { margin: "0px -16px 0", padding: "4px 16px 8px" }
                        : { marginTop: 16 }
                    }
                  >
                    {COVER_FONTS.map((font) => {
                      const isSelected = (layoutTextFont ?? "poppins") === font.id;
                      return (
                        <li key={font.id}>
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            className={classNames(
                              panelStyles.fontCarouselOption,
                              isSelected && panelStyles.fontCarouselOption_selected,
                            )}
                            onClick={() => onChangeTextFont(font.id)}
                          >
                            <span className={panelStyles.fontCarouselName} style={{ fontFamily: font.css }}>
                              {font.label}
                            </span>
                            <span className={panelStyles.fontCarouselSample} style={{ fontFamily: font.css }}>
                              Aa
                            </span>
                            {isSelected && (
                              <span className={panelStyles.fontCarouselCheck} aria-hidden>
                                <Check size={11} strokeWidth={3} />
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <>
                  <p className={styles.subLabel}>
                    {t("print:editor.sidebar.text_font", "Police")}
                  </p>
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
                        {COVER_FONTS.map((font) => {
                          const isSelected = (layoutTextFont ?? "poppins") === font.id;
                          return (
                            <li key={font.id}>
                              <button
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                className={classNames(
                                  panelStyles.fontSelectOption,
                                  isSelected && panelStyles.fontSelectOption_selected,
                                )}
                                style={{ fontFamily: font.css }}
                                onClick={() => {
                                  onChangeTextFont(font.id);
                                  setIsFontMenuOpen(false);
                                }}
                              >
                                {font.label}
                              </button>
                            </li>
                          );
                        })}
                      </ul>,
                      document.body,
                    )}
                  </div>

                  {/* Split into its own "Style" section, not folded into the
                      same row as the size pills — matches the book editor's
                      own desktop PanelText layout (Font → Style → Size, each
                      its own labelled section) instead of cramming Bold/
                      Italic in alongside S/M/L/XL. */}
                  <p className={styles.subLabel} style={{ marginTop: 18 }}>
                    {t("print:editor.sidebar.text_style", "Style")}
                  </p>
                  <div className={styles.textStyleToggleGrid}>
                    <button
                      type="button"
                      className={classNames(styles.textSizeOption, layoutTextBold && styles.textSizeOption_active)}
                      onClick={() => onChangeTextBold(!layoutTextBold)}
                      aria-pressed={layoutTextBold}
                      aria-label={t("print:editor.sidebar.text_bold", "Bold")}
                    >
                      <Bold size={15} />
                    </button>
                    <button
                      type="button"
                      className={classNames(styles.textSizeOption, layoutTextItalic && styles.textSizeOption_active)}
                      onClick={() => onChangeTextItalic(!layoutTextItalic)}
                      aria-pressed={layoutTextItalic}
                      aria-label={t("print:editor.sidebar.text_italic", "Italic")}
                    >
                      <Italic size={15} />
                    </button>
                  </div>

                  <p className={styles.subLabel} style={{ marginTop: 18 }}>
                    {t("print:editor.sidebar.text_size", "Taille")}
                  </p>
                  <div className={styles.textSizeRow}>
                    {TEXT_SIZES.map((size) => (
                      <button
                        key={size.id}
                        type="button"
                        className={classNames(styles.textSizeOption, (layoutTextSize ?? "md") === size.id && styles.textSizeOption_active)}
                        onClick={() => onChangeTextSize(size.id)}
                      >
                        {size.label}
                      </button>
                    ))}
                  </div>

                  {/* Continuous size, on top of the S/M/L/XL presets above —
                      same slider+numeric-box pair as the book editor's own
                      PanelText, sharing its exact px/scale conversion
                      (bookCommons' own textScaleToPx/pxToTextScale) so a
                      value picked here means the same thing there. Moving
                      the slider stores the scale as a numeric string (e.g.
                      "1.45"), which resolveTextSizeScale above already
                      handles same as a preset id — none of the S/M/L/XL
                      buttons show active once it no longer matches one of
                      their own fixed scales exactly. */}
                  <p className={styles.subLabel} style={{ marginTop: 18 }}>
                    {t("print:editor.sidebar.text_custom_size", "Taille personnalisée")}
                  </p>
                  <div className={panelStyles.sliderRow}>
                    <input
                      type="range"
                      className={panelStyles.slider}
                      min={CUSTOM_TEXT_SIZE_PX_MIN}
                      max={CUSTOM_TEXT_SIZE_PX_MAX}
                      step={CUSTOM_TEXT_SIZE_PX_STEP}
                      value={textScaleToPx(textScale)}
                      onChange={(e) => onChangeTextSize(String(pxToTextScale(Number(e.target.value))))}
                      aria-label={t("print:editor.sidebar.text_custom_size", "Taille personnalisée")}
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
                          onChangeTextSize(String(pxToTextScale(val)));
                        }
                      }}
                      onBlur={() => {
                        const val = Math.max(CUSTOM_TEXT_SIZE_PX_MIN, Math.min(CUSTOM_TEXT_SIZE_PX_MAX, Number(localTextSize) || CUSTOM_TEXT_SIZE_PX_MIN));
                        setLocalTextSize(String(val));
                        onChangeTextSize(String(pxToTextScale(val)));
                      }}
                    />
                  </div>
                </>
              )}
              </motion.div>
            )}

            {(isMobile ? mobileTextSubTab === "color" : textStyleTab === "color") && (
              <motion.div
                key="color"
                custom={fontColorDirection}
                variants={designPanelSlideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.22, ease: "easeInOut" }}
              >
              {/* Texte's own colour sub-tab, not the dedicated Couleurs tab
                  below — but now shares the exact same useCarousel-driven
                  expand/collapse behavior as every other tab (see
                  isCarouselTabActive above): a compact row while the sheet
                  is collapsed, the full swatch grid once expanded — matching
                  the book editor's own Text > Colour sub-tab (PanelText's
                  own mode="fontColour" also takes isExpanded). */}
              <div style={{ position: "relative" }}>
                <div
                  ref={fontColorScroll.ref}
                  className={classNames(styles.colorGrid, useCarousel && styles.colorGrid_carousel)}
                >
                  {PRINT_SAFE_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={classNames(
                        styles.colorSwatch,
                        layoutColor === color && styles.colorSwatch_active,
                      )}
                      style={{ backgroundColor: color }}
                      onClick={() => onChangeColor(color)}
                      aria-label={color}
                    >
                      {layoutColor === color && (
                        <Check size={13} strokeWidth={3} className={styles.colorCheck} />
                      )}
                    </button>
                  ))}
                </div>
                {useCarousel && (
                  <ScrollFadeEdges
                    canScrollLeft={fontColorScroll.canScrollLeft}
                    canScrollRight={fontColorScroll.canScrollRight}
                  />
                )}
              </div>
              </motion.div>
            )}
            </AnimatePresence>
          </div>
        ) : (
          <div className={styles.colorSection}>
            {!hasColor ? (
              <div className={styles.colorHint} role="alert">
                <CircleAlert size={16} className={styles.colorHintIcon} />
                <p className={styles.colorHintText}>
                  {t(
                    "print:editor.sidebar.color_disabled",
                    "Choisis une mise en page avec bordure couleur pour lui donner une couleur.",
                  )}
                </p>
              </div>
            ) : (
              <div style={{ position: "relative" }}>
                <div
                  ref={borderColorScroll.ref}
                  className={classNames(styles.colorGrid, useCarousel && styles.colorGrid_carousel)}
                >
                  {PRINT_SAFE_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={classNames(
                        styles.colorSwatch,
                        layoutBorderColor === color && styles.colorSwatch_active,
                      )}
                      style={{ backgroundColor: color }}
                      onClick={() => onChangeBorderColor(color)}
                      aria-label={color}
                    >
                      {layoutBorderColor === color && (
                        <Check size={13} strokeWidth={3} className={styles.colorCheck} />
                      )}
                    </button>
                  ))}
                </div>
                {useCarousel && (
                  <ScrollFadeEdges
                    canScrollLeft={borderColorScroll.canScrollLeft}
                    canScrollRight={borderColorScroll.canScrollRight}
                  />
                )}
              </div>
            )}
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </div>
  );

  // Desktop only — same shape as the book editor's own ProductSummaryBar
  // (product + price on one line, format details + an Edit affordance on
  // the next), plus the tab title/"Appliquer à tout" row above the tabs
  // strip itself. Mobile drops both: the product bar now lives in
  // PrintUnitEditorPage's own header instead (a persistent, always-visible
  // bar there, scroll-collapsing exactly like the book editor's own mobile
  // ProductSummaryBar — see PrintUnitEditorPage.module.css's
  // .productSummaryMobile), and the tab title added nothing SidebarTabs's
  // own active pill doesn't already say, so it's just gone rather than
  // relocated (see mobileCloseBtn/tabsRow below for where its two other
  // jobs — closing the sheet, "Appliquer à tout" — ended up instead).
  const desktopContent = (
    <>
      <div className={styles.productBar}>
        <div className={styles.productBarText}>
          <div className={styles.productLine1}>
            {sizeLabel} · {priceDA.toLocaleString("fr-DZ")} DA
          </div>
          <div className={styles.productLine2}>
            {/* Recto-Verso is a format/binding trait, not a paper finish —
                shown right before the real finish rather than replacing it,
                since a Recto-Verso print still gets printed on whichever
                paper finish was chosen. Plain text, not
                .productLine2Finish's own uppercase treatment — that's
                reserved for the actual finish name. */}
            {isRectoVerso && <span>{t("print:editor.sidebar.recto_verso", "Recto-Verso")} · </span>}
            <span className={styles.productLine2Finish}>
              {t(getPaperFinishEntry(paperFinish).nameTKey, getPaperFinishEntry(paperFinish).nameFallback)}
            </span>
            {onEditFormat && (
              <button type="button" onClick={onEditFormat} className={styles.productEditBtn}>
                <Pencil size={13} strokeWidth={2.5} />
                {t("print:editor.sidebar.edit_format", "Modifier")}
              </button>
            )}
          </div>
        </div>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={t("common:close", "Close")}>
          <X size={18} />
        </button>
      </div>

      {hasSelection && (
        <div className={styles.header}>
          <h2 className={styles.title}>{printLabel}</h2>
          {safeActiveTab === "layout" && (
            <div className={styles.headerActions}>
              <button type="button" className={styles.applyAllBtn} onClick={onApplyToAll}>
                {t("print:editor.sidebar.apply_all", "Appliquer à tout")}
              </button>
            </div>
          )}
        </div>
      )}

      {hasSelection && (
        <SidebarTabs tabs={tabs} activeTab={safeActiveTab} onChange={(id) => onChangeActiveTab(id as "layout" | "color" | "text" | "border")} />
      )}

      {tabPanelBody}

      {/* Same quick-access icons as .collapsedRail's own .collapsedIconGroup
          (Add photos/Reorder/quantity-for-all), just laid out as a
          horizontal row instead of a vertical column — the expanded panel
          is wide rather than tall (see .expandedIconRow's own doc comment).
          Pinned to the bottom of the panel (sticky, see the CSS), same as
          .collapsedIconGroup's own margin-top:auto placement in the
          collapsed rail, rather than sitting right under the product bar.
          Sort by date lives back in PrintUnitEditorPage's own header
          instead (its own .reorderSortWrap), not here. */}
      <div className={styles.expandedIconRow}>
        <button type="button" className={styles.expandedAddPhotoBtn} onClick={onAddPhotos}>
          <Plus size={16} strokeWidth={2.5} />
          {t("print:editor.sidebar.add_photos", "Ajouter des photos")}
        </button>

        <div className={styles.expandedIconRowRight}>
          {onEnterReorderMode && (
            <button
              type="button"
              className={classNames(styles.collapsedIconBtn, styles.tooltipTrigger, styles.tooltipTrigger_top)}
              onClick={onEnterReorderMode}
              aria-label={t("print:editor.reorder.title", "Reorder prints")}
              data-tooltip={t("print:editor.reorder.title", "Reorder prints")}
            >
              <ArrowUpDown size={16} strokeWidth={2.5} />
            </button>
          )}

          {onSetQuantityForAll && (
            <button
              type="button"
              className={classNames(styles.collapsedIconBtn, styles.tooltipTrigger, styles.tooltipTrigger_topRight)}
              onClick={onSetQuantityForAll}
              aria-label={t("print:editor.quantity_all_menu", "Set quantity for all")}
              data-tooltip={t("print:editor.quantity_all_menu", "Set quantity for all")}
            >
              <Hash size={16} strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>
    </>
  );

  if (isMobile) {
    return (
      <>
        {/* No dark backdrop — matching book editor's own panelWrap exactly:
           CoverEditorScreen/PageEditorScreen never dim their own
           previewScroll behind the sheet, they just let it show clearly
           above/behind panelWrap's own translated position (PrintUnit's
           equivalent, PrintPreviewOverlay's own .textZoomOverlay, is
           already absolutely positioned to fill the same .body region
           behind this sheet — see its own comment). Dismissing now goes
           through this row's own close/back button (below) or
           PrintPreviewOverlay's own X, same two affordances book editor
           relies on instead of a tap-outside backdrop. */}
        {/* Same drag-to-expand/collapse mechanism as the book editor's own
            mobile panelWrap (CoverEditorScreen.tsx/PageEditorScreen.tsx) —
            see the isCarouselTabActive/isExpanded block above for the full
            gesture-arming logic and why it's built this way. Declarative
            `animate={{y}}` + `initial={false}`, not an imperatively-driven
            MotionValue — exactly panelWrap's own recipe, copied rather
            than the workaround an earlier version of this used here
            (worried the declarative prop would stop retargeting once drag
            had touched the same MotionValue): book editor's own panelWrap
            uses this same combination of `animate` and `drag="y"` on one
            element without that problem, so there was nothing to work
            around. isCarouselTabActive is unconditionally true (see its
            own comment above), so drag/dragConstraints are live on every
            tab and sub-tab alike — Mises en page, Couleurs, Bordure, and
            all three of Texte's own Texte/Police/Couleur views — matching
            book editor's own isLayoutTabActive, which is likewise never
            gated per-tab. */}
        <motion.div
          ref={panelWrapRef}
          className={styles.mobileSheet}
          role="dialog"
          aria-modal="true"
          aria-hidden={!hasSelection}
          // Now mounted unconditionally on mobile (see
          // PrintUnitEditorPage's own call site comment) — parked fully
          // off-screen via this same y transform, rather than unmounted,
          // whenever nothing's selected. That keeps the sheet's subtree
          // pre-painted, so opening it is just a transform animation on
          // already-laid-out DOM instead of a fresh mount racing the
          // slide-up spring for main-thread time (the actual cause of the
          // open-tap stutter this replaced).
          animate={{ y: !hasSelection ? "100%" : isExpanded ? 0 : collapsedY }}
          initial={{ y: "100%" }}
          transition={PANEL_SPRING}
          style={{ pointerEvents: hasSelection ? "auto" : "none" }}
          drag={isCarouselTabActive && hasSelection ? "y" : false}
          dragListener={false}
          dragControls={dragControls}
          dragConstraints={{ top: 0, bottom: collapsedY }}
          dragElastic={0.15}
          onDragEnd={handlePanelDragEnd}
          onPointerDown={handlePanelPointerDown}
        >
          {/* Collapsed-only — copied directly from the book editor's own
              PanelExpandToggle (BookSidebar.tsx/Panels.module.css): a
              zero-height row pinned to panelWrap's own top edge
              (.panelExpandToggleRow), so the button itself — translateY
              (-50%) straddles that same edge, half above/half below it —
              rides along with the sheet's own animated position for free
              instead of needing a second, independently-computed offset.
              Right-aligned (48px in from the right edge), same as book
              editor — that puts it just above and slightly left of the
              close/collapse button in the row below (12px in from that
              same edge), not literally the screen's top-left corner.
              hasSelection is required here too, not just isExpanded —
              panelWrap itself stays mounted and just translates to y:100%
              when nothing's selected (see its own comment), but this row
              is pinned to panelWrap's own top edge specifically, which
              after that translation sits right around the viewport's
              bottom edge — without this check the button kept rendering
              there and peeked a few px into view at the very bottom of
              the screen even with the sheet fully "closed". */}
          <AnimatePresence initial={false}>
            {isCarouselTabActive && !isExpanded && hasSelection && (
              <motion.div
                key="expand-toggle"
                className={styles.panelExpandToggleRow}
                initial={{ y: "-100%", opacity: 0.95 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "-100%", opacity: 0.95 }}
                transition={PANEL_SPRING}
              >
                <button
                  type="button"
                  className={styles.panelExpandToggle}
                  onClick={() => setIsExpanded(true)}
                  aria-label={t("print:editor.sidebar.expand_panel", "Expand")}
                >
                  <ChevronUp size={16} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Grab handle — present on every tab/sub-tab (isCarouselTabActive
              is unconditionally true, see its own comment above), same as
              the book editor's own panelGrabHandle. */}
          {/* Wraps the handle itself too, not just .tabsRow/tabPanelBody —
              collapsedY has to account for its 28px as well, or the sheet
              settles 28px further down than intended and pushes the
              handle itself half off the bottom of the screen.
              flex: isExpanded ? 1 : "none" — same isLayoutExpanded-gated
              flex:1 as the book editor's own .panelScroll_expanded
              (CoverEditorScreen.module.css), just applied here instead of
              via a CSS class since this div also has to stay a flex
              column itself for tabPanelBody's own nested flex:1 (see its
              "flex: useCarousel ? none : 1" below) to mean anything —
              without a flex parent that's inert. Gated on isExpanded
              alone (not useCarousel/isCarouselTabActive, which no longer
              vary per-tab at all) so it only ever grows during a genuine
              expand, exactly like panelScroll: a collapsed tab still peeks
              at its own natural content height, it never stretches to
              fill the sheet just for being on a particular tab. */}
          <div
            ref={collapsedContentRef}
            style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: isExpanded ? 1 : "none" }}
          >
            {/* No onPointerDown of its own — same as the book editor's own
                panelGrabHandle (CoverEditorScreen.tsx), which relies purely
                on this bubbling up to the outer motion.div's own
                onPointerDown (handlePanelPointerDown below): the grab
                handle sits outside panelContentRef, so that handler's own
                "outside content, arm immediately" branch already calls
                dragControls.start(e) for it. A second, separate handler
                right here used to call dragControls.start(e) *again* for
                the very same pointerdown — arming the same drag gesture
                twice in a row, back to back, synchronously — which is what
                was actually breaking the swipe-down-to-collapse gesture
                (confirmed live: the resulting drag never moved the sheet
                at all, and the browser's own native text-selection drag
                won the gesture instead, exactly the symptom of Framer
                Motion's PanSession getting confused by a second start()
                call on top of the first). */}
            {isCarouselTabActive && <div className={styles.panelGrabHandle} aria-hidden />}

            {/* Top row — copied directly from the book editor's own
                combinedCoverView carousel (BookSidebar.tsx): icon+label
                buttons (photoControlsStyles.toolbarBtn +
                panelStyles.designCarouselBtn) in a horizontal
                designCarousel, with a close (X) pinned at the row's own
                end (designCarouselClose). Tapping into "Texte" swaps the
                whole row (AnimatePresence, same designPanelSlideVariants
                the tab body itself uses) to its own Texte/Police/Couleur
                sub-nav — book editor's identical Text/Font/Colour/Overlay
                drill-down — with a back-chevron (designCarouselBack)
                replacing the close button, returning to "layout" (the
                only other tab ever alongside "text" — see the tabs array
                above, Couleurs and Texte are mutually exclusive by
                layoutType, so this is never ambiguous). */}
            <div className={panelStyles.designCarouselRow}>
              <div className={panelStyles.designCarousel}>
                <AnimatePresence mode="popLayout" initial={false} custom={isRichText ? 1 : -1}>
                  <motion.div
                    key={isRichText ? "text-row" : "normal-row"}
                    custom={isRichText ? 1 : -1}
                    variants={designPanelSlideVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.22, ease: "easeInOut" }}
                    // The actual flex row holding the tab buttons — this
                    // inline gap, not designCarousel's own 4px, is what was
                    // spacing them (designCarousel has only this one child,
                    // so its own gap never had anything to apply between).
                    style={{ display: "flex", gap: 24 }}
                  >
                    {isRichText ? (
                      <>
                        <button
                          type="button"
                          className={classNames(
                            photoControlsStyles.toolbarBtn,
                            panelStyles.designCarouselBtn,
                            mobileTextSubTab === "text" && panelStyles.designCarouselBtn_selected,
                          )}
                          onClick={() => setMobileTextSubTab("text")}
                        >
                          <Keyboard size={22} />
                          <span>{t("print:editor.sidebar.text_tab", "Texte")}</span>
                        </button>
                        <button
                          type="button"
                          className={classNames(
                            photoControlsStyles.toolbarBtn,
                            panelStyles.designCarouselBtn,
                            mobileTextSubTab === "style" && panelStyles.designCarouselBtn_selected,
                          )}
                          onClick={() => setMobileTextSubTab("style")}
                        >
                          <Sliders size={22} />
                          <span>{t("print:editor.sidebar.text_style", "Style")}</span>
                        </button>
                        <button
                          type="button"
                          className={classNames(
                            photoControlsStyles.toolbarBtn,
                            panelStyles.designCarouselBtn,
                            mobileTextSubTab === "font" && panelStyles.designCarouselBtn_selected,
                          )}
                          onClick={() => setMobileTextSubTab("font")}
                        >
                          <Type size={22} />
                          <span>{t("print:editor.sidebar.text_font", "Police")}</span>
                        </button>
                        <button
                          type="button"
                          className={classNames(
                            photoControlsStyles.toolbarBtn,
                            panelStyles.designCarouselBtn,
                            mobileTextSubTab === "color" && panelStyles.designCarouselBtn_selected,
                          )}
                          onClick={() => setMobileTextSubTab("color")}
                        >
                          <Palette size={22} />
                          <span>{t("print:editor.sidebar.text_color", "Couleur")}</span>
                        </button>
                      </>
                    ) : (
                      tabs.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          className={classNames(
                            photoControlsStyles.toolbarBtn,
                            panelStyles.designCarouselBtn,
                            safeActiveTab === tab.id && panelStyles.designCarouselBtn_selected,
                          )}
                          onClick={() => onChangeActiveTab(tab.id as "layout" | "color" | "text" | "border")}
                        >
                          {tab.id === "layout" ? (
                            <LayoutTemplate size={22} />
                          ) : tab.id === "border" ? (
                            <Ruler size={22} />
                          ) : tab.id === "text" ? (
                            <Type size={22} />
                          ) : (
                            <Palette size={22} />
                          )}
                          <span>{tab.label}</span>
                        </button>
                      ))
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
              {isRichText ? (
                <button
                  type="button"
                  className={panelStyles.designCarouselBack}
                  onClick={() => onChangeActiveTab("layout")}
                  aria-label={t("common:back", "Back")}
                >
                  <ChevronLeft size={20} />
                </button>
              ) : (
                // Same double duty as the book editor's own designCarouselClose
                // (BookSidebar.tsx): closes the whole sidebar while collapsed,
                // but once expanded (isCarouselTabActive's own Layout/Couleurs
                // grid taking over the screen) it collapses back down instead
                // — a full close from there would jump straight from "browsing
                // the grid" to "leave the editor entirely", too big a step. The
                // floating chevron-up (panelExpandToggle, top-left) is this
                // button's own mirror for the other direction — collapsed only,
                // gone once expanded — matching book editor's own pairing of a
                // floating expand toggle with this same close/collapse button.
                <button
                  type="button"
                  className={panelStyles.designCarouselClose}
                  onClick={isCarouselTabActive && isExpanded ? () => setIsExpanded(false) : onClose}
                  aria-label={
                    isCarouselTabActive && isExpanded
                      ? t("print:editor.sidebar.collapse_panel", "Collapse")
                      : t("common:close", "Close")
                  }
                >
                  {isCarouselTabActive && isExpanded ? <ChevronDown size={20} /> : <X size={20} />}
                </button>
              )}
            </div>

            {tabPanelBody}
          </div>
        </motion.div>
      </>
    );
  }

  // Manual expand/collapse toggle removed — the panel now only ever
  // expands automatically (selectPhoto sets isCollapsed false alongside
  // selectedPhotoId; onClose below sets both back), so this rail is always
  // reached with a real selection behind it, never idle.
  if (isCollapsed) {
    return (
      <aside className={classNames(styles.desktopPanel, styles.desktopPanel_collapsed)}>
          <div className={styles.collapsedRail}>
            {/* The whole block opens the format editor — the pencil is
                just an inline affordance next to the size, not a separate
                hit target of its own (a nested <button> couldn't sit
                inside this one anyway), so it's a plain icon. */}
            <div
              className={styles.collapsedMeta}
              onClick={onEditFormat ?? undefined}
              role={onEditFormat ? "button" : undefined}
              tabIndex={onEditFormat ? 0 : undefined}
              onKeyDown={
                onEditFormat
                  ? (e: ReactKeyboardEvent) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onEditFormat();
                      }
                    }
                  : undefined
              }
              aria-label={onEditFormat ? t("print:editor.sidebar.edit_format", "Modifier") : undefined}
            >
              <span className={styles.collapsedSize}>{sizeLabel}</span>
              <span className={styles.collapsedMetaPrice}>
                {priceDA.toLocaleString("fr-DZ")} DA
              </span>
              <span className={styles.collapsedMetaFinish}>
                {t(getPaperFinishEntry(paperFinish).nameTKey, getPaperFinishEntry(paperFinish).nameFallback)}
              </span>
              {/* Own centred row, not inline beside the size — that wrapped
                  onto a second line at this width (11×15/cm) and left the
                  affordance floating at an odd mid-height once it did.
                  Same green text-link + pencil recipe as .productEditBtn
                  just below (this rail's own expanded-panel equivalent)
                  and the book editor's own ProductSummaryBar.editBtn,
                  rather than a bare icon with no label. */}
              {onEditFormat && (
                <button type="button" onClick={onEditFormat} className={styles.collapsedMetaEditBtn}>
                  <Pencil size={13} strokeWidth={2.5} />
                  {t("print:editor.sidebar.edit_format", "Modifier")}
                </button>
              )}
            </div>
            {/* Pushed to the bottom of the rail (margin-top:auto below) —
                .collapsedMeta above stays pinned to the top instead of the
                whole rail centring as one block, so the size/price/finish
                info reads as a header for the panel rather than floating
                in the middle above a gap. */}
            <div className={styles.collapsedIconGroup}>
              {/* data-tooltip/.tooltipTrigger — same custom dark-bubble
                  tooltip as the main nav's own collapsed rail (NavBar's
                  .sideItem/MainLayout's .sideCollapseBtn) rather than the
                  native title tooltip (dropped here — both would otherwise
                  show at once), since the icon alone has to carry each
                  button's meaning at this width. */}
              <button
                type="button"
                className={classNames(styles.collapsedIconBtn, styles.collapsedIconBtn_addPhoto, styles.tooltipTrigger)}
                onClick={onAddPhotos}
                aria-label={t("print:editor.sidebar.add_photos", "Ajouter des photos")}
                data-tooltip={t("print:editor.sidebar.add_photos", "Ajouter des photos")}
              >
                <Plus size={18} />
              </button>

              {onEnterReorderMode && (
                <button
                  type="button"
                  className={classNames(styles.collapsedIconBtn, styles.tooltipTrigger)}
                  onClick={onEnterReorderMode}
                  aria-label={t("print:editor.reorder.title", "Reorder prints")}
                  data-tooltip={t("print:editor.reorder.title", "Reorder prints")}
                >
                  <ArrowUpDown size={16} strokeWidth={2.5} />
                </button>
              )}

              {onSetQuantityForAll && (
                <button
                  type="button"
                  className={classNames(styles.collapsedIconBtn, styles.tooltipTrigger)}
                  onClick={onSetQuantityForAll}
                  aria-label={t("print:editor.quantity_all_menu", "Set quantity for all")}
                  data-tooltip={t("print:editor.quantity_all_menu", "Set quantity for all")}
                >
                  <Hash size={16} strokeWidth={2.5} />
                </button>
              )}

            </div>
          </div>
      </aside>
    );
  }

  return (
    <aside className={styles.desktopPanel}>
      {desktopContent}
    </aside>
  );
};

type LayoutOptionProps = {
  active: boolean;
  onClick: () => void;
  preview: React.ReactNode;
  label: string;
  /** Fixed-width carousel cell instead of a 2-column grid share — see
   * PrintUnitSidebar's own useCarousel. */
  carousel?: boolean;
};

// No visible label under the preview on purpose — the icon alone is
// meant to read clearly enough on its own; `label` still names the
// button for screen readers/tooltips instead of disappearing entirely.
const LayoutOption = ({ active, onClick, preview, label, carousel }: LayoutOptionProps) => (
  <button
    type="button"
    className={classNames(styles.layoutOption, carousel && styles.layoutOption_carousel, active && styles.layoutOption_active)}
    onClick={onClick}
    aria-label={label}
    aria-pressed={active}
    title={label}
  >
    <div className={styles.layoutOptionPreviewFrame}>
      {preview}
      {active && (
        <span className={styles.selectedMark} aria-hidden>
          <Check size={14} strokeWidth={3} />
        </span>
      )}
    </div>
  </button>
);

