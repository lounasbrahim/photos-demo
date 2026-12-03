import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, AnimatePresence } from "framer-motion";
import { classNames } from "@hubside/ui";
import { Check, ChevronDown, Cloud, FolderOpen, Images, LogIn, Plus, Upload, X } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";
import { EmptyPage, ConfirmDeleteModal } from "@/components/molecules";
import { Illustrations, Toast } from "@/components/atoms";
import { useUploadContext, useAuthentication } from "@/components/providers";
import styles from "./PhotoSelectionModal.module.css";

type Photo = {
  id: string;
  filename: string | null;
  filesize?: number | null;
  contentHash?: string | null;
  createdAt?: string | Date;
};

const isUploadedToday = (photo: Photo): boolean => {
  if (!photo.createdAt) return false;
  const uploaded = new Date(photo.createdAt);
  const now = new Date();
  return (
    uploaded.getFullYear() === now.getFullYear() &&
    uploaded.getMonth() === now.getMonth() &&
    uploaded.getDate() === now.getDate()
  );
};

type ModalTab = "upload" | "all" | "album" | "google";

// Same slide-by-direction pattern as MainLayout's mobile nav-section
// transition (itself ported from BookSidebar's "Choose a cover" sub-panels)
// — switching tabs on mobile (My photos/My Albums/Google Photos) now slides
// the same way as the rest of the app instead of snapping instantly.
const tabSlideVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction > 0 ? "100%" : "-100%" }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction > 0 ? "-100%" : "100%" }),
};
const TAB_SLIDE_TRANSITION = { duration: 0.22, ease: "easeInOut" as const };

// The modal's own `selected` Set is shared, single state — clicking any one
// photo re-renders PhotoSelectionModal and, without this, every cell in
// every tab's grid (potentially 50-500+ photos), not just the one whose own
// `selected` boolean actually flipped. `onClick` is deliberately excluded
// from the comparison below: it's a fresh `() => togglePhoto(photo.id)`
// closure every render, but functionally identical across renders for a
// given photo — comparing it would defeat the memo entirely.
const photoSelectCellPropsEqual = (
  prev: { photo: Photo; selected: boolean },
  next: { photo: Photo; selected: boolean },
) => prev.photo === next.photo && prev.selected === next.selected;

const PhotoSelectCell = memo(({
  photo,
  selected,
  onClick,
}: {
  photo: Photo;
  selected: boolean;
  onClick: () => void;
}) => {
  const { data: signedUrl } = trpc.photos.getSignedUrl.useQuery({ photoId: photo.id, size: "thumb" });

  return (
    <button
      type="button"
      className={styles.cell}
      onClick={onClick}
      aria-pressed={selected}
    >
      {signedUrl?.url && (
        <img src={signedUrl.url} alt="" className={styles.cellImg} draggable={false} loading="lazy" decoding="async" />
      )}
      <span className={selected ? styles.cellCheck_on : styles.cellCheck}>
        {selected && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}, photoSelectCellPropsEqual);

type Album = { id: string; title: string; coverPhotoId: string | null };

const AlbumAccordionItem = ({
  album,
  photoIds,
  expanded,
  selectionState,
  selected,
  onToggleExpand,
  onToggleAlbum,
  onTogglePhoto,
}: {
  album: Album;
  photoIds: string[];
  expanded: boolean;
  selectionState: "all" | "some" | "none";
  selected: Set<string>;
  onToggleExpand: () => void;
  onToggleAlbum: () => void;
  onTogglePhoto: (id: string) => void;
}) => {
  const { t } = useTranslation(["common", "print"]);
  const { data: signedUrl } = trpc.photos.getSignedUrl.useQuery(
    { photoId: album.coverPhotoId!, size: "thumb" },
    { enabled: !!album.coverPhotoId },
  );
  const selectedCount = photoIds.filter((id) => selected.has(id)).length;

  return (
    <div className={styles.albumCard}>
      <button type="button" className={styles.albumCardHeader} onClick={onToggleExpand}>
        <div
          className={styles.albumCardCover}
          style={signedUrl?.url ? { backgroundImage: `url(${signedUrl.url})` } : undefined}
        >
          {!signedUrl?.url && <FolderOpen size={16} />}
        </div>
        <div className={styles.albumCardMeta}>
          <span className={styles.albumCardTitle}>{album.title || t("untitled", "Untitled")}</span>
          <span className={styles.albumCardCount}>
            {selectedCount > 0
              ? t("book_sidebar.tabPanels.photos.n_of_total_photos", "{{selected}}/{{total}} photos selected", { selected: selectedCount, total: photoIds.length })
              : t("book_sidebar.tabPanels.photos.n_photos", "{{count}} photos", { count: photoIds.length })}
          </span>
        </div>
        {selectedCount > 0 && (
          <span className={styles.albumCardBadge}>{selectedCount}</span>
        )}
        <ChevronDown
          size={18}
          className={expanded ? styles.albumChevron_open : styles.albumChevron}
        />
      </button>
      {expanded && (
        <div className={styles.albumCardBody}>
          {photoIds.length > 0 && (
            <div className={styles.groupHeader}>
              <span />
              <button type="button" className={styles.selectAllBtn} onClick={onToggleAlbum}>
                {selectionState !== "none"
                  ? t("book_sidebar.tabPanels.photos.deselect_all_n", "Deselect all ({{count}})", { count: selectedCount })
                  : t("book_sidebar.tabPanels.photos.select_all_n", "Select all ({{count}})", { count: photoIds.length })}
              </button>
            </div>
          )}
          <div className={styles.grid}>
            {photoIds.map((id) => (
              <PhotoSelectCell
                key={id}
                photo={{ id, filename: null }}
                selected={selected.has(id)}
                onClick={() => onTogglePhoto(id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

type Props = {
  onConfirm: (photoIds: string[]) => void;
  onSkip: () => void;
  /** Called immediately when photo(s) already in the pool get unchecked —
   * removal takes effect right away, unlike new selections which stay
   * staged until "Add photos" is clicked. Always batched into one call
   * (even for a single photo) so a bulk deselect can't lose earlier
   * removals to a stale-state race from firing this multiple times in a row. */
  onRemove?: (photoIds: string[]) => void;
  initialSelectedIds?: string[];
  /**
   * Set when opened from a share-link session (no login). The tabs render
   * the same as for a logged-in owner, but "My photos"/"My Albums" need an
   * actual account to browse — a guest has none, so those show a "Connect"
   * prompt (→ /login) instead of querying `photos.*`/`albums.*` (which
   * would 401 anyway, being `protectedProcedure`). Uploading a brand-new
   * photo doesn't need an account though: that still works via the
   * token-scoped `books.sharedGetUploadUrl`/`sharedConfirmUpload`
   * endpoints (or `orders.*`'s own mirror — see shareKind below), surfaced
   * in the "My photos" tab regardless of login state.
   */
  shareToken?: string;
  /** Which router's shared-upload trio (sharedGetUploadUrl/
   * sharedConfirmUpload/getSharedSignedUrl) shareToken above resolves
   * against — a book draft share vs a print order share use separate,
   * identically-shaped endpoints (same reasoning as every other
   * client/server duplicate pair in this codebase: each product type owns
   * its own share/permission row). Ignored when shareToken is unset.
   * Defaults to "book" — the original, only caller before order shares
   * gained the same capability. */
  shareKind?: "book" | "order";
  /**
   * The project/order's own dedicated album (see ProService.
   * createProjectForClient — one album per client project). When set for a
   * pro user, this scopes the whole modal to that project instead of the
   * pro's entire shared photo library: "My photos" only shows photos
   * already in this album (not every other client's uploads), "My Albums"
   * is hidden entirely (browsing someone else's album would defeat the
   * point), and anything imported here is added to this album immediately
   * so it stays in scope the next time this modal opens for the same
   * project. Customers have no "project" concept, so this has no effect
   * for them even if passed.
   */
  albumId?: string;
};

// Same reasoning as photoSelectCellPropsEqual above — onClick excluded on
// purpose.
const guestPhotoCellPropsEqual = (
  prev: { token: string; photoId: string; selected: boolean; shareKind: "book" | "order" },
  next: { token: string; photoId: string; selected: boolean; shareKind: "book" | "order" },
) =>
  prev.token === next.token &&
  prev.photoId === next.photoId &&
  prev.selected === next.selected &&
  prev.shareKind === next.shareKind;

const GuestPhotoCell = memo(({
  token,
  photoId,
  selected,
  shareKind,
  onClick,
}: {
  token: string;
  photoId: string;
  selected: boolean;
  shareKind: "book" | "order";
  onClick: () => void;
}) => {
  const { data: bookUrl } = trpc.books.getSharedSignedUrl.useQuery(
    { token, photoId, size: "thumb" },
    { enabled: shareKind === "book" },
  );
  const { data: orderUrl } = trpc.orders.getSharedSignedUrl.useQuery(
    { token, photoId, size: "thumb" },
    { enabled: shareKind === "order" },
  );
  const signedUrl = shareKind === "order" ? orderUrl : bookUrl;

  return (
    <button
      type="button"
      className={styles.cell}
      onClick={onClick}
      aria-pressed={selected}
    >
      {signedUrl?.url && (
        <img src={signedUrl.url} alt="" className={styles.cellImg} draggable={false} loading="lazy" decoding="async" />
      )}
      <span className={selected ? styles.cellCheck_on : styles.cellCheck}>
        {selected && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}, guestPhotoCellPropsEqual);

export const PhotoSelectionModal = ({ onConfirm, onSkip, onRemove, initialSelectedIds, shareToken, shareKind = "book", albumId }: Props) => {
  const { t } = useTranslation(["common", "print"]);
  const navigate = useNavigate();
  const { isPro } = useAuthentication();
  const isMobile = useMedia("(max-width: 767px)");
  // See the `albumId` prop doc — a pro working a specific client project
  // gets the whole modal scoped to that project's own album instead of
  // their entire shared library.
  const isProjectScoped = isPro && !!albumId;
  // A guest's primary (and only functional) action is uploading their own
  // photo — "My photos" is just a connect prompt for them, so it's not a
  // useful landing tab the way it is for a logged-in owner.
  const [tab, setTab] = useState<ModalTab>(shareToken ? "upload" : "all");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialSelectedIds));
  const initialSelectedSet = useMemo(() => new Set(initialSelectedIds ?? []), [initialSelectedIds]);
  // Unchecking a photo that's already committed (in initialSelectedSet, so
  // onRemove would fire — see togglePhoto/toggleGroup/toggleIds below)
  // stages the ids here instead of clearing them from `selected` right
  // away, so a confirm modal can gate the actual removal. Unchecking a
  // merely-*staged* pick (this session's own new selection, not yet
  // applied) skips this entirely — nothing's actually been removed yet.
  const [pendingRemoveIds, setPendingRemoveIds] = useState<string[] | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importCount, setImportCount] = useState({ done: 0, total: 0 });
  const [expandedAlbumIds, setExpandedAlbumIds] = useState<Set<string>>(new Set());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  // dragenter/dragleave also fire when crossing over child elements, so a
  // plain boolean flickers — a depth counter only clears on the true exit.
  const dragDepthRef = useRef(0);

  const utils = trpc.useUtils();
  const { onUploadStart, onUploadProgress, onUploadFinish } = useUploadContext();
  const getUploadUrl = trpc.photos.getUploadUrl.useMutation();
  const confirmUpload = trpc.photos.confirmUpload.useMutation();
  // Both routers' shared-upload pairs are declared unconditionally (hooks
  // can't branch) — importFiles below picks which `mutateAsync` to actually
  // call based on shareKind. Identically shaped either way (see
  // OrdersService.getSharedUploadUrl/confirmSharedUpload's own doc
  // comments — deliberate mirrors of the books.service.ts originals).
  const getSharedBookUploadUrl = trpc.books.sharedGetUploadUrl.useMutation();
  const confirmSharedBookUpload = trpc.books.sharedConfirmUpload.useMutation();
  const getSharedOrderUploadUrl = trpc.orders.sharedGetUploadUrl.useMutation();
  const confirmSharedOrderUpload = trpc.orders.sharedConfirmUpload.useMutation();
  const addPhotoToProjectAlbum = trpc.albums.addPhoto.useMutation();
  // A guest never gets the owner's library/albums (privacy boundary — see
  // the `shareToken` doc above) — track what *this session* uploaded
  // instead, to render its own grid.
  const [guestUploadedIds, setGuestUploadedIds] = useState<string[]>([]);
  // photos.list is already sorted newest-first by the server (by creationTime).
  // Not needed at all when project-scoped — "My photos" reads from
  // projectAlbum below instead.
  const { data: photos } = trpc.photos.list.useQuery(undefined, {
    enabled: !shareToken && !isProjectScoped,
  });
  // "My Albums" is hidden entirely when project-scoped (see the `albumId`
  // prop doc), so there's nothing to browse across every album for.
  const { data: albums } = trpc.albums.list.useQuery(undefined, {
    enabled: !shareToken && !isProjectScoped,
  });
  const albumDetailQueries = trpc.useQueries((t) =>
    (albums ?? []).map((a) => t.albums.getById({ id: a.id })),
  );
  // The project's own album — this becomes the sole source for "My photos"
  // when project-scoped, instead of the pro's whole library.
  const { data: projectAlbum } = trpc.albums.getById.useQuery(
    { id: albumId! },
    { enabled: isProjectScoped },
  );

  // Backfill: a project's existing selection may predate this album-scoping
  // (or otherwise include photos picked before they were ever added to the
  // album) — without this, those photos would stay selected/counted but
  // become invisible in "My photos" the moment it's scoped, since only
  // album members render there. Runs once the album data loads; idempotent
  // (already-present ids are skipped), so a re-run on a later re-open is
  // harmless.
  useEffect(() => {
    if (!isProjectScoped || !projectAlbum) return;
    const albumPhotoIds = new Set(projectAlbum.albumPhotos.map((ap) => ap.photoId));
    const missing = (initialSelectedIds ?? []).filter((id) => !albumPhotoIds.has(id));
    if (missing.length === 0) return;
    Promise.all(
      missing.map((photoId) =>
        addPhotoToProjectAlbum.mutateAsync({ albumId: albumId!, photoId }),
      ),
    )
      .then(() => utils.albums.getById.invalidate({ id: albumId! }))
      .catch(() => {});
    // Only re-run when the album itself changes — initialSelectedIds is a
    // mount-time prop, not something this should chase on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isProjectScoped, projectAlbum, albumId]);

  // "My photos" tab: no album grouping — a flat, most-recent-first grid,
  // with only today's uploads pulled into their own titled group up top.
  // Photos are collapsed to a single entry only when their *content hash*
  // matches (an exact byte-for-byte match, computed server-side at upload
  // time) — filename+size alone isn't safe, since two genuinely different
  // photos (e.g. screenshots) can share both. Photos with no hash (legacy
  // uploads from before this existed) are never merged with anything,
  // since we can't verify they're actually the same file.
  const { todayPhotos, otherPhotos } = useMemo(() => {
    const sourcePhotos: Photo[] = isProjectScoped
      ? (projectAlbum?.albumPhotos ?? []).map((ap) => ap.photo)
      : (photos ?? []);
    const seenHashes = new Set<string>();
    const deduped = sourcePhotos.filter((p) => {
      if (!p.contentHash) return true;
      if (seenHashes.has(p.contentHash)) return false;
      seenHashes.add(p.contentHash);
      return true;
    });
    const today: Photo[] = [];
    const other: Photo[] = [];
    deduped.forEach((p) => (isUploadedToday(p) ? today.push(p) : other.push(p)));
    return { todayPhotos: today, otherPhotos: other };
  }, [photos, projectAlbum, isProjectScoped]);

  const togglePhoto = (id: string) => {
    if (selected.has(id) && initialSelectedSet.has(id)) {
      // Already committed — confirm before actually clearing it (see
      // confirmPendingRemove) rather than removing right away.
      setPendingRemoveIds([id]);
      return;
    }
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (groupPhotos: Photo[]) => {
    const ids = groupPhotos.map((p) => p.id);
    // Any selected → the button reads "Deselect all", so clicking clears
    // the whole group; only an empty selection turns it into "Select all".
    const willDeselect = ids.some((id) => selected.has(id));
    if (willDeselect) {
      // Merely-staged picks (not yet committed) clear immediately —
      // nothing to confirm there; only the committed subset stages for
      // confirmation (see confirmPendingRemove).
      const stagedIds = ids.filter((id) => selected.has(id) && !initialSelectedSet.has(id));
      const committedIds = ids.filter((id) => selected.has(id) && initialSelectedSet.has(id));
      if (stagedIds.length > 0) {
        setSelected((prev) => {
          const next = new Set(prev);
          stagedIds.forEach((id) => next.delete(id));
          return next;
        });
      }
      if (committedIds.length > 0) setPendingRemoveIds(committedIds);
    } else {
      setSelected((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });
    }
  };

  const albumPhotoIds = (albumIndex: number): string[] =>
    (albumDetailQueries[albumIndex]?.data?.albumPhotos ?? []).map((ap) => ap.photo.id);

  const selectionStateFor = (ids: string[]): "all" | "some" | "none" => {
    if (ids.length === 0) return "none";
    const count = ids.filter((id) => selected.has(id)).length;
    if (count === 0) return "none";
    return count === ids.length ? "all" : "some";
  };

  const toggleIds = (ids: string[]) => {
    // Any selected → the button reads "Deselect all", so clicking clears
    // the whole group; only an empty selection turns it into "Select all".
    const willDeselect = selectionStateFor(ids) !== "none";
    if (willDeselect) {
      // Merely-staged picks (not yet committed) clear immediately —
      // nothing to confirm there; only the committed subset stages for
      // confirmation (see confirmPendingRemove).
      const stagedIds = ids.filter((id) => selected.has(id) && !initialSelectedSet.has(id));
      const committedIds = ids.filter((id) => selected.has(id) && initialSelectedSet.has(id));
      if (stagedIds.length > 0) {
        setSelected((prev) => {
          const next = new Set(prev);
          stagedIds.forEach((id) => next.delete(id));
          return next;
        });
      }
      if (committedIds.length > 0) setPendingRemoveIds(committedIds);
    } else {
      setSelected((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });
    }
  };

  const albumSelectionState = (albumIndex: number): "all" | "some" | "none" =>
    selectionStateFor(albumPhotoIds(albumIndex));

  const toggleAlbum = (albumIndex: number) => toggleIds(albumPhotoIds(albumIndex));

  // Actually clears the staged ids and fires onRemove once the confirm
  // modal is accepted — see togglePhoto/toggleGroup/toggleIds above, which
  // only ever stage already-committed ids here, never merely-staged ones.
  const confirmPendingRemove = () => {
    if (!pendingRemoveIds) return;
    setSelected((prev) => {
      const next = new Set(prev);
      pendingRemoveIds.forEach((id) => next.delete(id));
      return next;
    });
    onRemove?.(pendingRemoveIds);
    setPendingRemoveIds(null);
  };

  // Photos not in any of the user's albums, grouped under a synthetic
  // "No Album" entry so they're still reachable from the "By Album" tab.
  const noAlbumPhotoIds = useMemo(() => {
    const inAnyAlbum = new Set<string>();
    albumDetailQueries.forEach((q) => {
      (q.data?.albumPhotos ?? []).forEach((ap) => inAnyAlbum.add(ap.photo.id));
    });
    return (photos ?? []).filter((p) => !inAnyAlbum.has(p.id)).map((p) => p.id);
  }, [photos, albumDetailQueries]);

  const noAlbum: Album = {
    id: "no-album",
    title: t("book_sidebar.tabPanels.photos.no_album", "No Album"),
    coverPhotoId: noAlbumPhotoIds[0] ?? null,
  };

  const groupSelectLabel = (groupPhotos: Photo[]) => {
    const selectedCount = groupPhotos.filter((p) => selected.has(p.id)).length;
    return selectedCount > 0
      ? t("book_sidebar.tabPanels.photos.deselect_all_n", "Deselect all ({{count}})", { count: selectedCount })
      : t("book_sidebar.tabPanels.photos.select_all_n", "Select all ({{count}})", { count: groupPhotos.length });
  };

  const toggleExpandAlbum = (albumId: string) => {
    setExpandedAlbumIds((prev) => {
      const next = new Set(prev);
      if (next.has(albumId)) next.delete(albumId);
      else next.add(albumId);
      return next;
    });
  };

  // Uploads happen inline in this modal — new photos show up under "Today"
  // right away instead of opening a separate modal. Duplicate detection
  // happens server-side, by content hash, in confirmUpload — every file
  // gets uploaded and only found to be a duplicate (or not) once the
  // server has actually seen its bytes. This replaced a client-side
  // filename+size pre-filter that had false positives (two genuinely
  // different photos, e.g. screenshots, can share both).
  const importFiles = async (files: File[]) => {
    const images = files.filter((f) => f.type === "image/png" || f.type === "image/jpeg");
    if (!images.length || isImporting) return;

    setIsImporting(true);
    setImportCount({ done: 0, total: images.length });
    onUploadStart();

    const codes: number[] = [];
    let duplicateCount = 0;
    const newGuestIds: string[] = [];
    // A content-hash duplicate resolves to an existing photo's id — if
    // that photo is already in this project's album (e.g. the same file
    // gets re-uploaded, or two files in this same batch happen to match),
    // addPhoto would insert a second album_photos row for it, since that
    // isn't actually deduped at the DB level. Track membership locally and
    // skip the call once a photo's already in.
    const albumPhotoIds = new Set(
      (projectAlbum?.albumPhotos ?? []).map((ap) => ap.photoId),
    );

    for (const file of images) {
      try {
        onUploadProgress(file, { state: "UPLOADING", progress: 0 });

        const { photoId, uploadUrl } = shareToken
          ? await (shareKind === "order" ? getSharedOrderUploadUrl : getSharedBookUploadUrl).mutateAsync({
              token: shareToken,
              filename: file.name,
              mimeType: file.type,
            })
          : await getUploadUrl.mutateAsync({
              filename: file.name,
              mimeType: file.type,
            });

        await fetch(uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type },
        });

        onUploadProgress(file, { state: "UPLOADING", progress: 100 });
        const result = shareToken
          ? await (shareKind === "order" ? confirmSharedOrderUpload : confirmSharedBookUpload).mutateAsync({ token: shareToken, photoId })
          : await confirmUpload.mutateAsync({ photoId });
        if (result.duplicate) duplicateCount += 1;
        if (shareToken && result.photo?.id) newGuestIds.push(result.photo.id);
        // Keep the project's album as the actual source of truth for what's
        // "in this project" — importing here is meant to add to it, not
        // just to the pro's general library, so the next time this modal
        // (or the album view itself) opens for this project, this photo is
        // already right there. `result.photo.id` (not the pre-upload
        // `photoId`) since a content-hash duplicate resolves to the
        // pre-existing photo's id instead.
        if (isProjectScoped && result.photo?.id && !albumPhotoIds.has(result.photo.id)) {
          albumPhotoIds.add(result.photo.id);
          await addPhotoToProjectAlbum.mutateAsync({ albumId: albumId!, photoId: result.photo.id });
        }

        onUploadProgress(file, { state: "FINISHED", progress: 100, code: 201 });
        codes.push(201);
      } catch (err) {
        console.error("Upload failed:", file.name, err);
        onUploadProgress(file, { state: "FINISHED", progress: 0, code: 500 });
        codes.push(500);
      }
      setImportCount((prev) => ({ ...prev, done: prev.done + 1 }));
    }

    onUploadFinish(codes);
    setIsImporting(false);

    if (duplicateCount > 0) {
      setToastMessage(
        duplicateCount === 1
          ? t("book_sidebar.tabPanels.photos.duplicate_skipped_one", "This photo has already been imported.")
          : t(
              "book_sidebar.tabPanels.photos.duplicate_skipped_n",
              "{{count}} photos have already been imported.",
              { count: duplicateCount },
            ),
      );
    }

    if (shareToken) {
      // Uploaded photos are pre-selected — a guest uploading their own
      // photo expects it included, not a second "now pick it" step. Not
      // persisted into the book/order itself until "Save" is clicked. The
      // server does record that these IDs came through this share's upload
      // flow, so its per-photo URL endpoint can authorize them safely. No
      // project query needs invalidating here; the sidebar uses local state + its own
      // per-photo signed-URL fetch (GuestPhotoCell), independent of
      // `photosById`.
      if (newGuestIds.length > 0) {
        setGuestUploadedIds((prev) => [...prev, ...newGuestIds]);
        setSelected((prev) => new Set([...prev, ...newGuestIds]));
      }
    } else if (isProjectScoped) {
      // "My photos" reads from this album when project-scoped, not
      // photos.list — refetch it so the newly-added photo(s) show up.
      utils.albums.getById.invalidate({ id: albumId! });
    } else {
      // New photos will show up under "Today" once this refetch resolves.
      utils.photos.list.invalidate();
    }
  };

  const handleImportFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    importFiles(Array.from(e.target.files ?? []));
    if (e.target) e.target.value = "";
  };

  // Lets a file be dropped anywhere on the modal, not just onto the
  // "Import more photos" tile — mirrors it as a full-surface drop zone.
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

  const handleDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    importFiles(Array.from(e.dataTransfer.files ?? []));
  };

  const dropZoneOverlay = isDraggingOver && (
    <div className={styles.dropOverlay}>
      <span className={classNames(styles.dropCorner, styles.dropCorner_tl)} />
      <span className={classNames(styles.dropCorner, styles.dropCorner_tr)} />
      <span className={classNames(styles.dropCorner, styles.dropCorner_bl)} />
      <span className={classNames(styles.dropCorner, styles.dropCorner_br)} />
      <p className={styles.dropText}>
        {t("book_sidebar.tabPanels.photos.drop_anywhere", "Drop photos anywhere")}
      </p>
    </div>
  );

  // Selected count per tab — "My photos" and "By Album" both cover the same
  // underlying library (just grouped differently), so a photo picked from
  // either one counts the same; Google Photos has nothing to select yet.
  // For a guest, "My photos"/"My Albums" are connect-only (nothing of
  // theirs to select there), so only "Upload" carries a count.
  const tabs: { id: ModalTab; label: string; icon: React.ReactNode; count: number }[] = [
    ...(shareToken
      ? [{
          id: "upload" as ModalTab,
          label: t("book_sidebar.tabPanels.photos.upload_tab", "Upload"),
          icon: <Upload size={18} />,
          count: selected.size,
        }]
      : []),
    { id: "all", label: t("book_sidebar.tabPanels.photos.all_photos", "My photos"), icon: <Images size={18} />, count: shareToken ? 0 : selected.size },
    // Hidden when project-scoped — browsing every other album (see the
    // `albumId` prop doc) would show photos unrelated to this project,
    // which is exactly what scoping is meant to avoid.
    ...(isProjectScoped
      ? []
      : [{ id: "album" as ModalTab, label: t("book_sidebar.tabPanels.photos.by_album", "My Albums"), icon: <FolderOpen size={18} />, count: shareToken ? 0 : selected.size }]),
    { id: "google", label: t("book_sidebar.tabPanels.photos.google_photos", "Google Photos"), icon: <Cloud size={18} />, count: 0 },
  ];

  // Direction for the mobile slide transition below — forward (1) when the
  // new tab sits later in the tab bar than the previous one, backward (-1)
  // otherwise. Computed during render (not an effect) so the very
  // transition this tick plays already has the right direction — same
  // render-phase-update approach as MainLayout's nav-section slide.
  const prevTabRef = useRef(tab);
  const tabDirectionRef = useRef(1);
  if (prevTabRef.current !== tab) {
    const prevIndex = tabs.findIndex((tabItem) => tabItem.id === prevTabRef.current);
    const currIndex = tabs.findIndex((tabItem) => tabItem.id === tab);
    tabDirectionRef.current = currIndex > prevIndex ? 1 : -1;
    prevTabRef.current = tab;
  }

  const tabButtons = (
    <>
      {tabs.map((tabItem) => (
        <button
          key={tabItem.id}
          type="button"
          className={classNames(styles.tabBtn, tab === tabItem.id && styles.tabBtn_active)}
          onClick={() => setTab(tabItem.id)}
        >
          <span className={styles.tabIconWrap}>
            {tabItem.icon}
            {tabItem.count > 0 && <span className={styles.tabBadge}>{tabItem.count}</span>}
          </span>
          <span>{tabItem.label}</span>
        </button>
      ))}
    </>
  );

  const importTile = (
    <>
      <button
        type="button"
        className={styles.importTile}
        onClick={() => fileInputRef.current?.click()}
        disabled={isImporting}
      >
        <span className={styles.importTilePlus}>
          <Plus size={14} strokeWidth={2.5} />
        </span>
        <span>
          {isImporting
            ? t("book_sidebar.tabPanels.photos.importing", "Importing {{done}}/{{total}}…", importCount)
            : t("book_sidebar.tabPanels.photos.import_more", "Import more photos")}
        </span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        hidden
        onChange={handleImportFileChange}
      />
    </>
  );

  // A share-link guest has no account, so "My photos"/"My Albums" have
  // nothing of theirs to show — this sends them to log in instead of
  // querying protectedProcedure endpoints that would just 401. `redirect`
  // brings them straight back to this same share page afterward.
  const handleConnect = () => {
    const redirect = `${window.location.pathname}${window.location.search}`;
    navigate(`/login?redirect=${encodeURIComponent(redirect)}`);
  };

  const connectPrompt = (
    <EmptyPage
      title={t("book_sidebar.tabPanels.photos.connect_required_title", "Connect to see your photos")}
      illustration={Illustrations.PhotosEmpty}
    >
      <p className={styles.hint}>
        {t(
          "book_sidebar.tabPanels.photos.connect_required_hint",
          "Log in to browse your own photo library and albums.",
        )}
      </p>
      <button type="button" className={styles.confirmBtn} style={{ marginTop: 15 }} onClick={handleConnect}>
        <LogIn size={14} strokeWidth={2.5} style={{ marginRight: 6 }} />
        {t("book_sidebar.tabPanels.photos.connect_button", "Connect")}
      </button>
    </EmptyPage>
  );

  const content = (
    <>
      {tab === "upload" && shareToken && (
        <div className={styles.group}>
          <div className={styles.grid}>
            {importTile}
            {guestUploadedIds.map((photoId) => (
              <GuestPhotoCell
                key={photoId}
                token={shareToken}
                photoId={photoId}
                selected={selected.has(photoId)}
                shareKind={shareKind}
                onClick={() => togglePhoto(photoId)}
              />
            ))}
          </div>
        </div>
      )}

      {tab === "all" &&
        (shareToken ? (
          connectPrompt
        ) : (
        <>
          <div className={styles.group}>
            <div className={styles.groupHeader}>
              <p className={styles.groupLabel}>
                {t("book_sidebar.tabPanels.photos.today", "Today")}
              </p>
              {todayPhotos.length > 0 && (
                <button type="button" className={styles.selectAllBtn} onClick={() => toggleGroup(todayPhotos)}>
                  {groupSelectLabel(todayPhotos)}
                </button>
              )}
            </div>
            <div className={styles.grid}>
              {importTile}
              {todayPhotos.map((photo) => (
                <PhotoSelectCell
                  key={photo.id}
                  photo={photo}
                  selected={selected.has(photo.id)}
                  onClick={() => togglePhoto(photo.id)}
                />
              ))}
            </div>
          </div>
          {otherPhotos.length > 0 && (
              <div className={styles.group}>
                <div className={styles.groupHeader}>
                  <p className={styles.groupLabel}>
                    {t("book_sidebar.tabPanels.photos.previously_imported", "Previously imported")}
                  </p>
                  <button type="button" className={styles.selectAllBtn} onClick={() => toggleGroup(otherPhotos)}>
                    {groupSelectLabel(otherPhotos)}
                  </button>
                </div>
                <div className={styles.grid}>
                  {otherPhotos.map((photo) => (
                    <PhotoSelectCell
                      key={photo.id}
                      photo={photo}
                      selected={selected.has(photo.id)}
                      onClick={() => togglePhoto(photo.id)}
                    />
                  ))}
                </div>
              </div>
          )}
        </>
        ))}

      {tab === "album" &&
        (shareToken ? (
          connectPrompt
        ) : (albums ?? []).length === 0 && noAlbumPhotoIds.length === 0 ? (
          <EmptyPage
            title={t("book_sidebar.tabPanels.photos.no_albums", "No albums yet")}
            illustration={Illustrations.PhotosEmpty}
          />
        ) : (
          <div className={styles.albumAccordion}>
            {(albums ?? []).map((a, i) => (
              <AlbumAccordionItem
                key={a.id}
                album={a}
                photoIds={albumPhotoIds(i)}
                expanded={expandedAlbumIds.has(a.id)}
                selectionState={albumSelectionState(i)}
                selected={selected}
                onToggleExpand={() => toggleExpandAlbum(a.id)}
                onToggleAlbum={() => toggleAlbum(i)}
                onTogglePhoto={togglePhoto}
              />
            ))}
            {noAlbumPhotoIds.length > 0 && (
              <AlbumAccordionItem
                key={noAlbum.id}
                album={noAlbum}
                photoIds={noAlbumPhotoIds}
                expanded={expandedAlbumIds.has(noAlbum.id)}
                selectionState={selectionStateFor(noAlbumPhotoIds)}
                selected={selected}
                onToggleExpand={() => toggleExpandAlbum(noAlbum.id)}
                onToggleAlbum={() => toggleIds(noAlbumPhotoIds)}
                onTogglePhoto={togglePhoto}
              />
            )}
          </div>
        ))}

      {tab === "google" && (
        <EmptyPage
          title={t("book_sidebar.tabPanels.photos.google_coming_soon", "Coming soon")}
          illustration={Illustrations.PhotosEmpty}
        >
          <p className={styles.hint}>
            {t(
              "book_sidebar.tabPanels.photos.google_coming_soon_hint",
              "Importing photos from Google Photos isn't available yet.",
            )}
          </p>
        </EmptyPage>
      )}
    </>
  );

  const footer = (
    <div className={styles.footer}>
      {selected.size > 0 ? (
        <button
          type="button"
          className={styles.confirmBtn}
          onClick={() => onConfirm(Array.from(selected))}
        >
          {t("print:book_photo_selection.validate_n", "Validate ({{count}})", { count: selected.size })}
        </button>
      ) : (
        <button type="button" className={styles.skipBtn} onClick={onSkip}>
          {t("common:cancel", "Cancel")}
        </button>
      )}
    </div>
  );

  const removeConfirmModal = pendingRemoveIds && (
    <ConfirmDeleteModal
      title={
        pendingRemoveIds.length === 1
          ? t("book_sidebar.tabPanels.photos.remove_one_title", "Remove this photo?")
          : t(
              "book_sidebar.tabPanels.photos.remove_n_title",
              "Remove {{count}} photos?",
              { count: pendingRemoveIds.length },
            )
      }
      description={
        pendingRemoveIds.length === 1
          ? t(
              "book_sidebar.tabPanels.photos.remove_one_desc",
              "This removes it from your selection. You can add it back anytime from here.",
            )
          : t(
              "book_sidebar.tabPanels.photos.remove_n_desc",
              "This removes them from your selection. You can add them back anytime from here.",
            )
      }
      confirmLabel={t("common:remove", "Remove")}
      onConfirm={confirmPendingRemove}
      onClose={() => setPendingRemoveIds(null)}
    />
  );

  if (isMobile) {
    return createPortal(
      <motion.div
        className={styles.mobileRoot}
        role="dialog"
        aria-modal="true"
        initial={{ y: "100%", opacity: 0.95 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: "100%", opacity: 0.95 }}
        transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className={styles.mobileHeader}>
          <h2 className={styles.title}>{t("print:book_photo_selection.title", "Choose your photos")}</h2>
          <button type="button" className={styles.closeBtn} onClick={onSkip} aria-label={t("common:close", "Close")}>
            <X size={18} />
          </button>
        </div>
        <div className={styles.mobileBody}>
          {/* No `mode="wait"` — the exiting and entering tabs need to be
              mounted and animating at the same time (each absolutely
              positioned via .mobileBodyPage, see the CSS) so one slides
              out while the other slides in, instead of a visible gap. */}
          <AnimatePresence initial={false} custom={tabDirectionRef.current}>
            <motion.div
              key={tab}
              custom={tabDirectionRef.current}
              variants={tabSlideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={TAB_SLIDE_TRANSITION}
              className={styles.mobileBodyPage}
            >
              {content}
            </motion.div>
          </AnimatePresence>
        </div>
        <div className={styles.mobileTabs}>{tabButtons}</div>
        {footer}
        {dropZoneOverlay}
        <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
        {removeConfirmModal}
      </motion.div>,
      document.body,
    );
  }

  return createPortal(
    <div className={styles.backdrop}>
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>
            {t("print:book_photo_selection.title", "Choose your photos")}
          </h2>
          <button type="button" className={styles.closeBtn} onClick={onSkip} aria-label={t("common:close", "Close")}>
            <X size={18} />
          </button>
        </div>

        <div className={styles.layout}>
          <div className={styles.sidebar}>{tabButtons}</div>
          <div className={styles.body}>{content}</div>
        </div>
        {dropZoneOverlay}

        {footer}
      </div>
      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
      {removeConfirmModal}
    </div>,
    document.body,
  );
};
