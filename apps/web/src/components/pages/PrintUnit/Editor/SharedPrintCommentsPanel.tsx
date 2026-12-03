import { useState } from "react";
import { trpc } from "@/locales/lib/trpc";
import { getSavedGuestName, saveGuestName } from "@/locales/lib/guestName";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { PrintCommentsView, type PrintCommentTarget } from "./PrintCommentsView";

type Props = {
  token: string;
  orderId: string;
  targets: PrintCommentTarget[];
  widthMm: number;
  heightMm: number;
  isSquare: boolean;
  onClose: () => void;
};

/** Share-link (guest) counterpart to PrintCommentsPanel.tsx — same
 * PrintCommentsView, wired to the public orders.sharedGetComments/
 * sharedCreatePhotoComment/sharedGetFavoriteCounts endpoints instead of the
 * authenticated orders.* ones, since a guest has no account. Only reached
 * by an "add_photos"/"edit" tier guest (PrintUnitEditorPage.tsx reuses the
 * exact same editor those two get) — a "preview" tier guest never lands
 * here at all, see SharedPrintPage.tsx's own isLocked branch. */
export const SharedPrintCommentsPanel = ({ token, orderId, targets, widthMm, heightMm, isSquare, onClose }: Props) => {
  const utils = trpc.useUtils();
  const [guestId] = useState(() => getOrCreateGuestId());
  const [guestName, setGuestName] = useState(() => getSavedGuestName() ?? "");

  const { data: comments, isLoading } = trpc.orders.sharedGetComments.useQuery(
    { token },
    { refetchInterval: 20000 },
  );
  const { data: favoriteCounts } = trpc.orders.sharedGetFavoriteCounts.useQuery(
    { token },
    { refetchInterval: 20000 },
  );

  const createComment = trpc.orders.sharedCreatePhotoComment.useMutation({
    onSuccess: () => utils.orders.sharedGetComments.invalidate({ token }),
  });

  return (
    <PrintCommentsView
      onClose={onClose}
      comments={comments}
      isLoading={isLoading}
      isSubmitting={createComment.isPending}
      requireAuthorName
      guestName={guestName}
      onGuestNameChange={setGuestName}
      onSubmit={(photoId, content, authorName) => {
        if (!authorName) return;
        saveGuestName(authorName);
        createComment.mutate({ token, photoId, authorName, content, guestId });
      }}
      targets={targets}
      favoriteCounts={favoriteCounts}
      orderId={orderId}
      shareToken={token}
      guestId={guestId}
      widthMm={widthMm}
      heightMm={heightMm}
      isSquare={isSquare}
    />
  );
};
