import { useCallback, createContext, useContext, useEffect, useMemo } from "react";
import type { FC, ReactNode } from "react";
import { useInterpret } from "@xstate/react";
import {
  DndContext,
  useSensors,
  useSensor,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";

import { BookEditorMode } from "../types";
import type { DraggedPhotoData, PageIndex } from "../types";
import {
  bookEditorMachine,
  type BookEditorService,
  type ResolveWaitingForPhotoEvent,
} from "./bookEditor.machine";
import { useBookData, useBookActions } from "./BookManagerContext";

// Sidebar/panel navigation state (which tab is showing, textarea-focus
// requests) used to live here as ad-hoc MutableRefObjects
// (openTextPanelRef/pendingOpenTextRef/pendingFocusTextareaRef) standing in
// for events this context didn't formally know about, plus a plain
// textFocused useState that re-rendered every consumer of this whole
// context on every focus/blur. All of that now lives in its own sibling
// machine — see Context/sidebarNav.machine.ts + SidebarNavContext.tsx.
type BookEditorContextType = {
  service: BookEditorService;
};
const BookEditorContext = createContext<BookEditorContextType>(
  {} as BookEditorContextType,
);

const updatePhoto = (
  photos: any[] | null | undefined,
  photoIndex: number,
  photoId: string | null,
) => {
  const arr = [...(photos ?? [])];
  arr[photoIndex] = photoId ? { photoId } : null;
  return arr;
};

type Props = { children: ReactNode; initialBookMode?: BookEditorMode };

export const BookEditorContextProvider: FC<Props> = ({
  children,
  initialBookMode = BookEditorMode.EDIT,
}) => {
  const { allPages } = useBookData();
  const {
    setPageLayout,
    setPagePhotos,
    reorderPages,
    setPhotoCropInfo,
  } = useBookActions();

  const updateBookPhoto = useCallback(
    (pageIndex: PageIndex, photoIndex: number, photoId: string | null) => {
      setPagePhotos(
        pageIndex,
        updatePhoto(allPages[pageIndex]?.photos, photoIndex, photoId),
      );
    },
    [allPages, setPagePhotos],
  );

  const service = useInterpret(bookEditorMachine, {
    actions: {
      resolveWaitingForPhoto: (context, event) => {
        const ev = event as ResolveWaitingForPhotoEvent;
        if (!context.awaitingPage || !ev.photoId) return;
        updateBookPhoto(
          context.awaitingPage.pageIndex,
          context.awaitingPage.photoIndex,
          ev.photoId,
        );
        // Desktop's sidebar is docked beside the page grid, so seeing the
        // change means the page actually being in view — this is the
        // empty-slot "add a photo"/PhotoControls' own "Replace" flow (both
        // funnel through awaitingPage), picked from the sidebar's photo
        // grid. block:"nearest" is a no-op if it's already fully visible.
        // Not Spreads.hooks' own scrollBookPageIntoView/bookPageDomId —
        // importing those here would cycle back through the Context
        // barrel (Spreads.hooks imports useBookEditorContext, defined in
        // *this* file) — so this inlines the same tiny id computation
        // instead. window.matchMedia (not useMedia/a hook) deliberately:
        // this closure is captured once by useInterpret at mount, so a
        // hook value here would go stale across a later mobile↔desktop
        // resize; a plain synchronous check has nothing to go stale.
        if (!window.matchMedia("(max-width: 1023px)").matches) {
          const targetPage = context.awaitingPage.pageIndex;
          const domId =
            targetPage === "frontCover" || targetPage === "backCover"
              ? `book-page-${targetPage === "frontCover" ? "front-cover" : "back-cover"}`
              : `book-page-${targetPage + 1}`;
          document.getElementById(domId)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      },

      updateOrder: (context) => {
        if (!context.newIndices) return;
        reorderPages(context.newIndices);
      },

      // Called on exit from droppingPhoto state → place the photo in its slot
      exitDropping: (context) => {
        if (!context.dropInfo) return;
        const { pageIndex, photoIndex, photoId } = context.dropInfo;
        updateBookPhoto(pageIndex, photoIndex, photoId);
      },

      removePhotoFromSlot: (context) => {
        if (!context.editSlot) return;
        updateBookPhoto(
          context.editSlot.pageIndex,
          context.editSlot.photoIndex,
          null,
        );
      },

      // Called on exit from editLayout state → apply the chosen layout
      resolveLayout: (context) => {
        if (!context.editLayout) return;
        const { pageIndex, layoutId } = context.editLayout;
        setPageLayout(pageIndex, layoutId);
      },

      resolveCropPhoto: (context) => {
        if (!context.cropPhoto?.cropInfo) return;
        setPhotoCropInfo(
          context.cropPhoto.pageIndex,
          context.cropPhoto.photoIndex,
          context.cropPhoto.cropInfo,
        );
      },
    },
  });

  useEffect(() => {
    if (initialBookMode === BookEditorMode.PREVIEW) {
      service.send({ type: "PREVIEW", initialSpread: 0 });
      const timer = setTimeout(() => {
        service.send({ type: "SET_PREVIEW_VIEW_MODE", mode: "book" });
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [initialBookMode, service]);

  const sensors = useSensors(
    // Without a distance constraint, dnd-kit starts tracking a drag (and
    // suppresses the click that would otherwise follow) on the very first
    // pixel of mouse movement during mousedown→mouseup — which real clicks
    // almost always have a little of, from ordinary hand tremor. That was
    // swallowing plain clicks on sidebar photo cells (BookSidebar.tsx's own
    // click-to-add-to-selected-page). 8px is dnd-kit's own commonly used
    // threshold — small enough that an intentional drag still starts
    // immediately, large enough that a stationary click reliably stays a
    // click.
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const onDragStart = useCallback(
    (event: any) => {
      if (event.active?.data?.current?.type === "photo") {
        service.send("DRAG_PHOTO", {
          photoId: (event.active.data.current as DraggedPhotoData).photoId,
        });
      }
    },
    [service],
  );

  const onDragEnd = useCallback(
    (event: any) => {
      const { over, active } = event;
      if (active?.data?.current?.type !== "photo") return;

      const draggedPhotoId = service.getSnapshot().context.activePhotoId;

      if (over?.data?.current?.accepts === "photo" && draggedPhotoId) {
        const pageIndex = over.data.current?.pageIndex as PageIndex;
        const photoIndex = over.data.current?.photoIndex;
        if (typeof photoIndex === "number") {
          service.send("DRAG_DONE", {
            dropInfo: { pageIndex, photoIndex, photoId: draggedPhotoId },
          });
        } else {
          service.send("DRAG_DONE", { dropInfo: null });
        }
      } else {
        service.send("DRAG_DONE", { dropInfo: null });
      }

      // v2 has no drop animation — send DROP_DONE immediately so the machine
      // exits droppingPhoto and the exitDropping action places the photo.
      setTimeout(() => service.send("DROP_DONE"), 0);
    },
    [service],
  );

  // `service` (an xstate interpreter from useInterpret) is already stable
  // across renders on its own — but this provider re-renders on every book
  // edit regardless (useBookData() above), and an unmemoized `{ service }`
  // literal would hand every single one of that constant re-render's
  // renders a NEW object down to every consumer of useBookEditorContext()
  // — nearly every component in this editor (BookPage, EditorPageLayout,
  // PrintBookText, PrintBookPhoto, ...). Confirmed live via Chrome DevTools:
  // this alone was enough to re-render every page on every keystroke, even
  // after BookDataContext/PageContext/BookEditorUIContext were all
  // correctly scoped — a Context value change bypasses memoization
  // downstream no matter how well-scoped everything below it is.
  const contextValue = useMemo<BookEditorContextType>(() => ({ service }), [service]);

  return (
    <BookEditorContext.Provider value={contextValue}>
      <DndContext
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        sensors={sensors}
      >
        {children}
      </DndContext>
    </BookEditorContext.Provider>
  );
};

export const useBookEditorContext = () => useContext(BookEditorContext);
