import { useRef, lazy, Suspense } from "react";
import { useSelector } from "@xstate/react";
import { classNames } from "@hubside/ui";
import { BookLayout } from "../Layout/BookLayout";
import { DraggedPhoto } from "../DraggedPhoto/DraggedPhoto";
import { BookEditorToolbar } from "./BookEditorToolbar";
import { BookScroller } from "./BookScroller";
import { useBookEditorContext } from "../Context";
import { BookEditorMode } from "../types";
import { matchLayoutMode } from "../Context/bookEditorMachine.hooks";

// Lazy — only needed once a photo is actually sent into filter mode, and
// it already returns null internally whenever !isOpen (no AnimatePresence
// exit animation depending on staying mounted), so moving the isOpen
// check out to this component's own render (instead of always mounting it
// and letting it return null) is a safe, behavior-preserving way to defer
// the download until it's first opened.
const BookEditorFilterDialog = lazy(() =>
  import("./BookEditorFilterDialog").then((m) => ({ default: m.BookEditorFilterDialog })),
);

type Props = { className?: string };

export const BookEditor = ({ className }: Props) => {
  const { service } = useBookEditorContext();
  const isModeEdit = useSelector(service, (s) => s.matches("edit"));
  const isFilterOpen = useSelector(service, (s) =>
    matchLayoutMode(s, BookEditorMode.ADD_FILTER),
  );
  // This same div is the scroll container (`className` carries
  // PrintBook.module.css's `.bookEditor`, `overflow: auto`) — BookScroller
  // reads/drives its scrollTop directly rather than through React state,
  // since scroll position changes far more often than a render should.
  const viewportRef = useRef<HTMLDivElement>(null);

  return (
    <div ref={viewportRef} className={classNames(className)}>
      {isModeEdit && <DraggedPhoto />}
      <BookLayout />
      <BookEditorToolbar />
      {/* Crop dialog is rendered per-page inside BookPage (matches v1 pattern) */}
      {isFilterOpen && (
        <Suspense fallback={null}>
          <BookEditorFilterDialog
            isOpen={isFilterOpen}
            cancel={() => service.send("CANCEL_FILTER_PHOTO_MODE")}
          />
        </Suspense>
      )}
      <BookScroller viewportRef={viewportRef} />
    </div>
  );
};
