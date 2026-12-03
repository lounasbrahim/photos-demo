import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Images, Trash2, Upload, ArrowUp, ChevronDown, Check, X, Lock, Eye, EyeOff } from "lucide-react";
import { classNames } from "@hubside/ui";
import { SectionLoader, Illustrations, Toast } from "@/components/atoms";
import {
  EmptyPage,
  ConfirmDeleteModal,
  PhotoCommentsPanel,
  PhotoLikersPanel,
  GuestNameModal,
} from "@/components/molecules";
import type { PhotoFeedbackComment, PhotoLiker } from "@/components/molecules";
import { PhotoFeedbackBadges } from "@/components/pages/shared/PhotoFeedbackBadges";
import { useUploadContext } from "@/components/providers";
import { trpc } from "@/locales/lib/trpc";
import { computeJustifiedLayout } from "@/locales/lib/justifiedLayout";
import { getOrCreateGuestId } from "@/locales/lib/guestId";
import { getSharedPassword, saveSharedPassword } from "@/locales/lib/sharePassword";
import { getSavedGuestName, saveGuestName } from "@/locales/lib/guestName";

import styles from "./SharedAlbumPage.module.css";

const GAP = 8;

/** Target row height scales up with the container so rows don't end up
 * absurdly tall (narrow container, few photos per row) or tiny (wide
 * container, many skinny photos per row). Deliberately large — a real
 * photographer's portfolio reads as a handful of big, dominant rows per
 * screen, not a dense thumbnail grid. */
function targetRowHeightFor(containerWidth: number) {
  if (containerWidth < 480) return 220;
  if (containerWidth < 900) return 340;
  return 480;
}

export const SharedAlbumPage = () => {
  const { token } = useParams<{ token: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation(["albums", "common"]);
  const utils = trpc.useUtils();
  const [uploading, setUploading] = useState(false);
  // Full-page drag & drop — same recipe as PhotoSelectionModal's "Choose
  // your photos" dialog (the book editor's add-photo modal): drag anywhere
  // over the page, not just onto the dashed box below, shows a full-surface
  // overlay. dragenter/dragleave also fire when crossing over child
  // elements, so a plain boolean flickers — a depth counter only clears on
  // the true exit.
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragDepthRef = useRef(0);
  // Remove mode — mirrors the book editor's own "select photos to remove"
  // interaction (BookSidebar's PanelMyAlbums/RemovablePhotoCell): clicking a
  // photo toggles it in/out of `toRemove` instead of navigating, and the
  // actual removal only happens once the selection is confirmed.
  const [isRemoveMode, setIsRemoveMode] = useState(false);
  const [toRemove, setToRemove] = useState<Set<string>>(new Set());
  const [isConfirmRemoveOpen, setIsConfirmRemoveOpen] = useState(false);
  const [removingBulk, setRemovingBulk] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { onUploadStart, onUploadProgress, onUploadFinish } = useUploadContext();

  // Anonymous per-browser id — computed once (not on every render, see
  // getOrCreateGuestId's own fallback-when-storage-unavailable comment) —
  // sent with every favorite/comment call so "did I favorite this" is a
  // real per-guest toggle instead of a one-way counter.
  const [guestId] = useState(() => getOrCreateGuestId());
  const [openCommentsPhotoId, setOpenCommentsPhotoId] = useState<string | null>(null);
  // Same lazy-load recipe as openCommentsPhotoId above, for the "who liked
  // this" list instead of the comment thread.
  const [openLikersPhotoId, setOpenLikersPhotoId] = useState<string | null>(null);
  // Name-once-then-reuse identity for favorites — same storage as
  // PhotoCommentsPanel's own name prompt (see guestName.ts), just triggered
  // on the first heart tap here instead of the first comment sent.
  const [guestName, setGuestName] = useState<string | null>(() => getSavedGuestName());
  const [pendingFavoritePhotoId, setPendingFavoritePhotoId] = useState<string | null>(null);

  // Justified-gallery row packing needs the container's actual pixel width
  // (see justifiedLayout.ts) — CSS alone can't compute "how many photos of
  // these exact aspect ratios fit this row", so it's measured here instead.
  // A callback ref (not a plain ref read inside a `useEffect(..., [])`) —
  // this component still returns early for the loading/error states, so the
  // grid div doesn't exist yet on first mount; a plain ref's effect would
  // fire once against that still-null ref and never re-attach once the
  // grid actually mounts once data arrives. The callback ref re-runs every
  // time the element itself mounts/unmounts, regardless of what else
  // conditionally rendered earlier.
  const [gridEl, setGridEl] = useState<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    if (!gridEl) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setContainerWidth(width);
    });
    observer.observe(gridEl);
    return () => observer.disconnect();
  }, [gridEl]);

  // This is a standalone route (no MainLayout wrapper), so the page itself
  // scrolls the window — unlike AlbumPage (the pro's equivalent), which
  // needs to find MainLayout's own scrolling ancestor instead.
  const [showFab, setShowFab] = useState(false);
  const fabStackRef = useRef<HTMLDivElement>(null);
  const scrollToTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  // Parallax on the cover — the image layer scrolls slower than the page
  // around it, and the title/button drift up and fade as they scroll past,
  // so the two layers visibly separate instead of moving as one flat image.
  // Eased (lerped toward the scroll-derived target, not snapped straight to
  // it) for a smooth, slightly-trailing motion instead of parallax that
  // reads as mechanically tied to the scrollbar.
  //
  // The rAF loop below only runs while a frame would actually change
  // something — it's kicked off by a scroll event and stops itself the
  // moment the eased values converge on their target (a few frames after
  // scrolling stops), instead of ticking forever for the page's whole
  // lifetime. An unconditional infinite loop here was writing inline
  // styles on two elements 60 times a second the entire time this page was
  // open, whether or not the user was scrolling — enough constant DOM
  // mutation to make Chrome DevTools' own element inspector struggle to
  // keep up. Driven by direct style mutation either way (not React state),
  // so none of this re-renders the page — grid included — at all.
  const heroRef = useRef<HTMLDivElement>(null);
  const heroImageRef = useRef<HTMLDivElement>(null);
  const heroContentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const SETTLE_EPSILON = 0.05;
    let rafId: number | null = null;
    let currentImageY = 0;
    let currentContentY = 0;
    let currentOpacity = 1;

    const tick = () => {
      rafId = null;
      const hero = heroRef.current;
      const heroImage = heroImageRef.current;
      if (!hero || !heroImage) return;

      const heroHeight = hero.getBoundingClientRect().height || 1;
      const progress = Math.min(Math.max(window.scrollY / heroHeight, 0), 1);

      const targetImageY = progress * heroHeight * 0.15;
      const targetContentY = -progress * heroHeight * 0.12;
      const targetOpacity = Math.max(1 - progress * 1.6, 0);

      const settled =
        Math.abs(targetImageY - currentImageY) < SETTLE_EPSILON &&
        Math.abs(targetContentY - currentContentY) < SETTLE_EPSILON &&
        Math.abs(targetOpacity - currentOpacity) < 0.002;

      // Snap to the exact target on the settling frame (rather than
      // leaving it a fraction of a pixel short forever) so this stops
      // cleanly instead of endlessly chasing an unreachable exact value.
      currentImageY = settled ? targetImageY : currentImageY + (targetImageY - currentImageY) * 0.08;
      currentContentY = settled ? targetContentY : currentContentY + (targetContentY - currentContentY) * 0.12;
      currentOpacity = settled ? targetOpacity : currentOpacity + (targetOpacity - currentOpacity) * 0.12;

      heroImage.style.transform = `translate3d(0, ${currentImageY}px, 0)`;
      const heroContent = heroContentRef.current;
      if (heroContent) {
        heroContent.style.transform = `translate3d(0, ${currentContentY}px, 0)`;
        heroContent.style.opacity = String(currentOpacity);
      }

      if (!settled) rafId = requestAnimationFrame(tick);
    };

    const scheduleTick = () => {
      if (rafId == null) rafId = requestAnimationFrame(tick);
    };

    scheduleTick(); // paint the initial (scrollY 0) state once
    window.addEventListener("scroll", scheduleTick, { passive: true });
    return () => {
      window.removeEventListener("scroll", scheduleTick);
      if (rafId != null) cancelAnimationFrame(rafId);
    };
  }, []);

  // Only sent once the guest has actually typed something and submitted the
  // password gate below — see the error-branch's own comment for how a
  // UNAUTHORIZED response routes here instead of the generic
  // expired/unavailable screen. Seeded from sessionStorage so a reload (or
  // arriving here after already unlocking it earlier this tab session)
  // doesn't ask again.
  const [enteredPassword, setEnteredPassword] = useState(() => (token ? getSharedPassword(token) ?? "" : ""));
  const [passwordAttempted, setPasswordAttempted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const sharedAlbumInput = { token: token ?? "", guestId, password: enteredPassword || undefined };
  const { data, isLoading, error } = trpc.albums.getShared.useQuery(sharedAlbumInput, {
    enabled: !!token,
    retry: false,
  });

  // Confirmed correct the moment this resolves without error — remembered
  // for SharedAlbumPhotoViewerPage's own independent getShared call (a
  // separate route, not nested under this one, so there's no props/context
  // path to pass it through directly instead) and for a reload of this
  // same page.
  useEffect(() => {
    if (!data || !token) return;
    if (enteredPassword) saveSharedPassword(token, enteredPassword);

    const returnTo = (location.state as { shareReturnTo?: unknown } | null)?.shareReturnTo;
    if (typeof returnTo === "string" && returnTo.startsWith(`/album/shared/${token}/photos/`)) {
      navigate(returnTo, { replace: true, state: null });
    }
  }, [data, token, enteredPassword, location.state, navigate]);

  // Proactively asks a first-time guest for their name the moment the page
  // actually has something to show them (not while still on the loading
  // spinner or the password gate) — same GuestNameModal a like used to be
  // the only thing that ever triggered (see pendingFavoritePhotoId's own
  // render below, still there for a returning guest who somehow cleared
  // their saved name mid-session). Never re-shows once guestName is set
  // (saved locally, see guestName.ts).
  const [showGuestNameModal, setShowGuestNameModal] = useState(false);
  useEffect(() => {
    if (data && !guestName) setShowGuestNameModal(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const getUploadUrl = trpc.albums.sharedGetUploadUrl.useMutation();
  const confirmUpload = trpc.albums.sharedConfirmUpload.useMutation();
  // Singular endpoint — there's no bulk-remove procedure server-side, so
  // confirmBulkRemove (below) calls this once per selected photo.
  const removePhoto = trpc.albums.sharedRemovePhoto.useMutation();

  // Patches the cached favoritedPhotoIds directly from the mutation's own
  // result instead of invalidating+refetching the whole album (that would
  // re-resolve every photo's signed URL again just to flip one heart).
  const toggleFavorite = trpc.albums.sharedToggleFavorite.useMutation({
    onSuccess: (result, variables) => {
      utils.albums.getShared.setData(sharedAlbumInput, (old) => {
        if (!old) return old;
        const favoritedPhotoIds = result.favorited
          ? [...old.favoritedPhotoIds, variables.photoId]
          : old.favoritedPhotoIds.filter((id) => id !== variables.photoId);
        // Also bump favoriteCount so the corner badge reflects the new
        // total immediately, not just after the next refetch.
        const albumPhotos = old.albumPhotos.map((ap) =>
          ap.photoId === variables.photoId
            ? { ...ap, favoriteCount: ap.favoriteCount + (result.favorited ? 1 : -1) }
            : ap,
        );
        return { ...old, favoritedPhotoIds, albumPhotos };
      });
    },
  });

  // Un-favoriting never needs a name (it's a no-op on attribution), and a
  // returning guest already has one saved — the prompt only ever interrupts
  // an actual *first* like.
  const handleToggleFavorite = (photoId: string) => {
    if (!guestName && !favoritedPhotoIds.has(photoId)) {
      setPendingFavoritePhotoId(photoId);
      return;
    }
    toggleFavorite.mutate({ token: token!, photoId, guestId, guestName: guestName ?? undefined });
  };

  const { data: openPhotoComments, isLoading: commentsLoading } = trpc.albums.sharedGetPhotoComments.useQuery(
    { token: token ?? "", photoId: openCommentsPhotoId ?? "" },
    { enabled: !!token && !!openCommentsPhotoId },
  );

  const { data: openPhotoLikers, isLoading: likersLoading } = trpc.albums.sharedGetPhotoLikers.useQuery(
    { token: token ?? "", photoId: openLikersPhotoId ?? "" },
    { enabled: !!token && !!openLikersPhotoId },
  );
  const createComment = trpc.albums.sharedCreatePhotoComment.useMutation({
    onSuccess: (_, variables) => {
      utils.albums.sharedGetPhotoComments.invalidate({ token: variables.token, photoId: variables.photoId });
      // Bumps that tile's comment badge immediately — same direct-cache-
      // patch recipe as toggleFavorite above, so a guest sees "there's now
      // a comment here" without a full album refetch (which would
      // re-resolve every photo's signed URL just for one count). Also
      // patches commentedPhotoIds so the icon turns green right away (see
      // PhotoFeedbackBadges' own isCommentedByMe), same "own comment" tint
      // as the heart's own isFavorited.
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

  const canUpload = data?.permission === "add_photos";
  const canRemove = data?.canRemove ?? false;
  const canComment = data?.canComment ?? false;
  // Named in the "your changes will be seen by..." copy when the pro set a
  // studio name or the owner's own account has one — falls back to the
  // generic "the photographer" otherwise, same as ownerName's own
  // fallback chain server-side (AlbumsService.getSharedAlbum).
  const sharerLabel = data?.ownerName || t("shared.photographer_fallback", "the photographer");
  const favoritedPhotoIds = useMemo(
    () => new Set(data?.favoritedPhotoIds ?? []),
    [data?.favoritedPhotoIds],
  );
  const commentedPhotoIds = useMemo(
    () => new Set(data?.commentedPhotoIds ?? []),
    [data?.commentedPhotoIds],
  );
  // Most-recently-added first — see AlbumPage's identical reversal for
  // the full explanation (the underlying `position` order is oldest-first
  // and stays that way for other consumers; only this gallery's display
  // reverses it).
  const photos = [...(data?.albumPhotos ?? [])].reverse();

  // Prefer the album's own cover photo (set by the photographer); fall back
  // to the most recently added photo so a hero still renders for albums
  // that have photos but never got an explicit cover picked. No hero at all
  // (below) once there's genuinely nothing to show — an empty album, or a
  // stale coverPhotoId pointing at a photo that's since been removed from
  // both the album and photoUrls.
  const heroPhotoId =
    data?.coverPhotoId && data.photoUrls?.[data.coverPhotoId]
      ? data.coverPhotoId
      : photos[0]?.photo.id;
  const heroPhotoUrl = heroPhotoId ? data?.photoUrls?.[heroPhotoId] : undefined;

  // getSharedAlbum resolves every photo (including the cover) at "large"
  // (1600px) — fine for the grid, but the hero now renders at full viewport
  // width/height, where 1600px can look soft on a big or high-DPI screen.
  // Fetch the cover alone at its original resolution instead. Passing an
  // empty `size` (not omitting it — sharedGetPhotoUrl defaults to "large"
  // when the field is actually absent) makes getSignedUrl skip the preview
  // path entirely and sign the original file. Falls back to the already-
  // loaded "large" URL until this resolves, so the hero still paints
  // immediately instead of staying blank.
  const { data: heroFullUrl } = trpc.albums.sharedGetPhotoUrl.useQuery(
    { token: token ?? "", photoId: heroPhotoId ?? "", size: "" },
    { enabled: !!token && !!heroPhotoId },
  );
  const heroBackgroundUrl = heroFullUrl?.url ?? heroPhotoUrl;

  // The fixed upload/remove/scroll-to-top buttons appear as soon as the
  // guest has scrolled roughly the FAB stack's own height — not the whole
  // cover — plus a small buffer so it doesn't pop in the instant scrolling
  // starts. Measured against the stack's real, currently-rendered height
  // (fabStackRef, always mounted — see fabVisible below — so it's
  // measurable even while hidden) rather than a hardcoded pixel guess, so
  // this stays correct if the stack's own size ever changes.
  useEffect(() => {
    const handleScroll = () => {
      const fabHeight = fabStackRef.current?.offsetHeight ?? 70;
      setShowFab(window.scrollY > fabHeight + 24);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const rows = useMemo(
    () =>
      computeJustifiedLayout(
        photos,
        (ap) => (ap.photo.width && ap.photo.height ? ap.photo.width / ap.photo.height : 1),
        containerWidth,
        targetRowHeightFor(containerWidth),
        GAP,
      ),
    [photos, containerWidth],
  );

  // Leaves an 8px gap above the grid instead of scrollIntoView's flush-to-
  // the-top-edge default.
  const scrollToGrid = () => {
    if (!gridEl) return;
    const top = gridEl.getBoundingClientRect().top + window.scrollY - 8;
    window.scrollTo({ top, behavior: "smooth" });
  };

  const toggleRemoveMode = () => {
    const next = !isRemoveMode;
    setIsRemoveMode(next);
    setToRemove(new Set());
    if (next) gridEl?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const toggleToRemove = (photoId: string) => {
    setToRemove((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
  };

  // One-photo delete straight from its grid tile — reuses the same
  // toRemove/confirm-modal/confirmBulkRemove machinery as the bulk "Remove
  // photos" flow (a Set of one is just as valid there as a Set of many),
  // instead of a second, parallel single-delete mutation/modal pair.
  const quickDeletePhoto = (photoId: string) => {
    setToRemove(new Set([photoId]));
    setIsConfirmRemoveOpen(true);
  };

  const confirmBulkRemove = async () => {
    if (!token) return;
    setRemovingBulk(true);
    for (const photoId of toRemove) {
      try {
        await removePhoto.mutateAsync({ token, photoId });
      } catch (err) {
        console.error("Shared album remove failed:", photoId, err);
      }
    }
    setRemovingBulk(false);
    setIsConfirmRemoveOpen(false);
    setIsRemoveMode(false);
    setToRemove(new Set());
    // No input — invalidates getShared regardless of the guestId in its
    // key (sharedAlbumInput above), rather than needing to reconstruct
    // that exact input here too.
    utils.albums.getShared.invalidate();
  };

  const uploadFiles = async (files: File[]) => {
    const images = files.filter((f) => f.type === "image/png" || f.type === "image/jpeg");
    if (!images.length || uploading || !token) return;

    setUploading(true);
    onUploadStart();
    const codes: number[] = [];
    // A photo already in this gallery (re-uploading the same file, or one
    // that already matches something the photographer added) shouldn't
    // show up twice — the server (confirmSharedUpload) already skips
    // re-adding it; this just surfaces that as a message, same as the
    // "add photo" modal's duplicate toast.
    let duplicateCount = 0;

    for (const file of images) {
      try {
        onUploadProgress(file, { state: "UPLOADING", progress: 0 });

        const { photoId, uploadUrl } = await getUploadUrl.mutateAsync({
          token,
          filename: file.name,
          mimeType: file.type,
        });

        await fetch(uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type },
        });

        onUploadProgress(file, { state: "UPLOADING", progress: 100 });
        const result = await confirmUpload.mutateAsync({ token, photoId });
        if (result.alreadyInAlbum) duplicateCount += 1;

        onUploadProgress(file, { state: "FINISHED", progress: 100, code: 201 });
        codes.push(201);
      } catch (err) {
        console.error("Shared album upload failed:", file.name, err);
        onUploadProgress(file, { state: "FINISHED", progress: 0, code: 500 });
        codes.push(500);
      }
    }

    onUploadFinish(codes);
    setUploading(false);
    utils.albums.getShared.invalidate();

    if (duplicateCount > 0) {
      setToastMessage(
        duplicateCount === 1
          ? t("shared.duplicate_skipped_one", "This photo has already been added.")
          : t(
              "shared.duplicate_skipped_n",
              "{{count}} photos have already been added.",
              { count: duplicateCount },
            ),
      );
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    uploadFiles(Array.from(e.target.files ?? []));
    if (e.target) e.target.value = "";
  };

  const hasFiles = (e: DragEvent<HTMLDivElement>) => e.dataTransfer.types.includes("Files");

  const handlePageDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!canUpload || !hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingOver(true);
  };

  const handlePageDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!canUpload || !hasFiles(e)) return;
    e.preventDefault();
  };

  const handlePageDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!canUpload || !hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingOver(false);
  };

  const handlePageDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!canUpload || !hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    uploadFiles(Array.from(e.dataTransfer.files));
  };

  if (isLoading) return <SectionLoader expanded />;

  if (error || !data || !token) {
    // AlbumsService.getSharedAlbum throws UNAUTHORIZED (not NOT_FOUND/
    // FORBIDDEN like the expired/permission cases below) when the share has
    // a password set and none was sent yet, or the one sent was wrong — see
    // Shared sibling endpoints enforce the same password through their
    // common procedure. This entry query renders the gate rather than
    // folded into the generic "unavailable" message below, since this one
    // is actually recoverable by the guest without contacting the owner.
    if (error?.data?.code === "UNAUTHORIZED") {
      return (
        <div className={styles.errorRoot}>
          <form
            className={styles.passwordGate}
            onSubmit={(e) => {
              e.preventDefault();
              setPasswordAttempted(true);
              setEnteredPassword(new FormData(e.currentTarget).get("password") as string);
            }}
          >
            <h1 className={styles.passwordGateTitle}>{t("shared.password_title", "This link is protected")}</h1>
            <p className={styles.passwordGateHint}>
              {t("shared.password_hint", "Enter the password to view this album.")}
            </p>
            {/* Same floating-label field recipe as the login form
                (HomePage.module.css's own .field/.fieldLabel/.fieldIcon/
                .input/.passwordToggle). */}
            <div className={styles.passwordField}>
              <span className={styles.passwordFieldLabel}>{t("shared.password_label", "Password")}</span>
              <Lock size={18} className={styles.passwordFieldIcon} strokeWidth={2} />
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                autoFocus
                className={styles.passwordFieldInput}
                placeholder={t("shared.password_placeholder", "••••••••")}
              />
              <button
                type="button"
                className={styles.passwordFieldToggle}
                onClick={() => setShowPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showPassword ? t("shared.hide_password", "Hide password") : t("shared.show_password", "Show password")}
              >
                {showPassword ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
              </button>
            </div>
            {passwordAttempted && enteredPassword && (
              <p className={styles.passwordGateError}>{t("shared.password_incorrect", "Incorrect password, try again.")}</p>
            )}
            <button type="submit" className={styles.passwordGateSubmit}>
              {t("shared.password_submit", "Continue")}
            </button>
          </form>
        </div>
      );
    }
    const isExpired = error?.message?.toLowerCase().includes("expired");
    return (
      <div className={styles.errorRoot}>
        <EmptyPage
          title={
            isExpired
              ? t("shared.expired_title", "Link expired")
              : t("shared.unavailable_title", "Link unavailable")
          }
          illustration={Illustrations.AlbumEmpty}
        >
          <p className={styles.errorMessage}>
            {isExpired
              ? t(
                  "shared.expired_message",
                  "This link has expired. Ask the photographer to send a new one.",
                )
              : t(
                  "shared.unavailable_message",
                  "This link is invalid or has been revoked.",
                )}
          </p>
        </EmptyPage>
      </div>
    );
  }

  return (
    <div
      className={styles.container}
      onDragEnter={handlePageDragEnter}
      onDragOver={handlePageDragOver}
      onDragLeave={handlePageDragLeave}
      onDrop={handlePageDrop}
    >
      {/* Hidden file input — triggered by the floating Upload FAB below. No
          dashed dropzone box: the whole page is already a drop target
          (handlePageDrop above), so this is just the click-to-browse
          fallback. */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        hidden
        onChange={handleFileChange}
      />

      {/* Full-bleed cover hero — the album's own cover photo (or its most
          recent photo, see heroPhotoUrl above) with the title/date overlaid
          and a button that scrolls straight down to the grid, mirroring a
          photographer-portfolio gallery's cover screen. Edge-to-edge, no
          rounding — a full-bleed cover, not a card. Only renders once
          there's an actual photo to show it over; the plain text header
          below covers the empty-album case instead. */}
      {heroPhotoUrl && (
        <div className={styles.hero} ref={heroRef}>
          <div className={styles.heroImage} ref={heroImageRef}>
            <div
              className={styles.heroImageZoom}
              style={{ backgroundImage: `url(${heroBackgroundUrl})` }}
            />
          </div>
          <div className={styles.heroOverlay} />
          <div className={styles.heroGrain} aria-hidden="true" />
          {/* Desktop-only invitation-card framing — a thin inset border with
              delicate corner brackets, the classic photography-portfolio
              "viewfinder" cue. Skipped on mobile (see the media query) where
              the hero is already tight on room. */}
          <div className={styles.heroFrame} aria-hidden="true">
            <span className={classNames(styles.heroFrameCorner, styles.heroFrameCorner_tl)} />
            <span className={classNames(styles.heroFrameCorner, styles.heroFrameCorner_tr)} />
            <span className={classNames(styles.heroFrameCorner, styles.heroFrameCorner_bl)} />
            <span className={classNames(styles.heroFrameCorner, styles.heroFrameCorner_br)} />
          </div>
          <div className={styles.heroContent} ref={heroContentRef}>
            <span className={styles.heroKicker}>{t("shared.kicker", "Photo Gallery")}</span>
            <h1 className={styles.heroTitle}>{data.title}</h1>
            <div className={styles.heroDivider} aria-hidden="true">
              <span className={styles.heroDividerLine} />
              <span className={styles.heroDividerDot} />
              <span className={styles.heroDividerLine} />
            </div>
            {photos.length > 0 && (
              <p className={styles.heroPhotoCount}>
                {t("shared.photo_count", "{{count}} photo{{suffix}}", {
                  count: photos.length,
                  suffix: photos.length === 1 ? "" : "s",
                })}
              </p>
            )}
            <button type="button" className={styles.heroCta} onClick={scrollToGrid}>
              {t("shared.view_gallery", "View gallery")}
              <ChevronDown size={14} strokeWidth={2} />
            </button>
          </div>
          {data.ownerName && (
            <p className={styles.heroStudio}>
              {t("shared.shared_by", "Shared by {{name}}", { name: data.ownerName })}
            </p>
          )}
        </div>
      )}

      {/* Empty-album fallback only — once there's no hero to sit under (no
          photos yet), the title/permission text and the empty state render
          here instead, plainly inset (no centered "narrow" reading column
          anymore). */}
      {!heroPhotoUrl && (
        <div className={styles.emptyState}>
          <h1 className={styles.title}>{data.title}</h1>
          <p className={styles.subtitle}>
            {canUpload
              ? t(
                  "shared.subtitle_add_photos",
                  "Add your photos below — {{name}} will see them here.",
                  { name: sharerLabel },
                )
              : t("shared.subtitle_preview", "A gallery shared with you.")}
          </p>
          <EmptyPage
            title={t("no_photos", "No photos yet")}
            className={styles.empty}
            illustration={Illustrations.AlbumEmpty}
          />
        </div>
      )}

      {photos.length > 0 && (
        <div className={styles.grid} ref={setGridEl}>
          {rows.map((row, i) => (
            <div key={i} className={styles.row} style={{ gap: GAP, marginBottom: GAP }}>
              {row.items.map(({ photo: ap, width, height }) => {
                const photoId = ap.photo.id;
                const selected = toRemove.has(photoId);
                const photoContent = data.photoUrls?.[photoId] ? (
                  <img
                    src={data.photoUrls[photoId]}
                    alt={ap.photo.filename ?? ""}
                    className={styles.photoImg}
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <div className={styles.photoPlaceholder}>
                    <Images size={20} strokeWidth={1.6} />
                  </div>
                );

                return (
                  <div key={photoId} className={styles.photoCard} style={{ width, height }}>
                    {isRemoveMode ? (
                      <button
                        type="button"
                        className={classNames(
                          styles.photoSelectBtn,
                          selected && styles.photoSelectBtn_selected,
                        )}
                        onClick={() => toggleToRemove(photoId)}
                        aria-pressed={selected}
                      >
                        {photoContent}
                        {selected && <span className={styles.redLayer} />}
                        <span className={selected ? styles.checkBadge_on : styles.checkBadge}>
                          {selected && <Check size={12} strokeWidth={3} />}
                        </span>
                      </button>
                    ) : (
                      <>
                        <Link to={`/album/shared/${token}/photos/${photoId}`} className={styles.photoLink}>
                          {photoContent}
                        </Link>
                        <PhotoFeedbackBadges
                          layout="overlay"
                          isFavorited={favoritedPhotoIds.has(photoId)}
                          onToggleFavorite={() => handleToggleFavorite(photoId)}
                          favoriteCount={ap.favoriteCount}
                          onOpenLikers={() => setOpenLikersPhotoId(photoId)}
                          commentCount={ap.commentCount}
                          onOpenComments={() => setOpenCommentsPhotoId(photoId)}
                          isCommentedByMe={commentedPhotoIds.has(photoId)}
                          onDelete={canRemove ? () => quickDeletePhoto(photoId) : undefined}
                          canComment={canComment}
                        />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Closing mark under the grid — mirrors the hero's own divider/
          signature motifs so the gallery has a considered end instead of
          just stopping. Its generous bottom padding doubles as the clear
          space the fixed FAB stack needs: without it, the last row of
          photos would sit directly behind the pill once scrolled all the
          way down. */}
      {photos.length > 0 && (
        <div className={styles.galleryFooter}>
          <div className={styles.galleryFooterDivider} aria-hidden="true">
            <span className={styles.galleryFooterLine} />
            <span className={styles.galleryFooterDot} />
            <span className={styles.galleryFooterLine} />
          </div>
          <p className={styles.galleryFooterText}>{t("shared.gallery_end", "That's every photo")}</p>
          {data.ownerName && (
            <p className={styles.galleryFooterCredit}>
              {t("shared.shared_by", "Shared by {{name}}", { name: data.ownerName })}
            </p>
          )}
          <button type="button" className={styles.galleryFooterBackTop} onClick={scrollToTop}>
            <ArrowUp size={13} strokeWidth={2.5} />
            {t("scroll_to_top", "Back to top")}
          </button>
        </div>
      )}

      {openCommentsPhotoId && (
        <PhotoCommentsPanel
          comments={openPhotoComments as PhotoFeedbackComment[] | undefined}
          isLoading={commentsLoading}
          canReply
          isSubmitting={createComment.isPending}
          onSubmit={(authorName, content) =>
            createComment.mutate({ token: token!, photoId: openCommentsPhotoId, authorName, content, guestId })
          }
          onGuestNameSaved={setGuestName}
          currentGuestId={guestId}
          onClose={() => setOpenCommentsPhotoId(null)}
        />
      )}

      {openLikersPhotoId && (
        <PhotoLikersPanel
          likers={openPhotoLikers as PhotoLiker[] | undefined}
          isLoading={likersLoading}
          currentGuestId={guestId}
          onClose={() => setOpenLikersPhotoId(null)}
        />
      )}

      {/* pendingFavoritePhotoId wins when both are pending (a like tap
          right as the auto-show modal was about to appear) — its own
          onSubmit also fires the held favorite, which the plain auto-show
          one below doesn't need to. */}
      {pendingFavoritePhotoId ? (
        <GuestNameModal
          canEdit={canUpload || canRemove}
          canComment={canComment}
          onSubmit={(name) => {
            saveGuestName(name);
            setGuestName(name);
            toggleFavorite.mutate({ token: token!, photoId: pendingFavoritePhotoId, guestId, guestName: name });
            setPendingFavoritePhotoId(null);
            setShowGuestNameModal(false);
          }}
          onClose={() => setPendingFavoritePhotoId(null)}
        />
      ) : (
        showGuestNameModal && (
          <GuestNameModal
            canEdit={canUpload || canRemove}
            canComment={canComment}
            onSubmit={(name) => {
              saveGuestName(name);
              setGuestName(name);
              setShowGuestNameModal(false);
            }}
            onClose={() => setShowGuestNameModal(false)}
          />
        )
      )}

      {isConfirmRemoveOpen && (
        <ConfirmDeleteModal
          title={t("shared.delete_photos_title", "Remove {{count}} photo{{suffix}}?", {
            count: toRemove.size,
            suffix: toRemove.size === 1 ? "" : "s",
          })}
          description={t(
            "shared.delete_photos_desc",
            "These photos will be removed from the gallery. This cannot be undone.",
          )}
          confirmLabel={t("shared.remove_n", "Remove ({{count}})", { count: toRemove.size })}
          isPending={removingBulk}
          onConfirm={confirmBulkRemove}
          onClose={() => setIsConfirmRemoveOpen(false)}
        />
      )}

      {/* Stays mounted whenever there's ever anything for it to show (upload
          permission, or at least one photo for remove/scroll-to-top) — not
          conditionally unmounted like before — so fabStackRef always has a
          real, measurable height for the scroll-threshold effect above,
          even while hidden. Visibility itself (fabVisible) is driven purely
          by animate/pointer-events, not mount state. */}
      {(canUpload || photos.length > 0) && (
        <motion.div
          ref={fabStackRef}
          className={styles.fabStack}
          animate={
            (canUpload && photos.length === 0) || (showFab && photos.length > 0) || isRemoveMode
              ? { opacity: 1, y: 0, scale: 1, pointerEvents: "auto" }
              : { opacity: 0, y: 12, scale: 0.9, pointerEvents: "none" }
          }
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          {isRemoveMode ? (
            <>
              <span className={styles.fabSelectedCount}>
                {t("shared.n_selected", "{{count}} selected", { count: toRemove.size })}
              </span>
              <button
                type="button"
                className={classNames(styles.fabBtn, styles.fabBtn_danger)}
                disabled={toRemove.size === 0}
                onClick={() => setIsConfirmRemoveOpen(true)}
                aria-label={t("shared.remove_n", "Remove ({{count}})", { count: toRemove.size })}
              >
                <Trash2 size={20} />
              </button>
              <button
                type="button"
                className={styles.fabBtn}
                onClick={toggleRemoveMode}
                aria-label={t("cancel", "Cancel")}
              >
                <X size={20} />
              </button>
            </>
          ) : (
            <>
              {canUpload && (
                <button
                  type="button"
                  className={classNames(styles.fabBtn, styles.fabBtn_primary)}
                  onClick={() => !uploading && fileInputRef.current?.click()}
                  aria-label={t("shared.add_photos", "Add your photos")}
                >
                  <Upload size={20} />
                </button>
              )}
              {canRemove && photos.length > 0 && (
                <button
                  type="button"
                  className={styles.fabBtn}
                  onClick={toggleRemoveMode}
                  aria-label={t("shared.remove_photos", "Remove photos")}
                >
                  <Trash2 size={20} />
                </button>
              )}
              {(canUpload || canRemove) && photos.length > 0 && <span className={styles.fabDivider} aria-hidden="true" />}
              {photos.length > 0 && (
                <button
                  type="button"
                  className={styles.fabBtn}
                  onClick={scrollToTop}
                  aria-label={t("scroll_to_top", "Back to top")}
                >
                  <ArrowUp size={20} />
                </button>
              )}
            </>
          )}
        </motion.div>
      )}

      {isDraggingOver &&
        createPortal(
          <div className={styles.dropOverlay}>
            <span className={classNames(styles.dropCorner, styles.dropCorner_tl)} />
            <span className={classNames(styles.dropCorner, styles.dropCorner_tr)} />
            <span className={classNames(styles.dropCorner, styles.dropCorner_bl)} />
            <span className={classNames(styles.dropCorner, styles.dropCorner_br)} />
            <p className={styles.dropText}>{t("drop_anywhere", "Drop photos anywhere")}</p>
          </div>,
          document.body,
        )}

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  );
};
