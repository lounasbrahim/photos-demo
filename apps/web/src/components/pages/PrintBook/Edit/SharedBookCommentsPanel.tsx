import { useState } from "react";
import { trpc } from "@/locales/lib/trpc";
import { saveGuestName } from "@/locales/lib/guestName";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { useBookContext } from "./Context";
import { BookCommentsView } from "./BookCommentsView";

type Props = {
  token: string;
  isOpen: boolean;
  onClose: () => void;
};

/** Share-link (guest) counterpart to BookCommentsPanel.tsx — same
 * BookCommentsView, wired to the public books.getSharedComments/
 * createSharedComment endpoints instead of the authenticated orders.*
 * ones, since a guest has no account. Any valid share may comment, even a
 * preview-only one (see BooksService.listSharedComments's own comment). */
export const SharedBookCommentsPanel = ({ token, isOpen, onClose }: Props) => {
  const utils = trpc.useUtils();
  // Owned by SharedBookPage.tsx, not local state here — see
  // BookContextType's own guestName doc comment for why: this needs to be
  // the exact same live value SharedBookPage's own up-front GuestNameModal
  // reads/writes, so submitting a name there is reflected here immediately,
  // without a reload.
  const { guestName, onGuestNameChange } = useBookContext();
  // Needed for the Likes tab's own toggle/isLikedByMe — comments never
  // tracked one (createSharedComment has no guestId param), but a like
  // needs a stable per-browser identity to toggle against (same idiom
  // every other guest-facing "like" in this codebase uses).
  const [guestId] = useState(() => getOrCreateGuestId());

  const { data: comments, isLoading } = trpc.books.getSharedComments.useQuery(
    { token },
    { enabled: isOpen },
  );

  const { data: favoriteCounts } = trpc.books.getSharedFavoriteCounts.useQuery(
    { token },
    { enabled: isOpen, refetchInterval: 20000 },
  );

  const createComment = trpc.books.createSharedComment.useMutation({
    onSuccess: () => utils.books.getSharedComments.invalidate({ token }),
  });

  return (
    <BookCommentsView
      isOpen={isOpen}
      onClose={onClose}
      comments={comments}
      isLoading={isLoading}
      isSubmitting={createComment.isPending}
      requireAuthorName
      guestName={guestName ?? ""}
      onGuestNameChange={(name) => onGuestNameChange?.(name)}
      guestId={guestId}
      favoriteCounts={favoriteCounts}
      onSubmit={(pageIndex, content, authorName) => {
        if (!authorName) return;
        saveGuestName(authorName);
        createComment.mutate({ token, authorName, content, pageIndex });
      }}
    />
  );
};
