import { useEffect, useCallback, useRef, useState, type CSSProperties } from "react";
import { Navigate, useLocation, useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { SectionLoader } from "@/components/atoms";
import { PhotoCommentsPanel, PhotoLikersPanel, GuestNameModal } from "@/components/molecules";
import type { PhotoFeedbackComment, PhotoLiker } from "@/components/molecules";
import { PhotoFeedbackBadges } from "@/components/pages/shared/PhotoFeedbackBadges";
import { trpc } from "@/locales/lib/trpc";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSavedGuestName, saveGuestName } from "@/locales/lib/guestName";
import { getSharedPassword } from "@/locales/lib/sharePassword";
import { PRINT_WIDTH_MM, PRINT_HEIGHT_MM } from "@/components/pages/PrintUnit/PrintUnit.const";
import { type EditorItemMeta } from "@/components/pages/PrintUnit/hooks/useSessionStorage";
import { PrintFrameVisual, TextCardContent } from "@/components/pages/PrintUnit/Editor/PrintUnitEditorPage";
import gridStyles from "@/components/pages/PrintUnit/Editor/PrintUnitEditorPage.module.css";

import styles from "./SharedPrintPhotoViewerPage.module.css";

// Direction-aware slide — same recipe as SharedAlbumPhotoViewerPage.tsx.
const slideVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction > 0 ? 60 : -60 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction > 0 ? -60 : 60 }),
};
const SLIDE_TRANSITION = { duration: 0.22, ease: "easeOut" as const };

export const SharedPrintPhotoViewerPage = () => {
  const { token, itemId } = useParams<{ token: string; itemId: string }>();
  const { t } = useTranslation("print");
  const navigate = useNavigate();
  const location = useLocation();
  const utils = trpc.useUtils();

  const [guestId] = useState(() => getOrCreateGuestId());
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [likersOpen, setLikersOpen] = useState(false);
  const [guestName, setGuestName] = useState<string | null>(() => getSavedGuestName());
  const [namePromptOpen, setNamePromptOpen] = useState(false);

  // A non-replaced div with `aspect-ratio` + `max-width`/`max-height` and
  // width/height left auto has no intrinsic size of its own (its children
  // are all percentage-sized, see PrintFrameVisual's own root) to drive
  // that "auto" sizing algorithm — unlike a plain <img>, which sizes off
  // its real pixel dimensions first and only *then* gets clamped by max-
  // width/max-height. That combination (the previous version of this
  // file's own .bigFrame CSS) is the likely cause of prints never painting
  // in this viewer — the box had nothing forcing it to actually grow
  // toward its max-width/max-height bounds, so it could collapse to zero
  // size instead. Measuring the actual available box and computing an
  // explicit {width, height} in JS instead — the same fitFrame() recipe
  // PrintUnitEditorPage.tsx's own PrintPreviewOverlay already uses for this
  // exact "contain a dynamic-ratio card in the available space" problem —
  // sidesteps the whole issue.
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [availSize, setAvailSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!containerEl) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setAvailSize({ width: rect.width, height: rect.height });
    });
    observer.observe(containerEl);
    return () => observer.disconnect();
  }, [containerEl]);

  const fitFrame = (ratio: number): CSSProperties => {
    let width = availSize.width;
    let height = width / ratio;
    if (height > availSize.height) {
      height = availSize.height;
      width = height * ratio;
    }
    return width > 0 && height > 0 ? { width, height } : { visibility: "hidden" };
  };

  // This is a separate top-level route from SharedPrintPage (reached by
  // clicking a print in its grid), not nested under it — there's no props
  // path to receive the password the guest already typed there, so this
  // reads it back from sessionStorage instead (see sharePassword.ts's own
  // doc comment on why saved there and not just re-derived here).
  const sharedPrintInput = { token: token ?? "", guestId, password: token ? getSharedPassword(token) : undefined };
  const { data, isLoading, error } = trpc.orders.getShared.useQuery(sharedPrintInput, {
    enabled: !!token,
    retry: false,
  });

  // Must match SharedPrintPage's own grid order (printInfoRepo's own
  // position order) so prev/next here follows the same adjacency as the
  // grid it was opened from.
  const items = data?.items ?? [];
  const currentIndex = items.findIndex((it) => it.id === itemId);
  const prevItem = currentIndex > 0 ? items[currentIndex - 1] : null;
  const nextItem = currentIndex >= 0 && currentIndex < items.length - 1 ? items[currentIndex + 1] : null;

  const directionRef = useRef(1);

  const goToPrev = useCallback(() => {
    if (!prevItem) return;
    directionRef.current = -1;
    navigate(`/print/shared/${token}/photos/${prevItem.id}`, { replace: true });
  }, [token, navigate, prevItem]);

  const goToNext = useCallback(() => {
    if (!nextItem) return;
    directionRef.current = 1;
    navigate(`/print/shared/${token}/photos/${nextItem.id}`, { replace: true });
  }, [token, navigate, nextItem]);

  const close = useCallback(() => {
    navigate(`/print/shared/${token}`);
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

  // Close the thread/likers list when navigating to a different card —
  // otherwise it'd silently keep showing the previous one's data.
  useEffect(() => {
    setCommentsOpen(false);
    setLikersOpen(false);
  }, [itemId]);

  const currentItem = currentIndex >= 0 ? items[currentIndex] : null;

  const toggleFavorite = trpc.orders.sharedToggleFavorite.useMutation({
    onSuccess: (result, variables) => {
      utils.orders.getShared.setData(sharedPrintInput, (old) => {
        if (!old) return old;
        const favoritedItemIds = result.favorited
          ? [...old.favoritedItemIds, variables.printInfoItemId]
          : old.favoritedItemIds.filter((id) => id !== variables.printInfoItemId);
        const itemsNext = old.items.map((it) =>
          it.id === variables.printInfoItemId
            ? { ...it, favoriteCount: it.favoriteCount + (result.favorited ? 1 : -1) }
            : it,
        );
        return { ...old, favoritedItemIds, items: itemsNext };
      });
    },
  });

  const handleToggleFavorite = (id: string, isFavorited: boolean) => {
    if (!guestName && !isFavorited) {
      setNamePromptOpen(true);
      return;
    }
    toggleFavorite.mutate({ token: token!, printInfoItemId: id, guestId, guestName: guestName ?? undefined });
  };

  const { data: itemComments, isLoading: commentsLoading } = trpc.orders.sharedGetPhotoComments.useQuery(
    { token: token ?? "", photoId: currentItem?.photoId ?? "" },
    { enabled: !!token && !!currentItem && commentsOpen },
  );

  const { data: itemLikers, isLoading: likersLoading } = trpc.orders.sharedGetPhotoLikers.useQuery(
    { token: token ?? "", printInfoItemId: currentItem?.id ?? "" },
    { enabled: !!token && !!currentItem && likersOpen },
  );

  const createComment = trpc.orders.sharedCreatePhotoComment.useMutation({
    onSuccess: (_, variables) => {
      utils.orders.sharedGetPhotoComments.invalidate({ token: variables.token, photoId: variables.photoId });
      utils.orders.getShared.setData(sharedPrintInput, (old) => {
        if (!old) return old;
        return {
          ...old,
          items: old.items.map((it) =>
            it.photoId === variables.photoId ? { ...it, commentCount: it.commentCount + 1 } : it,
          ),
          commentedPhotoIds: old.commentedPhotoIds.includes(variables.photoId)
            ? old.commentedPhotoIds
            : [...old.commentedPhotoIds, variables.photoId],
        };
      });
    },
  });

  if (isLoading) return <SectionLoader expanded />;
  if (error?.data?.code === "UNAUTHORIZED" && token) {
    return (
      <Navigate
        to={`/print/shared/${token}`}
        replace
        state={{ shareReturnTo: location.pathname }}
      />
    );
  }
  if (!data) return <div>{t("print_share.unavailable_title", "Link unavailable")}</div>;
  if (!currentItem) return <div>{t("print_share.photo_not_found", "Print not found")}</div>;

  const catalog = data.order.product?.specs?.catalog;
  const widthMm = catalog?.widthMm ?? PRINT_WIDTH_MM;
  const heightMm = catalog?.heightMm ?? PRINT_HEIGHT_MM;
  const aspectRatio = widthMm / heightMm;
  const isSquare = widthMm === heightMm;
  const isPhotoLandscape = (currentItem.photo.width ?? 0) > (currentItem.photo.height ?? 0);
  const cardRatio = isSquare ? 1 : isPhotoLandscape ? 1 / aspectRatio : aspectRatio;
  const isFavorited = data.favoritedItemIds.includes(currentItem.id);

  const itemMeta: EditorItemMeta = {
    quantity: 1,
    captionText: null,
    layoutType: currentItem.layoutType as EditorItemMeta["layoutType"],
    layoutText: currentItem.layoutText,
    layoutColor: currentItem.layoutColor,
    layoutBorderColor: currentItem.layoutBorderColor,
    layoutTextFont: currentItem.layoutTextFont,
    layoutTextSize: currentItem.layoutTextSize,
    layoutTextBold: currentItem.layoutTextBold,
    layoutTextItalic: currentItem.layoutTextItalic,
    borderWidthMm: currentItem.borderWidthMm,
    filter: currentItem.filter,
    cropInfo: currentItem.cropInfo,
  };

  return (
    <div className={styles.viewer}>
      <div className={styles.topBar}>
        <button className={styles.closeBtn} onClick={close} aria-label={t("common:close", "Close")}>
          <X size={24} />
        </button>
        <span className={styles.counter}>
          {currentIndex + 1} / {items.length}
        </span>
        <PhotoFeedbackBadges
          layout="inline"
          isFavorited={isFavorited}
          onToggleFavorite={() => handleToggleFavorite(currentItem.id, isFavorited)}
          favoriteCount={currentItem.favoriteCount}
          onOpenLikers={() => setLikersOpen(true)}
          commentCount={currentItem.commentCount}
          onOpenComments={() => setCommentsOpen(true)}
          isCommentedByMe={data.commentedPhotoIds.includes(currentItem.photoId)}
          canComment={data.canComment}
        />
      </div>

      <div className={styles.photoContainer} ref={setContainerEl}>
        {prevItem && (
          <button
            type="button"
            className={`${styles.navBtn} ${styles.prevBtn}`}
            onClick={goToPrev}
            aria-label={t("crop.prev_photo", "Previous photo")}
          >
            <ChevronLeft size={28} />
          </button>
        )}

        <AnimatePresence initial={false} mode="wait" custom={directionRef.current}>
          <motion.div
            key={currentItem.id}
            custom={directionRef.current}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={SLIDE_TRANSITION}
            className={styles.bigFrame}
            style={fitFrame(cardRatio)}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.7}
            onDragEnd={(_, info) => {
              if (info.offset.x < -80 || info.velocity.x < -500) goToNext();
              else if (info.offset.x > 80 || info.velocity.x > 500) goToPrev();
            }}
          >
            {itemMeta.layoutType === "text" ? (
              <div className={gridStyles.textCard} style={{ width: "100%", height: "100%" }}>
                <TextCardContent
                  text={itemMeta.layoutText}
                  color={itemMeta.layoutColor}
                  font={itemMeta.layoutTextFont}
                  size={itemMeta.layoutTextSize}
                  bold={itemMeta.layoutTextBold}
                  italic={itemMeta.layoutTextItalic}
                />
              </div>
            ) : (
              <PrintFrameVisual
                itemMeta={itemMeta}
                photoUrl={currentItem.url}
                naturalWidth={currentItem.photo.width}
                naturalHeight={currentItem.photo.height}
                cardRatio={cardRatio}
                widthMm={widthMm}
                heightMm={heightMm}
                isSquare={isSquare}
              />
            )}
          </motion.div>
        </AnimatePresence>

        {nextItem && (
          <button
            type="button"
            className={`${styles.navBtn} ${styles.nextBtn}`}
            onClick={goToNext}
            aria-label={t("crop.next_photo", "Next photo")}
          >
            <ChevronRight size={28} />
          </button>
        )}
      </div>

      {commentsOpen && (
        <PhotoCommentsPanel
          comments={itemComments as PhotoFeedbackComment[] | undefined}
          isLoading={commentsLoading}
          canReply
          isSubmitting={createComment.isPending}
          onSubmit={(authorName, content) =>
            createComment.mutate({ token: token!, photoId: currentItem.photoId, authorName, content, guestId })
          }
          onGuestNameSaved={setGuestName}
          currentGuestId={guestId}
          onClose={() => setCommentsOpen(false)}
        />
      )}

      {likersOpen && (
        <PhotoLikersPanel
          likers={itemLikers as PhotoLiker[] | undefined}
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
            toggleFavorite.mutate({ token: token!, printInfoItemId: currentItem.id, guestId, guestName: name });
            setNamePromptOpen(false);
          }}
          onClose={() => setNamePromptOpen(false)}
        />
      )}
    </div>
  );
};
