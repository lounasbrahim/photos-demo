import type { BookModel, GenericBookPage, BookEditorPhotosForRenderById } from "@/locales/lib/bookCommons";
// Straight from ./BookContext, not the ../Edit/Context barrel — this
// component only ever renders a static, read-only cover thumbnail (no
// editing UI), but the barrel re-exports BookEditorContext/
// BookManagerContext alongside BookContext, and those pull in @dnd-kit and
// the whole xstate editor machine. Importing through the barrel dragged
// ~236KB of drag-and-drop/state-machine code into this "just show a
// thumbnail" chunk — confirmed via a bundle treemap — even though nothing
// here ever uses it.
import { BookDataContextProvider } from "../Edit/Context/BookContext";
import { BookPageContextProvider } from "../Edit/Layout/PageContext";
import { ThumbnailPageLayout } from "../Edit/PageLayout/ThumbnailPageLayout";

type Props = {
  bookModel: BookModel;
  frontCoverPage: GenericBookPage;
  photosById: BookEditorPhotosForRenderById;
  albumId: string | null | undefined;
  orderId: string;
};

/**
 * Renders the actual front cover — same layout, photos and crops as the
 * "Edit page > Layouts" preview — for use as a small item thumbnail outside
 * the book editor (e.g. the checkout item card).
 */
export const BookCoverThumb = ({ bookModel, frontCoverPage, photosById, albumId, orderId }: Props) => {
  const canvasSize = bookModel.product.front?.size;
  const aspectRatio = canvasSize ? `${canvasSize.width} / ${canvasSize.height}` : "3 / 4";

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          position: "relative",
          aspectRatio,
          height: "82%",
          maxWidth: "82%",
          borderRadius: 4,
          overflow: "hidden",
          boxShadow: "0 4px 12px rgba(20, 20, 20, 0.32), 0 1px 4px rgba(20, 20, 20, 0.2)",
        }}
      >
        <BookDataContextProvider bookModel={bookModel} photosById={photosById} albumId={albumId} orderId={orderId}>
          <BookPageContextProvider page={frontCoverPage} pageIndex="frontCover">
            <ThumbnailPageLayout />
          </BookPageContextProvider>
        </BookDataContextProvider>
      </div>
    </div>
  );
};
