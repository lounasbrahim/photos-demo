import { trpc } from "@/locales/lib/trpc";
import { BookCommentsView } from "./BookCommentsView";

type Props = {
  orderId: string;
  isOpen: boolean;
  onClose: () => void;
  /** Forwarded to BookCommentsView as-is — see its own doc comment. */
  initialTargetKey?: string;
  /** Forwarded to BookCommentsView as-is — see its own doc comment. */
  initialView?: "comments" | "likes";
};

/** Thin trpc wiring for the pro's own (authenticated) book editor session —
 * BookCommentsView is the shared, product-agnostic presentational piece,
 * also used by SharedBookPage.tsx for the client-facing share-link session
 * (which goes through orders.createSharedComment/books.getSharedComments
 * instead, since a guest has no account). The author's name comes from
 * their pro profile server-side (see orders.ts's createComment route), so
 * unlike the guest path this never needs requireAuthorName. */
export const BookCommentsPanel = ({ orderId, isOpen, onClose, initialTargetKey, initialView }: Props) => {
  const utils = trpc.useUtils();

  const { data: comments, isLoading } = trpc.orders.getComments.useQuery(
    { orderId },
    { enabled: isOpen },
  );

  // Likes tab's own count badge — BookCommentsView fetches everything else
  // Likes-specific (likers list, the toggle itself) directly, only the
  // aggregate counts come from here (see its own favoriteCounts doc
  // comment).
  const { data: favoriteCounts } = trpc.orders.getPageFavoriteCounts.useQuery(
    { orderId },
    { enabled: isOpen, refetchInterval: 20000 },
  );

  const createComment = trpc.orders.createComment.useMutation({
    onSuccess: () => {
      utils.orders.getComments.invalidate({ orderId });
      utils.orders.getCommentCount.invalidate({ orderId });
    },
  });

  return (
    <BookCommentsView
      isOpen={isOpen}
      onClose={onClose}
      comments={comments}
      isLoading={isLoading}
      isSubmitting={createComment.isPending}
      onSubmit={(pageIndex, content) => createComment.mutate({ orderId, content, pageIndex })}
      initialTargetKey={initialTargetKey}
      initialView={initialView}
      favoriteCounts={favoriteCounts}
    />
  );
};
