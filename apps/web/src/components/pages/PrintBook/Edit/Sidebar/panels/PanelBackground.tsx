import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { useSelector } from "@xstate/react";
import { classNames, CircularProgress } from "@hubside/ui";
import { AnimatePresence, motion } from "framer-motion";
import { Image, Shapes } from "lucide-react";
import { ScrollFadeEdges } from "@/components/atoms";
import { useHorizontalScrollEdges } from "@/components/hooks";
import {
  PRINT_SAFE_COLORS,
  PICKER_BACKGROUND_TEXTURES,
  DEFAULT_COVER_LAYOUT_COLORS,
  DEFAULT_COVER_LAYOUT_TEXTURES,
} from "@/locales/lib/bookCommons";
import { useBookData, useBookActions, useSidebarNavContext } from "../../Context";
import type { BackgroundTab } from "../../Context/sidebarNav.machine";
import type { PageIndex } from "../../types";
import { scrollBookPageIntoView } from "../../Layout/Spreads.hooks";
import { SidebarTabs } from "../SidebarTabs";
import panelStyles from "./Panels.module.css";
import sidebarTabsStyles from "../SidebarTabs.module.css";

const TEXTURES_PER_PAGE = 12;

// Same slide direction convention as BookSidebar's Design carousel: moving
// right (Couleur → Motif) enters from the right and exits left, moving
// left does the reverse.
const backgroundTabSlideVariants = {
  enter: (direction: number) => ({ x: direction > 0 ? "100%" : "-100%", opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction > 0 ? "-100%" : "100%", opacity: 0 }),
};

type Props = {
  pageIndex: PageIndex;
  // Owned by CoverEditorScreen/PageEditorScreen (their own isLayoutExpanded,
  // flipped by panelWrap's own swipe-up/down gesture and its expand
  // button), threaded down through EditSidebar as a plain prop — same
  // contract as PanelLayouts'/PanelMyAlbums' own isExpanded. Swaps the
  // colour/texture carousels below from their compact mobile row to the
  // same full vertical grid desktop already uses once true.
  isExpanded?: boolean;
};

export const PanelBackground = ({ pageIndex, isExpanded = false }: Props) => {
  const { t } = useTranslation("print");
  const isMobile = useMedia("(max-width: 1023px)");
  const useCarousel = isMobile && !isExpanded;
  // Edge fades for the Couleur tab's .colorGrid_carousel and the Motif
  // tab's .textureCarousel below — only one of the two is ever mounted at
  // once (backgroundTab switch), but each still gets its own hook
  // instance rather than trying to share one ref across two elements.
  const colorScroll = useHorizontalScrollEdges<HTMLDivElement>();
  const textureScroll = useHorizontalScrollEdges<HTMLUListElement>();
  const { allPages, book } = useBookData();
  const { setPageColor, setPageBackgroundTexture } = useBookActions();
  const page = allPages[pageIndex];
  const layoutId = page.layout.id;
  const isBackCover = pageIndex === "backCover";

  // Same fallback rule as the live canvas (EditorPageLayout): an explicit
  // pick always wins; with none, the back cover mirrors the front cover's
  // colour, finally falling back to this layout's own default — so the
  // swatch highlighted here matches what's actually rendered on the canvas.
  const frontCoverColor =
    book.frontCoverPage.colors?.[0]
    ?? DEFAULT_COVER_LAYOUT_COLORS[book.frontCoverPage.layout.id]
    ?? null;
  const activeColor =
    page.colors?.[0]
    ?? (isBackCover ? frontCoverColor : null)
    ?? DEFAULT_COVER_LAYOUT_COLORS[layoutId]
    ?? null;
  // Matches EditorPageLayout's own fallback: a layout-specific default
  // texture (e.g. coverPolaroid4Back's "floral-back") applies on either
  // cover face; layouts with no back-side default (most of them) still
  // fall back to `activeColor` above there.
  const activeTexture =
    page.backgroundTexture
    ?? DEFAULT_COVER_LAYOUT_TEXTURES[layoutId]
    ?? null;

  const { service: sidebarNavService } = useSidebarNavContext();
  // backgroundTab/backgroundTabDirection now live in sidebarNavMachine (see
  // Context/sidebarNav.machine.ts). Sync to the actual page state so the
  // indicator is always correct — both on mount and when the user switches
  // pages — via useLayoutEffect (not useEffect): this used to be a lazy
  // useState initializer, synchronously correct from the very first paint;
  // an effect-based sync alone risks a one-frame flash of the wrong tab on
  // mount/page-switch, which useLayoutEffect (runs before paint) avoids.
  const backgroundTab = useSelector(sidebarNavService, (s) => s.context.backgroundTab);
  const backgroundTabDirection = useSelector(sidebarNavService, (s) => s.context.backgroundTabDirection);
  useLayoutEffect(() => {
    sidebarNavService.send({ type: "SYNC_BACKGROUND_TAB", hasTexture: !!activeTexture });
  }, [activeTexture, sidebarNavService]);
  const switchBackgroundTab = (tab: BackgroundTab) => sidebarNavService.send({ type: "SWITCH_BACKGROUND_TAB", tab });
  // Desktop's sidebar is docked beside the page grid — see
  // scrollBookPageIntoView's own doc comment. Not on mobile, whose page
  // editors are full-screen takeovers with no grid behind them.
  const handleSetColor = (color: string) => {
    setPageColor(pageIndex, color);
    if (!isMobile) scrollBookPageIntoView(pageIndex);
  };
  const handleSetTexture = (textureId: string | null) => {
    setPageBackgroundTexture(pageIndex, textureId);
    if (!isMobile) scrollBookPageIntoView(pageIndex);
  };
  const [visibleCount, setVisibleCount] = useState(TEXTURES_PER_PAGE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  // Tracks which texture thumbnails have actually finished loading. Rather
  // than mounting <img> tags straight away (even behind a spinner overlay,
  // that still means the browser fetches/decodes a whole page's worth the
  // instant it's revealed — the actual source of the scroll-time jank), each
  // texture is preloaded in the background via a bare Image() below; only
  // once that's confirmed loaded does the real <img> get rendered at all —
  // until then, only the loader shows.
  const [loadedTextureIds, setLoadedTextureIds] = useState<Set<string>>(new Set());
  // Textures preloaded around the same time (e.g. a page of already-cached
  // images) fire their onload callbacks as separate browser tasks, each of
  // which would otherwise trigger its own re-render right as the tab-switch
  // slide animation is playing. Coalescing same-frame completions into one
  // rAF-batched state update keeps that to at most one extra render per
  // frame instead of up to TEXTURES_PER_PAGE.
  const pendingLoadedRef = useRef<Set<string>>(new Set());
  const flushScheduledRef = useRef(false);
  const markTextureLoaded = (id: string) => {
    pendingLoadedRef.current.add(id);
    if (flushScheduledRef.current) return;
    flushScheduledRef.current = true;
    requestAnimationFrame(() => {
      flushScheduledRef.current = false;
      const pending = pendingLoadedRef.current;
      pendingLoadedRef.current = new Set();
      setLoadedTextureIds((prev) => {
        const next = new Set(prev);
        pending.forEach((id) => next.add(id));
        return next;
      });
    });
  };

  const visibleTextures = useMemo(
    () => PICKER_BACKGROUND_TEXTURES.slice(0, visibleCount),
    [visibleCount],
  );

  // Preloads whatever the current page of textures is — runs again only
  // when visibleCount grows (pagination reveals a new page), not on every
  // individual load, so already-loaded ids are skipped rather than refetched.
  useEffect(() => {
    visibleTextures.forEach((texture) => {
      if (loadedTextureIds.has(texture.id)) return;
      const img = new window.Image();
      img.decoding = "async";
      img.onload = () => markTextureLoaded(texture.id);
      img.src = texture.src;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTextures]);

  const hasMore = visibleCount < PICKER_BACKGROUND_TEXTURES.length;

  useEffect(() => {
    if (!sentinelRef.current || !hasMore || backgroundTab !== "motif") return;

    // No `root` here defaults to the browser viewport — but the sentinel
    // actually scrolls inside a much smaller container: EditSidebar's own
    // `overflow: auto` panel on desktop, or .textureCarousel's own
    // `overflow-x: auto` row on mobile. Against the viewport, the sentinel
    // can read as "intersecting" (and start loading more textures) well
    // before it's actually visible in that clipped, scrolled container —
    // firing load bursts (state updates → re-renders → image decode) during
    // the scroll gesture itself, which is what reads as scroll jank.
    // Scoping `root` to the real scrolling ancestor fixes the calculation.
    // Checks both axes since which one is scrollable differs between the
    // two layouts (mobile's carousel scrolls horizontally, desktop's grid
    // vertically via its EditSidebar ancestor).
    const getScrollParent = (el: HTMLElement | null): HTMLElement | null => {
      let node = el?.parentElement ?? null;
      while (node) {
        const { overflowX, overflowY } = getComputedStyle(node);
        if (["auto", "scroll"].includes(overflowX) || ["auto", "scroll"].includes(overflowY)) return node;
        node = node.parentElement;
      }
      return null;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isLoadingMore) {
          setIsLoadingMore(true);
          setTimeout(() => {
            setVisibleCount((prev) => prev + TEXTURES_PER_PAGE);
            setIsLoadingMore(false);
          }, 300);
        }
      },
      { root: getScrollParent(sentinelRef.current), rootMargin: "100px", threshold: 0 },
    );

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, backgroundTab]);

  const backgroundTabs = [
    { id: "cover", label: t("book_sidebar.tabPanels.background.cover_background_label", "Couleur"), icon: <Image size={16} /> },
    { id: "motif", label: t("book_sidebar.tabPanels.background.motif_label", "Motif"), icon: <Shapes size={16} /> },
  ];

  return (
    <div>
      <div className={panelStyles.tabsContainer}>
        <div className={panelStyles.tabsWrapper}>
          <SidebarTabs
            tabs={backgroundTabs}
            activeTab={backgroundTab}
            onChange={(id) => switchBackgroundTab(id as BackgroundTab)}
            variant="segmented"
            className={sidebarTabsStyles.tabsSegmented_flush}
          />
        </div>
      </div>

      <div style={{ position: "relative", overflow: "hidden", padding: "8px" }}>
      <AnimatePresence mode="popLayout" initial={false} custom={backgroundTabDirection}>
      <motion.div
        key={backgroundTab}
        custom={backgroundTabDirection}
        variants={backgroundTabSlideVariants}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{ duration: 0.22, ease: "easeInOut" }}
      >
      {backgroundTab === "cover" && (
        <>
          <div
            ref={colorScroll.ref}
            className={classNames(
              panelStyles.colorGrid,
              useCarousel && panelStyles.colorGrid_carousel,
              useCarousel && panelStyles.colorGrid_carousel_2row,
            )}
          >
            {PRINT_SAFE_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={classNames(
                  panelStyles.colorSwatch,
                  activeColor === color && panelStyles.colorSwatch_selected,
                )}
                style={{ backgroundColor: color }}
                onClick={() => handleSetColor(color)}
                aria-label={color}
                aria-pressed={activeColor === color}
              />
            ))}
          </div>
          {useCarousel && (
            <ScrollFadeEdges canScrollLeft={colorScroll.canScrollLeft} canScrollRight={colorScroll.canScrollRight} />
          )}
        </>
      )}

      {/* Mobile: same page-at-a-time loading as desktop's grid below (see
          visibleTextures/hasMore) instead of the full list at once — one
          scrollable row, no name under each thumbnail, just the swatches. */}
      {backgroundTab === "motif" && useCarousel && (
        <div style={{ position: "relative" }}>
        <ul ref={textureScroll.ref} className={panelStyles.textureCarousel}>
          <li className={panelStyles.textureCarouselCell}>
            <button
              type="button"
              className={classNames(
                panelStyles.coverThemeButton,
                panelStyles.colorSwatch_none,
                !activeTexture && panelStyles.coverThemeButton_selected,
              )}
              onClick={() => handleSetTexture(null)}
              aria-pressed={!activeTexture}
              aria-label={t("book_sidebar.tabPanels.background.motif_none", "Aucun")}
            />
          </li>
          {visibleTextures.map((texture) => {
            const isSelected = activeTexture === texture.id;
            const isLoaded = loadedTextureIds.has(texture.id);
            return (
              <li key={texture.id} className={panelStyles.textureCarouselCell}>
                <button
                  type="button"
                  className={classNames(
                    panelStyles.coverThemeButton,
                    isSelected && panelStyles.coverThemeButton_selected,
                  )}
                  onClick={() => handleSetTexture(texture.id)}
                  aria-pressed={isSelected}
                  aria-label={texture.label}
                >
                  {isLoaded ? (
                    <img
                      className={panelStyles.textureThumb}
                      src={texture.src}
                      alt=""
                      aria-hidden="true"
                      width={96}
                      height={96}
                    />
                  ) : (
                    <div className={panelStyles.textureThumbLoader}>
                      <CircularProgress className={panelStyles.spinner} />
                    </div>
                  )}
                </button>
              </li>
            );
          })}
          {hasMore && (
            <li className={panelStyles.textureCarouselCell}>
              <div ref={sentinelRef} className={panelStyles.sentinel}>
                {isLoadingMore && (
                  <div className={panelStyles.loadingContainer}>
                    <CircularProgress className={panelStyles.spinner} />
                  </div>
                )}
              </div>
            </li>
          )}
        </ul>
        <ScrollFadeEdges canScrollLeft={textureScroll.canScrollLeft} canScrollRight={textureScroll.canScrollRight} />
        </div>
      )}

      {backgroundTab === "motif" && !useCarousel && (
        <ul className={panelStyles.coverThemeGrid}>
          <li className={panelStyles.coverThemeCell}>
            <button
              type="button"
              className={classNames(
                panelStyles.coverThemeButton,
                panelStyles.colorSwatch_none,
                !activeTexture && panelStyles.coverThemeButton_selected,
              )}
              onClick={() => handleSetTexture(null)}
              aria-pressed={!activeTexture}
            />
            <span className={panelStyles.coverThemeLabel}>
              {t("book_sidebar.tabPanels.background.motif_none", "Aucun")}
            </span>
          </li>
          {visibleTextures.map((texture) => {
            const isSelected = activeTexture === texture.id;
            const isLoaded = loadedTextureIds.has(texture.id);
            return (
              <li key={texture.id} className={panelStyles.coverThemeCell}>
                <button
                  type="button"
                  className={classNames(
                    panelStyles.coverThemeButton,
                    isSelected && panelStyles.coverThemeButton_selected,
                  )}
                  onClick={() => handleSetTexture(texture.id)}
                  aria-pressed={isSelected}
                >
                  {isLoaded ? (
                    <img
                      className={panelStyles.textureThumb}
                      src={texture.src}
                      alt=""
                      aria-hidden="true"
                      width={96}
                      height={96}
                    />
                  ) : (
                    <div className={panelStyles.textureThumbLoader}>
                      <CircularProgress className={panelStyles.spinner} />
                    </div>
                  )}
                </button>
                <span className={panelStyles.coverThemeLabel}>{texture.label}</span>
              </li>
            );
          })}
          {hasMore && (
            <div ref={sentinelRef} className={panelStyles.sentinel}>
              {isLoadingMore && (
                <div className={panelStyles.loadingContainer}>
                  <CircularProgress className={panelStyles.spinner} />
                </div>
              )}
            </div>
          )}
        </ul>
      )}
      </motion.div>
      </AnimatePresence>
      </div>
    </div>
  );
};
