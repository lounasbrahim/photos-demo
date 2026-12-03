import { useEffect, useCallback, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { SectionLoader } from "@/components/atoms";
import { PhotoCommentsPanel, ConfirmDeleteModal, PhotoLikersPanel } from "@/components/molecules";
import type { PhotoFeedbackComment, PhotoLiker } from "@/components/molecules";
import { PhotoFeedbackBadges } from "@/components/pages/shared/PhotoFeedbackBadges";
import { trpc } from "@/locales/lib/trpc";

import styles from "./AlbumPhotoViewerPage.module.css";

// Direction-aware slide — forward (1) advancing to "next", backward (-1)
// going to "prev" — same slide-by-direction pattern used elsewhere in the
// app (MainLayout's nav transition, PhotoSelectionModal's tab switch, the
// guest-facing SharedAlbumPhotoViewerPage this was mirrored from).
const slideVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction > 0 ? 60 : -60 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction > 0 ? -60 : 60 }),
};
const SLIDE_TRANSITION = { duration: 0.22, ease: "easeOut" as const };

export const AlbumPhotoViewerPage = () => {
  const { albumId, photoId } = useParams<{
    albumId: string;
    photoId: string;
  }>();
  const { t } = useTranslation("albums");
  const navigate = useNavigate();
  const utils = trpc.useUtils();

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [likersOpen, setLikersOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const { data: album, isLoading } = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: !!albumId },
  );

  // Must match AlbumPage's gallery order (most-recently-added first) so
  // prev/next here follows the same adjacency as the grid it was opened
  // from — otherwise "next" would jump to whatever's next in the
  // unreversed `position` order instead of the next thumbnail on screen.
  const photos = [...(album?.albumPhotos ?? [])].reverse();
  const currentIndex = photos.findIndex((ap) => ap.photo.id === photoId);
  const prevPhoto = currentIndex > 0 ? photos[currentIndex - 1] : null;
  const nextPhoto =
    currentIndex < photos.length - 1 ? photos[currentIndex + 1] : null;
  const currentPhoto = currentIndex >= 0 ? photos[currentIndex] : null;

  // Fetched here (not inside a child component) so its query can sit before
  // the early returns below (hooks must run unconditionally), and so the
  // AnimatePresence/motion.img pair further down has the URL directly
  // rather than waiting on a nested component's own loading state.
  const { data: fullPhoto } = trpc.photos.getSignedUrl.useQuery(
    { photoId: currentPhoto?.photo.id ?? "", size: "large" },
    { enabled: !!currentPhoto },
  );

  const { data: photoComments, isLoading: commentsLoading } = trpc.albums.getPhotoComments.useQuery(
    { albumId: albumId ?? "", photoId: currentPhoto?.photo.id ?? "" },
    { enabled: !!albumId && !!currentPhoto && commentsOpen },
  );

  const { data: photoLikers, isLoading: likersLoading } = trpc.albums.getPhotoLikers.useQuery(
    { albumId: albumId ?? "", photoId: currentPhoto?.photo.id ?? "" },
    { enabled: !!albumId && !!currentPhoto && likersOpen },
  );

  // Set just before navigating, read by the AnimatePresence below — same
  // render-phase-update approach as the other direction-aware slides in
  // this app.
  const directionRef = useRef(1);

  const goToPrev = useCallback(() => {
    if (!prevPhoto) return;
    directionRef.current = -1;
    navigate(`/albums/${albumId}/photos/${prevPhoto.photo.id}`, {
      replace: true,
    });
  }, [albumId, navigate, prevPhoto]);

  const goToNext = useCallback(() => {
    if (!nextPhoto) return;
    directionRef.current = 1;
    navigate(`/albums/${albumId}/photos/${nextPhoto.photo.id}`, {
      replace: true,
    });
  }, [albumId, navigate, nextPhoto]);

  const close = useCallback(() => {
    navigate(`/albums/${albumId}`);
  }, [albumId, navigate]);

  const updateAlbum = trpc.albums.update.useMutation({
    onSuccess: () => {
      utils.albums.getById.invalidate({ id: albumId! });
      utils.albums.list.invalidate();
    },
  });

  // Deleting the photo you're currently looking at means this route is
  // about to 404 (its photoId won't exist anymore) — move on to whichever
  // neighbor is still there first, falling back to closing the viewer
  // entirely once there's nothing left to move to. Same recipe as
  // SharedAlbumPhotoViewerPage's identical removePhoto.
  const removePhoto = trpc.albums.removePhoto.useMutation({
    onSuccess: () => {
      utils.albums.getById.invalidate({ id: albumId! });
      utils.albums.list.invalidate();
      setConfirmDeleteOpen(false);
      if (nextPhoto) {
        navigate(`/albums/${albumId}/photos/${nextPhoto.photo.id}`, { replace: true });
      } else if (prevPhoto) {
        navigate(`/albums/${albumId}/photos/${prevPhoto.photo.id}`, { replace: true });
      } else {
        close();
      }
    },
  });

  // Keyboard navigation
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

  if (isLoading) return <SectionLoader expanded />;
  if (!album) return <div>{t("not_found", "Album not found")}</div>;
  if (!currentPhoto)
    return <div>{t("photo_not_found", "Photo not found")}</div>;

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
          favoriteCount={currentPhoto.feedback.favoriteCount}
          commentCount={currentPhoto.feedback.commentCount}
          onOpenComments={() => setCommentsOpen(true)}
          onOpenLikers={() => setLikersOpen(true)}
          isCover={album.coverPhotoId === currentPhoto.photo.id}
          onSetCover={() =>
            updateAlbum.mutate({ id: albumId!, coverPhotoId: currentPhoto.photo.id })
          }
          onDelete={() => setConfirmDeleteOpen(true)}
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
          canReply={false}
          onClose={() => setCommentsOpen(false)}
        />
      )}

      {likersOpen && (
        <PhotoLikersPanel
          likers={photoLikers as PhotoLiker[] | undefined}
          isLoading={likersLoading}
          onClose={() => setLikersOpen(false)}
        />
      )}

      {confirmDeleteOpen && (
        <ConfirmDeleteModal
          title={t("delete_photo_title", "Delete this photo?")}
          description={t(
            "delete_photo_desc",
            "This photo will be removed from the album. This cannot be undone.",
          )}
          confirmLabel={t("delete_photo", "Delete photo")}
          isPending={removePhoto.isPending}
          onConfirm={() => removePhoto.mutate({ albumId: albumId!, photoId: currentPhoto.photo.id })}
          onClose={() => setConfirmDeleteOpen(false)}
        />
      )}
    </div>
  );
};
