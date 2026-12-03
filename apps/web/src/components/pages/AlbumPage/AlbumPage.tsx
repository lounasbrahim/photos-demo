import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia, useLocalStorage } from "react-use";
import { motion, AnimatePresence, useDragControls } from "framer-motion";
import {
  ArrowLeft,
  Upload,
  MoreVertical,
  Pencil,
  Images,
  Star,
  Share2,
  Trash2,
  X,
  ArrowUp,
  LayoutGrid,
  LayoutPanelTop,
  CalendarArrowDown,
  CalendarArrowUp,
} from "lucide-react";
import { classNames } from "@hubside/ui";
import { Skeleton, Toast } from "@/components/atoms";
import {
  EmptyPage,
  ConfirmDeleteModal,
  EditAlbumModal,
  ShareAlbumModal,
  PhotoCommentsPanel,
  PhotoLikersPanel,
} from "@/components/molecules";
import type { PhotoFeedbackComment, PhotoLiker } from "@/components/molecules";
import { PhotoFeedbackBadges } from "@/components/pages/shared/PhotoFeedbackBadges";
import { Illustrations } from "@/components/atoms";
import { trpc } from "@/locales/lib/trpc";
import { computeJustifiedLayout } from "@/locales/lib/justifiedLayout";
import { useAuthentication, useUploadContext } from "@/components/providers";
import { useScroll } from "@/components/hooks";

import styles from "./AlbumPage.module.css";

const GAP = 8;

// Same scaling as the client-facing shared gallery (SharedAlbumPage) this
// layout was matched to — deliberately large, portfolio-style rows rather
// than a dense thumbnail grid.
function targetRowHeightFor(containerWidth: number) {
  if (containerWidth < 480) return 220;
  if (containerWidth < 900) return 340;
  return 480;
}

export const AlbumPage = () => {
  const { albumId } = useParams<{ albumId: string }>();
  const { t } = useTranslation("albums");
  const { isPro } = useAuthentication();
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  // Single-photo delete, triggered from that photo's own star-badge row
  // (PhotoFeedbackBadges' onDelete) — holds the target photo's id, same
  // confirm-then-mutate shape as AlbumPhotoViewerPage's own identical flow,
  // just without that page's own next/prev navigation afterward (we stay
  // on the grid either way).
  const [deletePhotoId, setDeletePhotoId] = useState<string | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  // Desktop "Sort by date" dropdown — same createPortal/getBoundingClientRect
  // positioning + outside-click recipe as PrintUnitEditorPage's own
  // showSortMenu/sortMenuBtnRef/sortMenuPosition, copied here rather than
  // shared since there's no generic dropdown-menu primitive in this
  // codebase yet. Portaled to <body> so it isn't clipped by this page's own
  // scrolling containers.
  const [showSortMenu, setShowSortMenu] = useState(false);
  // null until sortAlbumByDate below actually runs once — drives which
  // arrow the Sort trigger button itself shows (down for newest-first, up
  // for oldest-first), same "reflect current state, not just the action"
  // convention as a column-header sort indicator. Not persisted (session-
  // local) and not re-validated against the live order — a manual drag
  // reorder after sorting silently invalidates it, same trade-off any
  // plain "last sort applied" flag has without diffing the order fresh
  // every render just to keep an icon honest.
  const [activeSortDirection, setActiveSortDirection] = useState<"newest" | "oldest" | null>(null);
  const SortTriggerIcon = activeSortDirection === "oldest" ? CalendarArrowUp : CalendarArrowDown;
  // Tooltips for the header's own icon-only buttons (view toggle, Sort by
  // date, Share, Upload) — same portal + getBoundingClientRect recipe as
  // PrintUnitEditorPage's/PrintBookView's own headerTooltip. This header
  // has no overflow: hidden of its own to escape (unlike those two), but
  // kept as the same portal implementation for consistency rather than a
  // second, CSS-pseudo-element-only tooltip mechanism living here alone.
  const [headerTooltip, setHeaderTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showHeaderTooltip = (target: HTMLElement, label: string) => {
    const rect = target.getBoundingClientRect();
    setHeaderTooltip({ label, top: rect.bottom + 8, left: rect.left + rect.width / 2 });
  };
  const hideHeaderTooltip = () => setHeaderTooltip(null);
  const sortMenuBtnRef = useRef<HTMLButtonElement>(null);
  const sortMenuListRef = useRef<HTMLDivElement>(null);
  const [sortMenuPosition, setSortMenuPosition] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!showSortMenu) return;
    const updatePosition = () => {
      const btn = sortMenuBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      setSortMenuPosition({ top: rect.bottom + 8, left: rect.right - 220 });
    };
    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [showSortMenu]);
  useEffect(() => {
    if (!showSortMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (sortMenuBtnRef.current?.contains(target)) return;
      if (sortMenuListRef.current?.contains(target)) return;
      setShowSortMenu(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showSortMenu]);
  // Justified "gallery" rows (default, portfolio-style) vs. a dense, uniform
  // 3-column grid — same compact thumbnail look as the print book editor's
  // own "My photos" sidebar panel uses for its collapsed mobile carousel
  // (Sidebar/panels/Panels.module.css's .photosCarousel/.photoCell; its
  // expanded grid switched to this same justified layout, see BookSidebar's
  // PanelMyAlbums), just for browsing here rather than picking.
  // Persisted (not plain useState) — opening a photo navigates to a
  // separate route (AlbumPhotoViewerPage) that unmounts this page entirely,
  // so plain component state reverted to the default the moment the viewer
  // was closed; localStorage survives that, and applies the same choice to
  // every album from then on, not just this one.
  const [isCompactView = false, setIsCompactView] = useLocalStorage<boolean>("album-view-compact", false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const { onUploadStart, onUploadProgress, onUploadFinish } = useUploadContext();
  const getUploadUrl = trpc.photos.getUploadUrl.useMutation();
  const confirmUpload = trpc.photos.confirmUpload.useMutation();
  const addPhotoToAlbum = trpc.albums.addPhoto.useMutation();
  // No onSuccess invalidate here — sortAlbumByDate below already patches
  // the query cache directly (utils.albums.getById.setData) the moment it
  // fires, same "optimistic, no refetch flicker" convention as
  // handleToggleFavorite elsewhere in this codebase's shared* pages.
  const reorderAlbumPhotos = trpc.albums.reorderPhotos.useMutation();
  // Same mutation/invalidation pair as AlbumPhotoViewerPage's own
  // onSetCover — lets a photo's own star badge here set the cover
  // directly, without having to open the photo or the dedicated "Set a
  // cover" picker (still available from the menu for browsing every photo
  // at once).
  const updateAlbum = trpc.albums.update.useMutation({
    onSuccess: () => {
      utils.albums.getById.invalidate({ id: albumId! });
      utils.albums.list.invalidate();
    },
  });
  const removePhoto = trpc.albums.removePhoto.useMutation({
    onSuccess: () => {
      utils.albums.getById.invalidate({ id: albumId! });
      utils.albums.list.invalidate();
      setDeletePhotoId(null);
    },
  });

  // Full-page drag & drop — same recipe as PhotoSelectionModal's "Choose
  // your photos" dialog (the book editor's add-photo modal): drag anywhere
  // over the page, not just onto a small fixed box, shows a full-surface
  // overlay. dragenter/dragleave also fire when crossing over child
  // elements, so a plain boolean flickers — a depth counter only clears on
  // the true exit.
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragDepthRef = useRef(0);

  // Read-only (v1) comment thread for one photo — lazy-loaded only once
  // the pro actually clicks a comment badge, unlike the favorite/comment
  // counts themselves which come embedded on every album fetch (see
  // AlbumsService.getWithPhotos).
  const [openCommentsPhotoId, setOpenCommentsPhotoId] = useState<string | null>(null);
  // Same lazy-load recipe as openCommentsPhotoId above, for the "who liked
  // this" list instead of the comment thread.
  const [openLikersPhotoId, setOpenLikersPhotoId] = useState<string | null>(null);

  // Justified-gallery row packing needs the container's actual pixel width
  // (see justifiedLayout.ts) — a callback ref (not a plain useRef +
  // useEffect(...,[])) since this component still returns early for the
  // loading/error states, so the grid div doesn't exist yet on first mount;
  // see SharedAlbumPage's identical comment for the full explanation.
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

  // This page renders inside MainLayout's `.main` (or `.mobilePage` on
  // mobile) — both scroll internally (`overflow-y: auto`), not the window
  // — so the floating buttons below need the *actual* scrolling ancestor,
  // found by walking up from this page's own root, rather than assuming
  // either class name or falling back to `window`/document scroll (which
  // never fires in either layout).
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const [scrollNode, setScrollNode] = useState<HTMLElement | Document>(document);
  const [showFab, setShowFab] = useState(false);

  useEffect(() => {
    if (!rootEl) return;
    let el = rootEl.parentElement;
    while (el) {
      const overflowY = window.getComputedStyle(el).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") {
        setScrollNode(el);
        return;
      }
      el = el.parentElement;
    }
    setScrollNode(document);
  }, [rootEl]);

  useScroll(
    () => {
      const top = scrollNode instanceof Document ? window.scrollY : scrollNode.scrollTop;
      // Hysteresis (show past 80px, hide back below 30px) instead of one
      // shared 40px line — this page's own scrollable range got shorter
      // once the bottom nav (and the ~90-100px it used to reserve here)
      // was hidden on this page, so small bounce/momentum jitter near the
      // bottom that used to stay well clear of a single threshold now
      // crosses it back and forth, flickering the stack in and out
      // mid-scroll instead of it staying put like before.
      setShowFab((prev) => (prev ? top > 30 : top > 80));
    },
    { node: scrollNode },
  );

  const scrollToTop = () => {
    if (scrollNode instanceof Document) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      scrollNode.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const { data: album, isLoading } = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: !!albumId },
  );

  const { data: openPhotoComments, isLoading: commentsLoading } = trpc.albums.getPhotoComments.useQuery(
    { albumId: albumId ?? "", photoId: openCommentsPhotoId ?? "" },
    { enabled: !!albumId && !!openCommentsPhotoId },
  );

  const { data: openPhotoLikers, isLoading: likersLoading } = trpc.albums.getPhotoLikers.useQuery(
    { albumId: albumId ?? "", photoId: openLikersPhotoId ?? "" },
    { enabled: !!albumId && !!openLikersPhotoId },
  );

  const deleteAlbum = trpc.albums.delete.useMutation({
    onSuccess: () => {
      // Don't rely on unmount to close this — on mobile, MainLayout's
      // route-slide AnimatePresence keeps this page (and its portaled
      // modal) mounted alongside /albums for the transition duration, so
      // without this the delete confirm modal stays visible on top of the
      // album list for that window (or longer if the slide ever wedges).
      setIsDeleteModalOpen(false);
      utils.albums.list.invalidate();
      navigate("/albums");
    },
    // A pro's client project owns its album 1:1 — the server blocks
    // deleting it directly in that case (see AlbumsService.delete), so
    // close the confirm modal and surface the reason as a toast instead of
    // leaving the modal open on a silent/generic failure.
    onError: (err) => {
      setIsDeleteModalOpen(false);
      setToastMessage(err.message);
    },
  });

  // Most-recently-added first — `albumPhotos` comes back oldest-first
  // (ascending `position`, assigned incrementally on each add), so this
  // page's gallery reverses it. Scoped to just this display (not the
  // shared `position` ordering itself), so other consumers of the same
  // album data (cover picker, remove-photos grid, print selection, ...)
  // are unaffected.
  const photos = [...(album?.albumPhotos ?? [])].reverse();

  // Sorts the gallery by each photo's own createdAt (upload date) and
  // persists it — same shape as PrintUnitEditorPage's own
  // sortReorderByDate, adapted to this page's own position/reverse-for-
  // display convention (see AlbumsRepo.reorderPhotos' own doc comment):
  // photoIds sent to the mutation are in ascending-position order (the
  // *reverse* of the desired on-screen order), so the display's own
  // `.reverse()` above lands them the right way round again.
  const sortAlbumByDate = (direction: "newest" | "oldest") => {
    if (!albumId || !album) return;
    const sortedForDisplay = [...photos].sort((a, b) => {
      const timeA = a.photo.createdAt ? new Date(a.photo.createdAt).getTime() : 0;
      const timeB = b.photo.createdAt ? new Date(b.photo.createdAt).getTime() : 0;
      return direction === "newest" ? timeB - timeA : timeA - timeB;
    });
    const ascendingPositionOrder = [...sortedForDisplay].reverse();
    utils.albums.getById.setData({ id: albumId }, (old) => {
      if (!old) return old;
      return { ...old, albumPhotos: ascendingPositionOrder };
    });
    reorderAlbumPhotos.mutate({
      albumId,
      photoIds: ascendingPositionOrder.map((ap) => ap.photo.id),
    });
    setActiveSortDirection(direction);
    setShowSortMenu(false);
  };

  // Only an *active* share counts — an expired one shouldn't still read as
  // shared, same "isShared" definition AlbumsService.getByUserId already
  // uses for the album list's own badge (AlbumCard's .sharedTag).
  const isShared = (album?.shares ?? []).some(
    (share) => !share.expiresAt || new Date(share.expiresAt) > new Date(),
  );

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

  // Header/grid-shaped skeleton instead of a full-page block loader — the
  // back button's own target (isPro) is already known from auth context, so
  // it's rendered for real; only the title/count and photo grid (which
  // genuinely need `album`/`photos` to exist) are placeholders.
  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.headerOuter}>
          <div className={styles.header}>
            <Link
              to={isPro ? "/pro/projects" : "/albums"}
              className={styles.backBtn}
              aria-label={t("back", "Back")}
            >
              <ArrowLeft size={20} />
            </Link>
            <div className={styles.titleWrap}>
              <Skeleton height={22} width="50%" />
              <Skeleton height={12} width="30%" style={{ marginTop: 6 }} />
            </div>
          </div>
        </div>
        <div className={styles.grid}>
          <div className={styles.compactGrid}>
            {Array.from({ length: 12 }, (_, i) => (
              <Skeleton key={i} className={styles.compactCell} height="auto" borderRadius={0} />
            ))}
          </div>
        </div>
      </div>
    );
  }
  if (!album) return <div>{t("not_found", "Album not found")}</div>;

  const handleDelete = () => {
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = () => {
    deleteAlbum.mutate({ id: albumId! });
  };

  // Uploads happen silently in the background — feedback comes from the
  // global UploadProgressBanner (desktop) / bottom nav pill (mobile), both
  // already reading the same UploadContext, so there's no modal to open or
  // close around this anymore (see UploadPhotosModal.tsx for the flow this
  // was copied from, still used by UploadsPage's personal library).
  const uploadFiles = async (files: File[]) => {
    const images = files.filter((f) => f.type === "image/png" || f.type === "image/jpeg");
    if (!images.length) return;

    onUploadStart();
    const codes: number[] = [];
    let duplicateCount = 0;

    for (const file of images) {
      try {
        onUploadProgress(file, { state: "UPLOADING", progress: 0 });

        const { photoId, uploadUrl } = await getUploadUrl.mutateAsync({
          filename: file.name,
          mimeType: file.type,
        });

        await fetch(uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type },
        });

        onUploadProgress(file, { state: "UPLOADING", progress: 100 });

        const { photo } = await confirmUpload.mutateAsync({ photoId });

        const { alreadyInAlbum } = await addPhotoToAlbum.mutateAsync({
          albumId: albumId!,
          photoId: photo?.id ?? photoId,
        });
        if (alreadyInAlbum) duplicateCount += 1;

        onUploadProgress(file, { state: "FINISHED", progress: 100, code: 201 });
        codes.push(201);
      } catch (err) {
        console.error("Upload failed:", file.name, err);
        onUploadProgress(file, { state: "FINISHED", progress: 0, code: 500 });
        codes.push(500);
      }
    }

    onUploadFinish(codes);
    utils.albums.getById.invalidate({ id: albumId! });

    if (duplicateCount > 0) {
      setToastMessage(
        duplicateCount === 1
          ? t("upload_modal.duplicate_skipped_one", "This photo has already been added to this album.")
          : t(
              "upload_modal.duplicate_skipped_n",
              "{{count}} photos have already been added to this album.",
              { count: duplicateCount },
            ),
      );
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) uploadFiles(files);
    if (e.target) e.target.value = "";
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  const handleDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingOver(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingOver(false);
  };

  const handlePageDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) uploadFiles(files);
  };

  return (
    <div
      className={styles.container}
      ref={setRootEl}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handlePageDrop}
    >
      <div className={styles.headerOuter}>
        <div className={styles.header}>
          <Link to={isPro ? "/pro/projects" : "/albums"} className={styles.backBtn} aria-label={t("back", "Back")}>
            <ArrowLeft size={20} />
          </Link>
          <div className={styles.titleWrap}>
            <div className={styles.titleRow}>
              <h1 className={styles.title}>{album.title}</h1>
              {/* Desktop only — mobile moves this down next to the photo
                  count instead (.sharedBadgeMobile below) rather than
                  crowding the title row, which has less width to spare
                  there. */}
              {isShared && (
                <span className={styles.sharedBadge}>
                  <Share2 size={11} strokeWidth={2.5} />
                  {t("shared", "Shared")}
                </span>
              )}
            </div>
            {(photos.length > 0 || isShared) && (
              <p className={styles.photoCount}>
                {photos.length > 0 &&
                  t("n_photos", "{{count}} photos", { count: photos.length })}
                {isShared && (
                  <span className={styles.sharedBadgeMobile} aria-label={t("shared", "Shared")}>
                    <Share2 size={10} strokeWidth={2.5} />
                  </span>
                )}
              </p>
            )}
          </div>
          <div className={styles.actions}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg"
              multiple
              hidden
              onChange={handleFileInputChange}
            />
            {/* Desktop only — mobile reaches this from the More actions menu
                instead (ActionsMenu below), not its own header icon; one
                more crowded icon wasn't worth it on a screen this narrow. */}
            <button
              type="button"
              className={classNames(styles.shareBtn, styles.desktopOnly)}
              // Not the functional-updater form (v => !v) — react-use's
              // useLocalStorage (17.6.0) closes over a stale `state` in its
              // own setter (its useCallback deps are [key, setState], not
              // state), so a functional updater always toggles off the
              // *first* render's value, not the current one — it can flip
              // once and then gets stuck. Passing the negated value we
              // already have (isCompactView, which IS fresh every render)
              // sidesteps that bug entirely.
              onClick={() => {
                setIsCompactView(!isCompactView);
                hideHeaderTooltip();
              }}
              onMouseEnter={(e) =>
                showHeaderTooltip(
                  e.currentTarget,
                  isCompactView ? t("view_gallery", "Switch to gallery view") : t("view_compact", "Switch to thumbnail view"),
                )
              }
              onMouseLeave={hideHeaderTooltip}
              onFocus={(e) =>
                showHeaderTooltip(
                  e.currentTarget,
                  isCompactView ? t("view_gallery", "Switch to gallery view") : t("view_compact", "Switch to thumbnail view"),
                )
              }
              onBlur={hideHeaderTooltip}
              aria-pressed={isCompactView}
              aria-label={
                isCompactView
                  ? t("view_gallery", "Switch to gallery view")
                  : t("view_compact", "Switch to thumbnail view")
              }
            >
              {/* Icon itself reflects which view is active (masonry vs.
                  compact grid) instead of a color change — no separate
                  "active" background needed. LayoutPanelTop's uneven block
                  sizes read as masonry; a plain Rows icon didn't. */}
              {isCompactView ? <LayoutPanelTop size={18} /> : <LayoutGrid size={18} />}
            </button>
            {/* Desktop only — mobile reaches sortAlbumByDate through
                ActionsMenu's own mobile sheet header instead (its Sort icon
                next to Close), same split as the compact-view toggle above.
                Placed right after the view-toggle button (its own separator
                above) since both act on how the grid is laid out/ordered,
                ahead of Share/Upload's own group. */}
            {photos.length > 1 && (
              <div className={classNames(styles.sortMenuWrap, styles.desktopOnly)}>
                <button
                  type="button"
                  ref={sortMenuBtnRef}
                  className={styles.shareBtn}
                  onClick={() => {
                    setShowSortMenu((v) => !v);
                    hideHeaderTooltip();
                  }}
                  onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("sort_by_date", "Sort by date"))}
                  onMouseLeave={hideHeaderTooltip}
                  onFocus={(e) => showHeaderTooltip(e.currentTarget, t("sort_by_date", "Sort by date"))}
                  onBlur={hideHeaderTooltip}
                  aria-label={t("sort_by_date", "Sort by date")}
                >
                  <SortTriggerIcon size={18} />
                </button>
                {showSortMenu && sortMenuPosition && createPortal(
                  <div
                    ref={sortMenuListRef}
                    className={styles.sortMenu}
                    style={{ position: "fixed", top: sortMenuPosition.top, left: sortMenuPosition.left }}
                  >
                    <button type="button" className={styles.sortMenuItem} onClick={() => sortAlbumByDate("newest")}>
                      <CalendarArrowDown size={16} strokeWidth={2} />
                      {t("sort_newest", "Plus récent d'abord")}
                    </button>
                    <button type="button" className={styles.sortMenuItem} onClick={() => sortAlbumByDate("oldest")}>
                      <CalendarArrowUp size={16} strokeWidth={2} />
                      {t("sort_oldest", "Plus ancien d'abord")}
                    </button>
                  </div>,
                  document.body,
                )}
              </div>
            )}
                {/* Separator between the view-toggle and Sort — both desktopOnly,
                so this stays paired with them rather than shown alone. */}
            {photos.length > 1 && <span className={classNames(styles.actionsDivider, styles.desktopOnly)} />}
            <button
              type="button"
              className={styles.shareBtn}
              onClick={() => {
                setIsShareModalOpen(true);
                hideHeaderTooltip();
              }}
              onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("share", "Share"))}
              onMouseLeave={hideHeaderTooltip}
              onFocus={(e) => showHeaderTooltip(e.currentTarget, t("share", "Share"))}
              onBlur={hideHeaderTooltip}
              aria-label={t("share", "Share")}
            >
              <Share2 size={18} />
            </button>
            <button
              type="button"
              className={classNames(styles.shareBtn, styles.shareBtn_primary, styles.desktopOnly)}
              onClick={() => {
                handleUploadClick();
                hideHeaderTooltip();
              }}
              onMouseEnter={(e) => showHeaderTooltip(e.currentTarget, t("upload", "Upload"))}
              onMouseLeave={hideHeaderTooltip}
              onFocus={(e) => showHeaderTooltip(e.currentTarget, t("upload", "Upload"))}
              onBlur={hideHeaderTooltip}
              aria-label={t("upload", "Upload")}
            >
              <Upload size={18} />
            </button>
            <ActionsMenu
              albumId={albumId!}
              hasPhotos={photos.length > 0}
              onUpload={handleUploadClick}
              onEdit={() => setIsEditModalOpen(true)}
              onDelete={handleDelete}
              isCompactView={isCompactView}
              onToggleView={() => setIsCompactView(!isCompactView)}
              canSort={photos.length > 1}
              onSortByDate={sortAlbumByDate}
              activeSortDirection={activeSortDirection}
            />
          </div>
        </div>
      </div>

      {headerTooltip && createPortal(
        <div
          className={styles.headerTooltipBubble}
          style={{ position: "fixed", top: headerTooltip.top, left: headerTooltip.left }}
        >
          {headerTooltip.label}
        </div>,
        document.body,
      )}

      {/* Toolbar/empty-state stay in a comfortable, centered column — only
          the gallery itself (below) breaks out to the full page width,
          matching the client-facing shared gallery (SharedAlbumPage). */}
      <div className={classNames(styles.narrow, photos.length === 0 && styles.narrow_empty)}>
        {photos.length === 0 && (
          <EmptyPage title={t("no_photos", "No photos yet")} className={styles.empty} illustration={Illustrations.AlbumEmpty}>
            <button type="button" className={styles.emptyUploadBtn} onClick={handleUploadClick}>
              <Upload size={16} />
              <span>{t("upload", "Upload")}</span>
            </button>
          </EmptyPage>
        )}
      </div>

      {photos.length > 0 && (
        <div className={styles.grid} ref={setGridEl}>
          {/* Fade in on remount only (no AnimatePresence/exit) — the two
              views are wildly different heights (justified rows vs. a
              dense grid), so actually crossfading them (both mounted at
              once, in normal flow, for the exit animation's duration)
              would show a jarring double-height flash while both are
              momentarily on screen. Keying on isCompactView still gets a
              fresh mount each toggle, which is all a fade-in needs. */}
          <motion.div
            key={isCompactView ? "compact" : "gallery"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
              {isCompactView ? (
                <div className={styles.compactGrid}>
                  {photos.map((ap, index) => (
                    <Link
                      key={ap.photo.id}
                      to={`/albums/${albumId}/photos/${ap.photo.id}`}
                      state={{ index }}
                      className={styles.compactCell}
                    >
                      <PhotoThumb photoId={ap.photo.id} filename={ap.photo.filename} />
                      <PhotoFeedbackBadges
                        layout="overlay"
                        favoriteCount={ap.feedback.favoriteCount}
                        commentCount={ap.feedback.commentCount}
                        onOpenComments={() => setOpenCommentsPhotoId(ap.photo.id)}
                        onOpenLikers={() => setOpenLikersPhotoId(ap.photo.id)}
                        isCover={album?.coverPhotoId === ap.photo.id}
                        onSetCover={() => updateAlbum.mutate({ id: albumId!, coverPhotoId: ap.photo.id })}
                        onDelete={() => setDeletePhotoId(ap.photo.id)}
                      />
                    </Link>
                  ))}
                </div>
              ) : (
                rows.map((row, i) => (
                  <div key={i} className={styles.row} style={{ gap: GAP, marginBottom: GAP }}>
                    {row.items.map(({ photo: ap, width, height }, index) => (
                      <Link
                        key={ap.photo.id}
                        to={`/albums/${albumId}/photos/${ap.photo.id}`}
                        state={{ index }}
                        className={styles.photoCard}
                        style={{ width, height }}
                      >
                        <PhotoThumb photoId={ap.photo.id} filename={ap.photo.filename} />
                        <PhotoFeedbackBadges
                          layout="overlay"
                          favoriteCount={ap.feedback.favoriteCount}
                          commentCount={ap.feedback.commentCount}
                          onOpenComments={() => setOpenCommentsPhotoId(ap.photo.id)}
                          onOpenLikers={() => setOpenLikersPhotoId(ap.photo.id)}
                          isCover={album?.coverPhotoId === ap.photo.id}
                          onSetCover={() => updateAlbum.mutate({ id: albumId!, coverPhotoId: ap.photo.id })}
                          onDelete={() => setDeletePhotoId(ap.photo.id)}
                        />
                      </Link>
                    ))}
                  </div>
                ))
              )}
          </motion.div>
        </div>
      )}

      {openCommentsPhotoId && (
        <PhotoCommentsPanel
          comments={openPhotoComments as PhotoFeedbackComment[] | undefined}
          isLoading={commentsLoading}
          canReply={false}
          onClose={() => setOpenCommentsPhotoId(null)}
        />
      )}

      {openLikersPhotoId && (
        <PhotoLikersPanel
          likers={openPhotoLikers as PhotoLiker[] | undefined}
          isLoading={likersLoading}
          onClose={() => setOpenLikersPhotoId(null)}
        />
      )}

      {isDeleteModalOpen && (
        <ConfirmDeleteModal
          title={t("delete_title", "Delete Album")}
          description={t("delete_confirm_desc", "Are you sure you want to delete this album? This action cannot be undone.")}
          confirmLabel={t("delete_confirm_btn", "Delete Album")}
          mobileConfirmLabel={t("delete", "Delete")}
          isPending={deleteAlbum.isPending}
          onConfirm={confirmDelete}
          onClose={() => setIsDeleteModalOpen(false)}
        />
      )}

      {/* Single photo, triggered from its own star-badge row's Trash icon —
          same copy/shape as AlbumPhotoViewerPage's own identical modal. */}
      {deletePhotoId && (
        <ConfirmDeleteModal
          title={t("delete_photo_title", "Delete this photo?")}
          description={t(
            "delete_photo_desc",
            "This photo will be removed from the album. This cannot be undone.",
          )}
          confirmLabel={t("delete_photo", "Delete photo")}
          isPending={removePhoto.isPending}
          onConfirm={() => removePhoto.mutate({ albumId: albumId!, photoId: deletePhotoId })}
          onClose={() => setDeletePhotoId(null)}
        />
      )}

      {isEditModalOpen && (
        <EditAlbumModal
          albumId={albumId!}
          initialTitle={album.title}
          onClose={() => setIsEditModalOpen(false)}
        />
      )}

      {isShareModalOpen && (
        <ShareAlbumModal
          albumId={albumId!}
          onClose={() => setIsShareModalOpen(false)}
        />
      )}

      {/* Portaled straight to <body> — same reasoning as ActionsMenu's own
          mobile sheet below. This page renders inside MainLayout's
          .mobilePage (the slide-transition wrapper), which carries
          `will-change: transform` for Android WebView compositor
          performance (see MainLayout.module.css's own comment on it); that
          property makes .mobilePage a CSS containing block for any
          `position: fixed` descendant, so left un-portaled this stack
          didn't actually track the *viewport* bottom — it tracked
          .mobilePage's own scrolled content instead, drifting off-screen
          by however far the page had scrolled (confirmed live: at
          scrollTop 1400 it rendered 890px above the visible area). Portaling
          out from under .mobilePage sidesteps that entirely. */}
      {createPortal(
        <AnimatePresence>
          {showFab && photos.length > 0 && (
            <motion.div
              className={styles.fabStack}
              initial={{ opacity: 0, y: 12, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.9 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <button
                type="button"
                className={classNames(styles.fabBtn, styles.fabBtn_primary)}
                onClick={handleUploadClick}
                aria-label={t("upload", "Upload")}
              >
                <Upload size={20} />
              </button>
              <button
                type="button"
                className={styles.fabBtn}
                onClick={scrollToTop}
                aria-label={t("scroll_to_top", "Back to top")}
              >
                <ArrowUp size={20} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {isDraggingOver &&
        createPortal(
          // Portaled to <body> — MainLayout wraps every page in a
          // framer-motion div that (even at rest) carries an inline
          // `transform`, which makes `position: fixed` descendants anchor
          // to *that* box instead of the real viewport otherwise.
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

// ─── Actions Menu ───────────────────────────────────────────────────────────

type ActionsMenuProps = {
  albumId: string;
  hasPhotos: boolean;
  onUpload: () => void;
  onEdit: () => void;
  onDelete: () => void;
  isCompactView: boolean;
  onToggleView: () => void;
  /** Whether there's anything worth sorting — fewer than two photos means
   * a "sort by date" result would look identical to the untouched order,
   * same "hide, don't just disable" convention as hasPhotos above. */
  canSort: boolean;
  onSortByDate: (direction: "newest" | "oldest") => void;
  /** Which direction the grid is actually sorted by right now, if any —
   * drives which arrow the "Sort by date" row's own icon shows, same
   * "reflect current state" convention as AlbumPage's own desktop trigger. */
  activeSortDirection: "newest" | "oldest" | null;
};

const ActionsMenu = ({
  albumId,
  hasPhotos,
  onUpload,
  onEdit,
  onDelete,
  isCompactView,
  onToggleView,
  canSort,
  onSortByDate,
  activeSortDirection,
}: ActionsMenuProps) => {
  const { t } = useTranslation("albums");
  const isMobile = useMedia("(max-width: 1023px)");
  const SortTriggerIcon = activeSortDirection === "oldest" ? CalendarArrowUp : CalendarArrowDown;
  const [open, setOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const dragControls = useDragControls();
  // Nested sheet, opened from this sheet's own header Sort icon (mobile
  // only — desktop never mounts this menu as a sheet at all, see the
  // !isMobile render branch below) — same second-level-sheet pattern as
  // PrintUnitEditorPage's own showMobileSortSheet.
  const [showSortSheet, setShowSortSheet] = useState(false);

  // Same slide-out-before-unmount recipe as ShareBookModal/CreateClient
  // ProductModal's mobile sheets — desktop's dropdown has no exit animation
  // to wait for, so it still closes immediately.
  const handleClose = () => {
    if (!isMobile) {
      setOpen(false);
      return;
    }
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      setOpen(false);
      setIsClosing(false);
    }, 240);
  };

  const items = (
    <>
      {/* Mobile only, same as the view-toggle item below — desktop's header
          already has its own dedicated Upload button (AlbumPage's own
          .desktopOnly icon), so this would otherwise be a second, redundant
          way to do the exact same thing right next to it. */}
      {isMobile && (
        <li role="none">
          <button
            type="button"
            className={styles.menuItem}
            role="menuitem"
            onClick={() => { handleClose(); onUpload(); }}
          >
            <Upload size={16} />
            {t("upload", "Upload")}
          </button>
        </li>
      )}
      {/* Mobile only — this is that view toggle's only home there (the
          header's own icon button is desktop-only, see AlbumPage's own
          .desktopOnly on it); desktop keeps using that header button
          directly instead, so it's not duplicated here too. */}
      {isMobile && (
        <li role="none">
          <button
            type="button"
            className={styles.menuItem}
            role="menuitem"
            onClick={() => { handleClose(); onToggleView(); }}
          >
            {isCompactView ? <LayoutPanelTop size={16} /> : <LayoutGrid size={16} />}
            {isCompactView ? t("view_gallery", "Switch to gallery view") : t("view_compact", "Switch to thumbnail view")}
          </button>
        </li>
      )}
      {/* Mobile only — desktop reaches sortAlbumByDate straight from
          AlbumPage's own header button instead (its .sortMenuWrap), not
          through this menu at all. Opens its own nested sheet
          (showSortSheet below) rather than a header icon next to Close —
          a plain row here like every other option in this list. */}
      {isMobile && canSort && (
        <li role="none">
          <button
            type="button"
            className={styles.menuItem}
            role="menuitem"
            onClick={() => { handleClose(); setShowSortSheet(true); }}
          >
            <SortTriggerIcon size={16} strokeWidth={2} />
            {t("sort_by_date", "Sort by date")}
          </button>
        </li>
      )}
      <li role="none">
        <button
          type="button"
          className={styles.menuItem}
          role="menuitem"
          onClick={() => { handleClose(); onEdit(); }}
        >
          <Pencil size={16} />
          {t("edit_info", "Rename album")}
        </button>
      </li>
      <li role="none">
        <Link
          to={hasPhotos ? `/albums/${albumId}/edit/cover` : "#"}
          className={classNames(styles.menuItem, !hasPhotos && styles.menuItem_disabled)}
          role="menuitem"
          aria-disabled={!hasPhotos}
          onClick={!hasPhotos ? (e) => e.preventDefault() : handleClose}
        >
          <Star size={16} />
          {t("edit_cover", "Set a cover")}
        </Link>
      </li>
      <li role="none">
        <Link
          to={hasPhotos ? `/albums/${albumId}/edit/photos` : "#"}
          className={classNames(styles.menuItem, !hasPhotos && styles.menuItem_disabled)}
          role="menuitem"
          aria-disabled={!hasPhotos}
          onClick={!hasPhotos ? (e) => e.preventDefault() : handleClose}
        >
          <Images size={16} />
          {t("edit_photos", "Delete photos")}
        </Link>
      </li>
      <li role="none">
        <button
          type="button"
          className={classNames(styles.menuItem, styles.menuItem_danger)}
          role="menuitem"
          onClick={() => { handleClose(); onDelete(); }}
        >
          <Trash2 size={16} />
          {t("delete", "Delete album")}
        </button>
      </li>
    </>
  );

  return (
    <div className={styles.menuWrapper}>
      <button
        className={styles.menuBtn}
        onClick={() => setOpen(true)}
        aria-label={t("more_actions", "More actions")}
        aria-expanded={open}
      >
        <MoreVertical size={20} />
      </button>

      {open && isMobile &&
        createPortal(
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: isClosing ? 0 : 1 }}
              transition={{ duration: 0.24, ease: "easeInOut" }}
              className={styles.mobileSheetOverlay}
              onClick={handleClose}
              aria-hidden
            />
            <motion.div
              initial={{ y: "100%", opacity: 0.95 }}
              animate={isClosing ? { y: "100%", opacity: 0.95 } : { y: 0, opacity: 1 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragListener={false}
              dragControls={dragControls}
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 60 || info.velocity.y > 200) handleClose();
              }}
              className={styles.mobileSheet}
              role="dialog"
              aria-modal="true"
              aria-labelledby="album-actions-title"
            >
              <div
                className={styles.mobileSheetHandle}
                onPointerDown={(e) => dragControls.start(e)}
              />
              <div className={styles.mobileSheetHeader}>
                <span id="album-actions-title" className={styles.mobileSheetTitle}>
                  {t("more_actions", "More actions")}
                </span>
                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={handleClose}
                  aria-label={t("close", "Close")}
                >
                  <X size={18} strokeWidth={2} />
                </button>
              </div>
              <div className={styles.mobileSheetDivider} />
              <ul className={styles.mobileMenu} role="menu">
                {items}
              </ul>
            </motion.div>
          </>,
          document.body,
        )}

      {/* Second-level sheet, opened from the mobile sheet's own "Sort by
          date" row above — same overlay/handle/header/divider/row-list
          recipe as the main sheet, just its own two rows (newest/oldest)
          instead of the full actions list. Mobile only, like the main sheet
          itself — desktop's dropdown opens sortAlbumByDate straight from
          AlbumPage's own header button instead (see its .sortMenuWrap),
          never through this menu at all. */}
      {showSortSheet && isMobile &&
        createPortal(
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: "easeInOut" }}
              className={styles.mobileSheetOverlay}
              onClick={() => setShowSortSheet(false)}
              aria-hidden
            />
            <motion.div
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.95 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 60 || info.velocity.y > 200) setShowSortSheet(false);
              }}
              className={styles.mobileSheet}
              role="dialog"
              aria-modal="true"
            >
              <div className={styles.mobileSheetHandle} />
              <div className={styles.mobileSheetHeader}>
                <span className={styles.mobileSheetTitle}>{t("sort_by_date", "Sort by date")}</span>
                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={() => setShowSortSheet(false)}
                  aria-label={t("close", "Close")}
                >
                  <X size={18} strokeWidth={2} />
                </button>
              </div>
              <div className={styles.mobileSheetDivider} />
              <ul className={styles.mobileMenu} role="menu">
                <li role="none">
                  <button
                    type="button"
                    className={styles.menuItem}
                    role="menuitem"
                    onClick={() => { setShowSortSheet(false); onSortByDate("newest"); }}
                  >
                    <CalendarArrowDown size={16} strokeWidth={2} />
                    {t("sort_newest", "Plus récent d'abord")}
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    className={styles.menuItem}
                    role="menuitem"
                    onClick={() => { setShowSortSheet(false); onSortByDate("oldest"); }}
                  >
                    <CalendarArrowUp size={16} strokeWidth={2} />
                    {t("sort_oldest", "Plus ancien d'abord")}
                  </button>
                </li>
              </ul>
            </motion.div>
          </>,
          document.body,
        )}

      {open && !isMobile && (
        <>
          <div className={styles.menuOverlay} onClick={handleClose} />
          <ul className={styles.menu} role="menu">
            {items}
          </ul>
        </>
      )}
    </div>
  );
};

// ─── Photo Thumbnail ─────────────────────────────────────────────────────────

type PhotoThumbProps = {
  photoId: string;
  filename: string | null;
};

const PhotoThumb = ({ photoId, filename }: PhotoThumbProps) => {
  // "large" (not "thumb") — the justified-gallery layout renders rows up to
  // ~480-768px tall at full page width, so a 300px-wide thumb would be
  // upscaled past its real resolution and look blurry; 1600px covers it
  // (same fix as SharedAlbumPage's getSharedAlbum).
  const { data } = trpc.photos.getSignedUrl.useQuery({
    photoId,
    size: "large",
  });

  return data?.url ? (
    <img
      src={data.url}
      alt={filename ?? ""}
      className={styles.photoImg}
      loading="lazy"
      decoding="async"
    />
  ) : (
    <div className={styles.photoPlaceholder} />
  );
};
