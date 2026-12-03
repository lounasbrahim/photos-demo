import { useEffect, useCallback, useRef, useState } from "react";
import { Navigate, useLocation, useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { SectionLoader } from "@/components/atoms";
import { PhotoCommentsPanel, ConfirmDeleteModal, PhotoLikersPanel, GuestNameModal } from "@/components/molecules";
import type { PhotoFeedbackComment, PhotoLiker } from "@/components/molecules";
import { PhotoFeedbackBadges } from "@/components/pages/shared/PhotoFeedbackBadges";
import { trpc } from "@/locales/lib/trpc";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSavedGuestName, saveGuestName } from "@/locales/lib/guestName";
import { getSharedPassword } from "@/locales/lib/sharePassword";

import styles from "./SharedAlbumPhotoViewerPage.module.css";

// Direction-aware slide — forward (1) advancing to "next", backward (-1)
// going to "prev" — same slide-by-direction pattern used elsewhere in the
// app (MainLayout's nav transition, PhotoSelectionModal's tab switch).
const slideVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction > 0 ? 60 : -60 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction > 0 ? -60 : 60 }),
};
const SLIDE_TRANSITION = { duration: 0.22, ease: "easeOut" as const };

export const SharedAlbumPhotoViewerPage = () => {
  const { token, photoId } = useParams<{ token: string; photoId: string }>();
  const { t } = useTranslation("albums");
  const navigate = useNavigate();
  const location = useLocation();
  const utils = trpc.useUtils();

  const [guestId] = useState(() => getOrCreateGuestId());
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [likersOpen, setLikersOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  // Name-once-then-reuse identity for favorites — same storage/UX as
  // SharedAlbumPage's identical addition (see guestName.ts).
  const [guestName, setGuestName] = useState<string | null>(() => getSavedGuestName());
  const [namePromptOpen, setNamePromptOpen] = useState(false);

  // This is a separate top-level route from SharedAlbumPage (reached by
  // clicking a photo in its grid), not nested under it — there's no props
  // path to receive the password the guest already typed there, so this
  // reads it back from sessionStorage instead (see sharePassword.ts's own
  // doc comment on why saved there and not just re-derived here).
  const sharedAlbumInput = { token: token ?? "", guestId, password: token ? getSharedPassword(token) : undefined };
  const { data, isLoading, error } = trpc.albums.getShared.useQuery(sharedAlbumInput, {
    enabled: !!token,
    retry: false,
  });

  // Must match SharedAlbumPage's gallery order (most-recently-added
  // first) so prev/next here follows the same adjacency as the grid it
  // was opened from.
  const photos = [...(data?.albumPhotos ?? [])].reverse();
  const currentIndex = photos.findIndex((ap) => ap.photo.id === photoId);
  const prevPhoto = currentIndex > 0 ? photos[currentIndex - 1] : null;
  const nextPhoto =
    currentIndex >= 0 && currentIndex < photos.length - 1 ? photos[currentIndex + 1] : null;

  // Set just before navigating, read by the AnimatePresence below — same
  // render-phase-update approach as the other direction-aware slides in
  // this app.
  const directionRef = useRef(1);

  const goToPrev = useCallback(() => {
    if (!prevPhoto) return;
    directionRef.current = -1;
    navigate(`/album/shared/${token}/photos/${prevPhoto.photo.id}`, { replace: true });
  }, [token, navigate, prevPhoto]);

  const goToNext = useCallback(() => {
    if (!nextPhoto) return;
    directionRef.current = 1;
    navigate(`/album/shared/${token}/photos/${nextPhoto.photo.id}`, { replace: true });
  }, [token, navigate, nextPhoto]);

  const close = useCallback(() => {
    navigate(`/album/shared/${token}`);
  }, [token, navigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") goToPrev();
      else if (e.key === "ArrowRight") goToNext();
      else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goToPrev, goToNext, close]);

  // Close the thread/likers list when navigating to a different photo —
  // otherwise it'd silently keep showing the previous photo's data.
  useEffect(() => {
    setCommentsOpen(false);
    setLikersOpen(false);
  }, [photoId]);

  const currentPhoto = currentIndex >= 0 ? photos[currentIndex] : null;

  // getShared above only resolves "thumb" for every photo (fine for the
  // gallery grid, too small once "maximized" here) — fetch this one photo
  // at "large" instead, same as AlbumPhotoViewerPage does for the pro's
  // equivalent viewer.
  const { data: fullPhoto } = trpc.albums.sharedGetPhotoUrl.useQuery(
    { token: token!, photoId: currentPhoto?.photo.id ?? "", size: "large" },
    { enabled: !!token && !!currentPhoto },
  );

  // Patches the cached favoritedPhotoIds directly from the mutation's own
  // result — same recipe as SharedAlbumPage's identical toggleFavorite,
  // avoiding a full album refetch (which would re-resolve every photo's
  // signed URL) just to flip one heart.
  const toggleFavorite = trpc.albums.sharedToggleFavorite.useMutation({
    onSuccess: (result, variables) => {
      utils.albums.getShared.setData(sharedAlbumInput, (old) => {
        if (!old) return old;
        const favoritedPhotoIds = result.favorited
          ? [...old.favoritedPhotoIds, variables.photoId]
          : old.favoritedPhotoIds.filter((id) => id !== variables.photoId);
        // Also bump favoriteCount so the corner badge reflects the new
        // total immediately — same recipe as SharedAlbumPage's identical
        // patch.
        const albumPhotos = old.albumPhotos.map((ap) =>
          ap.photoId === variables.photoId
            ? { ...ap, favoriteCount: ap.favoriteCount + (result.favorited ? 1 : -1) }
            : ap,
        );
        return { ...old, favoritedPhotoIds, albumPhotos };
      });
    },
  });

  // Un-favoriting never needs a name, and a returning guest already has one
  // saved — the prompt only ever interrupts an actual *first* like.
  const handleToggleFavorite = (photoId: string, isFavorited: boolean) => {
    if (!guestName && !isFavorited) {
      setNamePromptOpen(true);
      return;
    }
    toggleFavorite.mutate({ token: token!, photoId, guestId, guestName: guestName ?? undefined });
  };

  const { data: photoComments, isLoading: commentsLoading } = trpc.albums.sharedGetPhotoComments.useQuery(
    { token: token ?? "", photoId: currentPhoto?.photo.id ?? "" },
    { enabled: !!token && !!currentPhoto && commentsOpen },
  );

  const { data: photoLikers, isLoading: likersLoading } = trpc.albums.sharedGetPhotoLikers.useQuery(
    { token: token ?? "", photoId: currentPhoto?.photo.id ?? "" },
    { enabled: !!token && !!currentPhoto && likersOpen },
  );
  const createComment = trpc.albums.sharedCreatePhotoComment.useMutation({
    onSuccess: (_, variables) => {
      utils.albums.sharedGetPhotoComments.invalidate({ token: variables.token, photoId: variables.photoId });
      // Same direct-cache-patch recipe as toggleFavorite above — bumps
      // this photo's comment badge immediately without re-fetching (and
      // re-resolving every signed URL for) the whole album.
      utils.albums.getShared.setData(sharedAlbumInput, (old) => {
        if (!old) return old;
        return {
          ...old,
          albumPhotos: old.albumPhotos.map((ap) =>
            ap.photoId === variables.photoId ? { ...ap, commentCount: ap.commentCount + 1 } : ap,
          ),
          commentedPhotoIds: old.commentedPhotoIds.includes(variables.photoId)
            ? old.commentedPhotoIds
            : [...old.commentedPhotoIds, variables.photoId],
        };
      });
    },
  });

  // Deleting the photo you're currently looking at means this route is
  // about to 404 (its photoId won't exist anymore) — move on to whichever
  // neighbor is still there first, falling back to closing the viewer
  // entirely once there's nothing left to move to.
  const removePhoto = trpc.albums.sharedRemovePhoto.useMutation({
    onSuccess: () => {
      utils.albums.getShared.invalidate();
      setConfirmDeleteOpen(false);
      if (nextPhoto) {
        navigate(`/album/shared/${token}/photos/${nextPhoto.photo.id}`, { replace: true });
      } else if (prevPhoto) {
        navigate(`/album/shared/${token}/photos/${prevPhoto.photo.id}`, { replace: true });
      } else {
        close();
      }
    },
  });

  if (isLoading) return <SectionLoader expanded />;
  if (error?.data?.code === "UNAUTHORIZED" && token) {
    return (
      <Navigate
        to={`/album/shared/${token}`}
        replace
        state={{ shareReturnTo: location.pathname }}
      />
    );
  }
  if (!data) return <div>{t("not_found", "Album not found")}</div>;
  if (!currentPhoto) return <div>{t("photo_not_found", "Photo not found")}</div>;

  const photoUrl = fullPhoto?.url;

  return (
    <div className={styles.viewer}>
      <div className={styles.topBar}>
        <button
          className={styles.closeBtn}
          onClick={close}
          aria-label={t("close", "Close")}
        >
          <X size={24} />
        </button>
        <span className={styles.counter}>
          {currentIndex + 1} / {photos.length}
        </span>
        <PhotoFeedbackBadges
          layout="inline"
          isFavorited={data.favoritedPhotoIds.includes(currentPhoto.photo.id)}
          onToggleFavorite={() =>
            handleToggleFavorite(
              currentPhoto.photo.id,
              data.favoritedPhotoIds.includes(currentPhoto.photo.id),
            )
          }
          favoriteCount={currentPhoto.favoriteCount}
          onOpenLikers={() => setLikersOpen(true)}
          commentCount={currentPhoto.commentCount}
          onOpenComments={() => setCommentsOpen(true)}
          isCommentedByMe={data.commentedPhotoIds.includes(currentPhoto.photo.id)}
          onDelete={data.canRemove ? () => setConfirmDeleteOpen(true) : undefined}
          canComment={data.canComment}
        />
      </div>

      <div className={styles.photoContainer}>
        {prevPhoto && (
          <button
            type="button"
            className={`${styles.navBtn} ${styles.prevBtn}`}
            onClick={goToPrev}
            aria-label={t("prev_photo", "Previous photo")}
          >
            <ChevronLeft size={28} />
          </button>
        )}

        <AnimatePresence initial={false} mode="wait" custom={directionRef.current}>
          {photoUrl && (
            <motion.img
              key={currentPhoto.photo.id}
              src={photoUrl}
              alt=""
              custom={directionRef.current}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={SLIDE_TRANSITION}
              className={styles.photo}
              // Touch swipe (mobile's replacement for the arrow buttons,
              // hidden below 768px — see the CSS) — the image rubber-bands
              // with the finger (dragConstraints snap it back to 0 on
              // release) and a fast/far-enough swipe navigates instead.
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.7}
              onDragEnd={(_, info) => {
                if (info.offset.x < -80 || info.velocity.x < -500) goToNext();
                else if (info.offset.x > 80 || info.velocity.x > 500) goToPrev();
              }}
            />
          )}
        </AnimatePresence>

        {nextPhoto && (
          <button
            type="button"
            className={`${styles.navBtn} ${styles.nextBtn}`}
            onClick={goToNext}
            aria-label={t("next_photo", "Next photo")}
          >
            <ChevronRight size={28} />
          </button>
        )}
      </div>

      {commentsOpen && (
        <PhotoCommentsPanel
          comments={photoComments as PhotoFeedbackComment[] | undefined}
          isLoading={commentsLoading}
          canReply
          isSubmitting={createComment.isPending}
          onSubmit={(authorName, content) =>
            createComment.mutate({ token: token!, photoId: currentPhoto.photo.id, authorName, content, guestId })
          }
          onGuestNameSaved={setGuestName}
          currentGuestId={guestId}
          onClose={() => setCommentsOpen(false)}
        />
      )}

      {likersOpen && (
        <PhotoLikersPanel
          likers={photoLikers as PhotoLiker[] | undefined}
          isLoading={likersLoading}
          currentGuestId={guestId}
          onClose={() => setLikersOpen(false)}
        />
      )}

      {namePromptOpen && (
        <GuestNameModal
          canComment
          onSubmit={(name) => {
            saveGuestName(name);
            setGuestName(name);
            toggleFavorite.mutate({ token: token!, photoId: currentPhoto.photo.id, guestId, guestName: name });
            setNamePromptOpen(false);
          }}
          onClose={() => setNamePromptOpen(false)}
        />
      )}

      {confirmDeleteOpen && (
        <ConfirmDeleteModal
          title={t("shared.delete_photo_title", "Remove this photo?")}
          description={t(
            "shared.delete_photo_desc",
            "This photo will be removed from the gallery. This cannot be undone.",
          )}
          confirmLabel={t("delete_photo", "Delete photo")}
          isPending={removePhoto.isPending}
          onConfirm={() => removePhoto.mutate({ token: token!, photoId: currentPhoto.photo.id })}
          onClose={() => setConfirmDeleteOpen(false)}
        />
      )}
    </div>
  );
};
