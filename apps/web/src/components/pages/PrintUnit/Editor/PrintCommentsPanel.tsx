import { trpc } from "@/locales/lib/trpc";
import { PrintCommentsView, type PrintCommentTarget } from "./PrintCommentsView";

type Props = {
  orderId: string;
  targets: PrintCommentTarget[];
  widthMm: number;
  heightMm: number;
  isSquare: boolean;
  initialPhotoId?: string;
  initialView?: "comments" | "likes";
  onClose: () => void;
};

/** Thin trpc wiring for the pro's own (authenticated) print editor session —
 * mirrors BookCommentsPanel.tsx exactly (same orders.getComments/
 * createComment procedures, same orderComments table — pageIndex just
 * holds a photoId instead of a book page key here, see PrintCommentsView's
 * own doc comment). */
export const PrintCommentsPanel = ({
  orderId,
  targets,
  widthMm,
  heightMm,
  isSquare,
  initialPhotoId,
  initialView,
  onClose,
}: Props) => {
  const utils = trpc.useUtils();

  // Polled (not just fetch-once-on-mount) — a guest can comment/like from
  // the shared page at any time while the pro has this panel sitting open,
  // same 20s cadence PrintUnitEditorPage's own header commentCount badge
  // already polls at.
  const { data: comments, isLoading } = trpc.orders.getComments.useQuery({ orderId }, { refetchInterval: 20000 });
  const { data: favoriteCounts } = trpc.orders.getFavoriteCounts.useQuery({ orderId }, { refetchInterval: 20000 });

  const createComment = trpc.orders.createComment.useMutation({
    onSuccess: () => {
      utils.orders.getComments.invalidate({ orderId });
      utils.orders.getCommentCount.invalidate({ orderId });
    },
  });

  return (
    <PrintCommentsView
      onClose={onClose}
      comments={comments}
      isLoading={isLoading}
      isSubmitting={createComment.isPending}
      onSubmit={(photoId, content) => createComment.mutate({ orderId, content, pageIndex: photoId })}
      targets={targets}
      favoriteCounts={favoriteCounts}
      orderId={orderId}
      widthMm={widthMm}
      heightMm={heightMm}
      isSquare={isSquare}
      initialPhotoId={initialPhotoId}
      initialView={initialView}
    />
  );
};
