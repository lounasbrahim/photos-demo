import { useSelector } from "@xstate/react";
import type { GenericBookPage } from "@/locales/lib/bookCommons";
import { cropPhoto } from "@/locales/lib/bookCommons";
import { useBookContext, useBookEditorContext } from "../Context";
import { BookEditorMode } from "../types";
import type { PageIndex } from "../types";
import { layoutById } from "@/locales/lib/bookCommons";

/**
 * Stable DOM id for a book page, shared between the rendered spread (which
 * sets it) and anything that needs to scroll straight to a page (e.g. the
 * low-resolution warning banner). `page` is the 1-based number shown to
 * users ("Page 3"), matching book.pages' 0-based index + 1.
 */
export const bookPageDomId = (page: "frontCover" | "backCover" | number): string =>
  typeof page === "number" ? `book-page-${page}` : `book-page-${page === "frontCover" ? "front-cover" : "back-cover"}`;

/**
 * Scrolls the desktop grid to whichever page is currently open in the
 * docked sidebar (layout, background, text, photo — any edit), if it's
 * not already fully in view — block:"nearest" is a no-op otherwise. Every
 * desktop sidebar panel that mutates a specific page should call this
 * after dispatching, same as PanelLayouts' own applyLayout already did
 * first. Mobile never calls this: its own page editors (PageEditorScreen/
 * CoverEditorScreen) are full-screen takeovers with no grid behind them to
 * scroll.
 */
export const scrollBookPageIntoView = (pageIndex: PageIndex) => {
  const domId =
    pageIndex === "frontCover" || pageIndex === "backCover" ? bookPageDomId(pageIndex) : bookPageDomId(pageIndex + 1);
  document.getElementById(domId)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

/**
 * Stable per-page identity derived from object identity, not index — page
 * objects keep their identity across reorders/edits until actually mutated,
 * so this survives page moves (unlike an array index). Shared between the
 * live editor's SpreadPage and DeletePagesOverlay's grid so both sides of
 * the Delete fly-in/out transition (see deletePageLayoutId) agree on which
 * element is "the same page".
 */
const pageKeyMap = new WeakMap<any, string>();
let pageKeyCounter = 0;
export function getPageKey(page: any) {
  if (!pageKeyMap.has(page)) {
    pageKeyMap.set(page, `page-${++pageKeyCounter}`);
  }
  return pageKeyMap.get(page)!;
}

/**
 * framer-motion layoutId shared between a page's live-editor wrapper
 * (Spreads.tsx's SpreadPage) and its DeletePagesOverlay grid cell, so
 * opening/closing Delete FLIPs the page between the two positions instead
 * of popping.
 */
export const deletePageLayoutId = (page: any) => `delete-page-${getPageKey(page)}`;

/**
 * Returns a "preview" page with temporary layout applied (for the layout selector).
 * If no temp layout is being previewed, returns the original page.
 */
export const usePreviewPage = (page: GenericBookPage, pageIndex: PageIndex) => {
  const { photosById, bookModel } = useBookContext();
  const { service } = useBookEditorContext();

  const temporaryLayoutId = useSelector(service, (state) =>
    state.matches({ [BookEditorMode.EDIT_LAYOUT]: "idle" }) &&
    state.context.editLayout?.pageIndex === pageIndex
      ? state.context.editLayout.layoutId
      : null,
  );

  if (!temporaryLayoutId || temporaryLayoutId === page.layout.id) {
    return page;
  }

  const layouts = layoutById(bookModel.product.id);
  const newLayoutDesc = layouts[temporaryLayoutId] ?? {};

  return {
    layout: { id: temporaryLayoutId },
    photos:
      newLayoutDesc.photos?.map((_desc, photoIndex) => {
        const pagePhoto = page.photos[photoIndex];
        if (!pagePhoto) return null;
        const photo = photosById[pagePhoto.photoId];
        const defaultRatio = _desc.width / _desc.height;
        const ci = photo?.metadata.width && photo?.metadata.height
          ? cropPhoto(photo, defaultRatio)
          : pagePhoto.cropInfo;
        return { ...pagePhoto, cropInfo: ci };
      }) ?? [],
    texts: page.texts,
    colors: page.colors,
    backgrounds: page.backgrounds,
    // Previewing a different ("Classique") layout drops the thematic template
    coverTemplateId: null,
    backgroundTexture: page.backgroundTexture,
    fontFamily: page.fontFamily,
    fontSize: page.fontSize,
    textColor: page.textColor,
    fontWeight: page.fontWeight,
    fontStyle: page.fontStyle,
    textShadow: page.textShadow,
    textOverlayColor: page.textOverlayColor,
    textOverlayPadding: page.textOverlayPadding,
    textOverlayOpacity: page.textOverlayOpacity,
    textOverlayWidth: page.textOverlayWidth,
  };
};
