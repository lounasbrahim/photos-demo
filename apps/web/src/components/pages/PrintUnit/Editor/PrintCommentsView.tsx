import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { classNames } from "@hubside/ui";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { X, Send, ChevronLeft, ChevronRight, ChevronDown, Heart, MessageCircle } from "lucide-react";
import { trpc } from "@/locales/lib/trpc";
import { useAuthentication } from "@/components/providers";
import type { PhotoLiker } from "@/components/molecules";
import { PrintFrameVisual, TextCardContent, PhotoCarouselStrip, type PhotoCarouselHandle } from "./PrintUnitEditorPage";
import { PanelExpandToggle } from "../../PrintBook/Edit/Sidebar/BookSidebar";
import gridStyles from "./PrintUnitEditorPage.module.css";
import type { EditorItemMeta } from "../hooks/useSessionStorage";
import styles from "./PrintCommentsView.module.css";

// Same shape as BookCommentsView.tsx's own BookCommentEntry (orderComments
// is one shared table for both product types) — pageIndex here holds a
// photoId instead of a book page key. photoId (not printInfoItemId) is the
// stable per-print identifier: printInfoItems get brand-new ids every save
// (PrintInfoRepo.upsertMany deletes+reinserts the whole array), but the
// owner's own editor UI dedupes curatedPhotoIds via a Set, so one photoId
// can never legitimately back two print cards in the same order — safe to
// use as a durable comment target across saves.
export type PrintCommentEntry = {
  id: string;
  authorName: string;
  authorRole: "pro" | "client";
  content: string;
  createdAt: string | Date;
  pageIndex: string | null;
};

export type PrintCommentTarget = {
  photoId: string;
  label: string;
  itemMeta: EditorItemMeta;
  photoWidth: number | null;
  photoHeight: number | null;
  cardRatio: number;
};

type Props = {
  onClose: () => void;
  comments: PrintCommentEntry[] | undefined;
  isLoading: boolean;
  isSubmitting: boolean;
  onSubmit: (photoId: string, content: string, authorName?: string) => void;
  targets: PrintCommentTarget[];
  /** Aggregate favorite counts, keyed by photoId — powers the Likes tab's
   * own count without a per-photo round trip just to show a number (see
   * PrintCommentsPanel's own orders.getFavoriteCounts). The per-photo likers
   * list (who, and whether that's the pro themselves) is fetched directly
   * inside this component instead, only once the Likes tab is actually
   * open — see orderId below. */
  favoriteCounts: Record<string, number> | undefined;
  /** Needed here (not just in PrintCommentsPanel) for this component's own
   * orders.getFavoriteLikers/toggleFavorite calls — the like toggle and its
   * likers list are scoped to whichever target is currently browsed, which
   * only this component tracks. */
  orderId: string;
  /** Present only for a guest session (SharedPrintCommentsPanel) — swaps
   * the like toggle/likers-list queries above to their sharedToggleFavorite
   * ByPhoto/sharedGetFavoriteLikersByPhoto counterparts instead of the
   * owner-only orders.toggleFavorite/getFavoriteLikers ones, same "same
   * view, same shareToken/guestId idiom" as PrintUnitEditorPage's own guest
   * gating. */
  shareToken?: string;
  guestId?: string;
  /** Same guest-name capture as BookCommentsView.tsx's own
   * requireAuthorName/guestName/onGuestNameChange (see guestName.ts) —
   * a guest has no account name to fall back on, unlike the pro. */
  requireAuthorName?: boolean;
  guestName?: string;
  onGuestNameChange?: (name: string) => void;
  widthMm: number;
  heightMm: number;
  isSquare: boolean;
  /** Seeds which print's thread opens browsed to, and which tab
   * (comments/likes) — set from ProjectActivityModal's own "Print N" links
   * when opened from inside the print editor (PrintUnitEditorPage's
   * activityJumpTarget). Read once, at mount, via currentIndex/threadView's
   * own useState initializers below — this component gets a fresh mount
   * every time the dialog opens (see PrintUnitEditorPage's `{showComments
   * && ... && <PrintCommentsPanel/>}`), so there's no separate sync-on-
   * prop-change effect needed. Omitted (defaults to the first target,
   * "comments" tab) for the header's own Comments & Likes button, which
   * has no specific print to jump to. */
  initialPhotoId?: string;
  initialView?: "comments" | "likes";
};

function getInitials(name: string): string {
  return name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const CommentThread = ({ comments }: { comments: PrintCommentEntry[] }) => {
  const { t } = useTranslation(["pro"]);
  if (comments.length === 0) {
    return (
      <p className={styles.emptyHint}>
        {t("project_comments.empty_page", "No comments on this print yet.")}
      </p>
    );
  }
  return (
    <div className={styles.thread}>
      {comments.map((comment) => (
        <div key={comment.id} className={styles.comment}>
          <div
            className={classNames(
              styles.avatar,
              comment.authorRole === "pro" ? styles.avatar_pro : styles.avatar_client,
            )}
          >
            {getInitials(comment.authorName)}
          </div>
          <div className={styles.commentBody}>
            <div className={styles.commentMeta}>
              <span className={styles.commentName}>{comment.authorName}</span>
              <span className={styles.commentDate}>{formatDate(new Date(comment.createdAt))}</span>
            </div>
            <p className={styles.commentText}>{comment.content}</p>
          </div>
        </div>
      ))}
    </div>
  );
};

// Same avatar/row shape as CommentThread above (reusing .thread/.comment/
// .avatar/.commentBody/.commentMeta/.commentName/.commentDate — a like has
// no body text, so .commentText is simply never rendered here), just fed
// from getFavoriteLikers instead of comments. The pro's own row shows
// "You" (not their proName) — the same guestId row a guest's own like
// would use, just distinguished client-side against the current session's
// own userId.
const LikersList = ({
  likers,
  isLoading,
  myUserId,
}: {
  likers: PhotoLiker[] | undefined;
  isLoading: boolean;
  myUserId: string | undefined;
}) => {
  const { t } = useTranslation(["pro", "common"]);
  if (isLoading) {
    return <p className={styles.emptyHint}>{t("pro:project_comments.loading", "Loading…")}</p>;
  }
  if (!likers || likers.length === 0) {
    return (
      <p className={styles.emptyHint}>
        {t("pro:project_comments.no_likes", "No likes on this print yet.")}
      </p>
    );
  }
  return (
    <div className={styles.thread}>
      {likers.map((liker) => {
        const isMe = liker.guestId === myUserId;
        const displayName = isMe ? t("common:you", "You") : liker.guestName || t("pro:project_comments.anonymous_guest", "Guest");
        return (
          <div key={liker.guestId} className={classNames(styles.comment, styles.comment_center)}>
            <div className={classNames(styles.avatar, isMe ? styles.avatar_pro : styles.avatar_client)}>
              {getInitials(displayName)}
            </div>
            <div className={styles.commentBody}>
              <div className={styles.commentMeta}>
                <span className={styles.commentName}>{displayName}</span>
                <span className={styles.commentDate}>{formatDate(new Date(liker.createdAt))}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// This panel is mounted for both the owner (PrintCommentsPanel) and an
// "edit" tier guest (SharedPrintCommentsPanel) — the two signed-url calls
// below mirror the same "call both, enabled branches on shareToken, pick
// the active one" idiom this component's own likers/toggleFavorite queries
// already use, so a guest session resolves photoUrl through the public
// orders.getSharedSignedUrl instead of the protectedProcedure photos.
// getSignedUrl (which a guest has no session to call — this used to be the
// only call made here, so a print's own photo silently never rendered for
// a guest, just an empty frame). No sizing wrapper of its own —
// PhotoCarouselStrip's own photoBox (.textZoomFrame, sized via
// frameStyle/prevFrameStyle/nextFrameStyle) is already the properly-sized,
// position:relative ancestor PrintFrameVisual needs (see its own doc
// comment elsewhere in this codebase); gridStyles.textCard still wraps the
// text-card case since it's what establishes the container-type: inline-size
// TextCardContent's own cqw font sizing depends on, not a sizing role.
const PrintCommentThumb = ({
  target,
  widthMm,
  heightMm,
  isSquare,
  shareToken,
}: {
  target: PrintCommentTarget;
  widthMm: number;
  heightMm: number;
  isSquare: boolean;
  shareToken?: string;
}) => {
  const { data: urlOwner } = trpc.photos.getSignedUrl.useQuery(
    { photoId: target.photoId, size: "medium" },
    { enabled: !shareToken },
  );
  const { data: urlGuest } = trpc.orders.getSharedSignedUrl.useQuery(
    { token: shareToken ?? "", photoId: target.photoId, size: "medium" },
    { enabled: !!shareToken },
  );
  const url = shareToken ? urlGuest : urlOwner;

  if (target.itemMeta.layoutType === "text") {
    return (
      <div className={gridStyles.textCard}>
        <TextCardContent
          text={target.itemMeta.layoutText}
          color={target.itemMeta.layoutColor}
          font={target.itemMeta.layoutTextFont}
          size={target.itemMeta.layoutTextSize}
          bold={target.itemMeta.layoutTextBold}
          italic={target.itemMeta.layoutTextItalic}
        />
      </div>
    );
  }
  return (
    <PrintFrameVisual
      itemMeta={target.itemMeta}
      photoUrl={url?.url ?? null}
      naturalWidth={target.photoWidth}
      naturalHeight={target.photoHeight}
      cardRatio={target.cardRatio}
      widthMm={widthMm}
      heightMm={heightMm}
      isSquare={isSquare}
    />
  );
};

/** Print-order equivalent of BookCommentsView — same visual language
 * (avatar/comment bubbles, general bucket, per-target thread + compose
 * input scoped to whichever print is currently browsed) and the same
 * underlying orderComments/pageIndex mechanism, but deliberately simpler
 * navigation: a plain prev/next pair instead of BookCommentsView's own
 * pointer-capture drag scrubber + virtualized spread browser — a print
 * order realistically has a handful of prints, not the 60+ pages a book
 * can have, so that machinery buys nothing here. */
export const PrintCommentsView = ({
  onClose,
  comments,
  isLoading,
  isSubmitting,
  onSubmit,
  targets,
  favoriteCounts,
  orderId,
  shareToken,
  guestId,
  requireAuthorName,
  guestName,
  onGuestNameChange,
  widthMm,
  heightMm,
  isSquare,
  initialPhotoId,
  initialView,
}: Props) => {
  const { t } = useTranslation(["pro", "print", "common"]);
  const utils = trpc.useUtils();
  const { user } = useAuthentication();
  // Same 900px breakpoint as BookCommentsView.tsx's own isMobile — a
  // distinct concern from PrintUnitEditorPage's own 1023px one (the
  // desktop rail's own collapse breakpoint): this is specifically "does
  // the aside need to become a draggable bottom sheet".
  const isMobile = useMedia("(max-width: 900px)");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<"all" | "withComments">("all");
  const [currentIndex, setCurrentIndex] = useState(() => {
    if (!initialPhotoId) return 0;
    const i = targets.findIndex((target) => target.photoId === initialPhotoId);
    return i >= 0 ? i : 0;
  });
  // Which thread the aside currently shows for the browsed target — swaps
  // in place rather than opening a separate panel, so switching back to
  // Comments after checking Likes doesn't lose your spot in the carousel.
  // initialView (set) skips the "did this target start with any likes"
  // effect just below entirely, on its very first run — see that effect's
  // own dependency comment for why a plain useState initializer here isn't
  // enough on its own to survive it.
  const [threadView, setThreadView] = useState<"comments" | "likes">(initialView ?? "comments");
  const skipNextThreadViewAutoSelectRef = useRef(!!initialView);
  // Mobile-only expand of the aside — same "own independent toggle, own
  // ResizeObserver'd collapsed-peek height, own drag gesture" recipe as
  // BookCommentsView.tsx's own isAsideExpanded/asideCollapsedY/
  // asideDragControls (copied rather than shared, no generic primitive for
  // this exists in the codebase yet — see that file's own doc comments for
  // the full reasoning behind each piece).
  const [isAsideExpanded, setIsAsideExpanded] = useState(false);
  const [asideNode, setAsideNode] = useState<HTMLDivElement | null>(null);
  const [asideCollapsedY, setAsideCollapsedY] = useState(0);
  // Gates the spring transition below (see .aside/its shadow motion.div) —
  // stays false through the sync measurement that follows, so that very
  // first correction from the default 0 to the real collapsed offset
  // applies instantly instead of animating (which read as "opens
  // expanded, then springs down to collapsed"). A plain useEffect (fires
  // after paint, not before like the layout effect above) is what flips
  // it, so only genuine later toggles/drags animate.
  const [hasMeasuredCollapsedY, setHasMeasuredCollapsedY] = useState(false);
  const asideDragControls = useDragControls();
  useLayoutEffect(() => {
    if (!isMobile || !asideNode) return;
    // Measured synchronously here too, not left to the observer's own
    // first callback alone — that one lands a frame late, so the aside
    // would otherwise paint at y:0 (fully expanded) for a frame first and
    // visibly spring down to the collapsed peek right after opening.
    setAsideCollapsedY(Math.round(asideNode.getBoundingClientRect().height * 0.55));
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setAsideCollapsedY(Math.round(entry.contentRect.height * 0.55));
    });
    observer.observe(asideNode);
    return () => observer.disconnect();
  }, [isMobile, asideNode]);
  useEffect(() => {
    if (asideCollapsedY > 0) setHasMeasuredCollapsedY(true);
  }, [asideCollapsedY]);
  const asideSpringTransition = hasMeasuredCollapsedY
    ? { type: "spring" as const, damping: 32, stiffness: 340, mass: 0.85 }
    : { duration: 0 };
  // PhotoCarouselStrip's own imperative handle — same "windowed 3-panel
  // strip that slides as one unit, then commits" carousel already used for
  // PrintUnitEditorPage's own live zoom preview, reused as-is here rather
  // than a second, differently-animated implementation (see its own doc
  // comment in PrintUnitEditorPage.tsx for why it's a real sliding strip,
  // not an AnimatePresence fade/slide). The prev/next nav buttons below
  // trigger the exact same slide-then-commit animation a drag/swipe on the
  // strip itself does.
  const carouselRef = useRef<PhotoCarouselHandle | null>(null);
  const goToPrev = () => carouselRef.current?.triggerPrev();
  const goToNext = () => carouselRef.current?.triggerNext();

  // Measures .thumbWrap's own available box so the carousel strip's own
  // viewportWidth/viewportHeight (and each panel's fitted frameStyle) match
  // the actual space available here — same ResizeObserver + fitFrame recipe
  // already used for this exact problem elsewhere in this codebase
  // (PrintUnitEditorPage's own PrintPreviewOverlay, SharedPrintPhotoViewerPage).
  const [thumbWrapEl, setThumbWrapEl] = useState<HTMLDivElement | null>(null);
  const [availSize, setAvailSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!thumbWrapEl) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setAvailSize({ width: rect.width, height: rect.height });
    });
    observer.observe(thumbWrapEl);
    return () => observer.disconnect();
  }, [thumbWrapEl]);

  // PhotoCarouselStrip's own .textZoomCarouselPanel (PrintUnitEditorPage.
  // module.css) has a top-only padding-top:12px, no matching bottom padding
  // — centered (align-items:center) inside that asymmetric box, a frame
  // sized to fill the panel's *full* height overflows past the bottom edge
  // by half the padding and gets clipped there (the bug: the border's
  // bottom edge rendering thinner than the other three, since part of it
  // was cut off, not actually a different width). Subtracting the same
  // 12px here first keeps the fitted frame's height within the panel's own
  // effective content box, so centering never needs to overflow it.
  const CAROUSEL_PANEL_PADDING_TOP = 12;
  const fitFrame = (ratio: number): CSSProperties => {
    const availHeight = Math.max(0, availSize.height - CAROUSEL_PANEL_PADDING_TOP);
    let width = availSize.width;
    let height = width / ratio;
    if (height > availHeight) {
      height = availHeight;
      width = height * ratio;
    }
    return width > 0 && height > 0 ? { width, height } : { visibility: "hidden" };
  };

  const commentsByTarget = useMemo(() => {
    const map = new Map<string, PrintCommentEntry[]>();
    for (const comment of comments ?? []) {
      const key = comment.pageIndex ?? "__general";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(comment);
    }
    return map;
  }, [comments]);

  // Now "has feedback" in general, not just comments — a print a guest only
  // liked (never commented on) is just as worth surfacing as one they
  // commented on, so the toggle/filter below considers both.
  const hasFeedback = (photoId: string) =>
    (commentsByTarget.get(photoId)?.length ?? 0) > 0 || (favoriteCounts?.[photoId] ?? 0) > 0;
  const hasAnyComments = targets.some((target) => hasFeedback(target.photoId));
  const generalComments = commentsByTarget.get("__general") ?? [];
  const visibleTargets = filter === "withComments" ? targets.filter((target) => hasFeedback(target.photoId)) : targets;
  const clampedIndex = Math.min(currentIndex, Math.max(0, visibleTargets.length - 1));
  const currentTarget = visibleTargets[clampedIndex];
  // PhotoCarouselStrip's own windowed neighbours — null at either edge (no
  // button/drag-commit that direction, same "no button at either end"
  // convention used everywhere else in this codebase for prev/next).
  const prevTarget = clampedIndex > 0 ? visibleTargets[clampedIndex - 1] : null;
  const nextTarget = clampedIndex < visibleTargets.length - 1 ? visibleTargets[clampedIndex + 1] : null;

  // Drag-scrubber, same "distance along the track ⇒ index" recipe as
  // BookCommentsView's own identical one — unlike that one, no
  // scroll-viewport/scroll-spy roundtrip to reconcile against here (this
  // carousel is index-driven, not scroll-position-driven), so committing
  // just sets currentIndex directly, no pendingIndex hold-until-confirmed
  // step needed.
  const trackRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);

  const indexFromClientX = useCallback(
    (clientX: number): number | null => {
      const track = trackRef.current;
      if (!track || visibleTargets.length <= 1) return null;
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return Math.round(ratio * (visibleTargets.length - 1));
    },
    [visibleTargets.length],
  );

  const commitAndStop = useCallback(
    (clientX?: number) => {
      if (dragPointerIdRef.current == null) return;
      const finalIndex = clientX != null ? indexFromClientX(clientX) : dragIndex;
      if (finalIndex != null) setCurrentIndex(finalIndex);
      const track = trackRef.current;
      if (track?.hasPointerCapture(dragPointerIdRef.current)) {
        track.releasePointerCapture(dragPointerIdRef.current);
      }
      dragPointerIdRef.current = null;
      setDragIndex(null);
      setIsDragging(false);
    },
    [indexFromClientX, dragIndex],
  );

  const cancelDrag = useCallback(() => {
    if (dragPointerIdRef.current == null) return;
    const track = trackRef.current;
    if (track?.hasPointerCapture(dragPointerIdRef.current)) {
      track.releasePointerCapture(dragPointerIdRef.current);
    }
    dragPointerIdRef.current = null;
    setDragIndex(null);
    setIsDragging(false);
  }, []);

  const handleTrackPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragPointerIdRef.current = e.pointerId;
      setIsDragging(true);
      setDragIndex(indexFromClientX(e.clientX));
    },
    [indexFromClientX],
  );

  const handleTrackPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragPointerIdRef.current !== e.pointerId) return;
      setDragIndex(indexFromClientX(e.clientX));
    },
    [indexFromClientX],
  );

  const handleTrackPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragPointerIdRef.current !== e.pointerId) return;
      commitAndStop(e.clientX);
    },
    [commitAndStop],
  );

  const handleTrackPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragPointerIdRef.current !== e.pointerId) return;
      cancelDrag();
    },
    [cancelDrag],
  );

  // Same window-level fallback PageScrubber/BookCommentsView rely on —
  // pointer capture is supposed to guarantee this element gets the
  // matching pointerup no matter where the pointer ends up, but not if the
  // window itself loses focus first.
  useEffect(() => {
    if (!isDragging) return;
    const onWindowPointerUp = (e: PointerEvent) => commitAndStop(e.clientX);
    window.addEventListener("pointerup", onWindowPointerUp);
    window.addEventListener("pointercancel", cancelDrag);
    window.addEventListener("blur", cancelDrag);
    document.addEventListener("visibilitychange", cancelDrag);
    return () => {
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", cancelDrag);
      window.removeEventListener("blur", cancelDrag);
      document.removeEventListener("visibilitychange", cancelDrag);
    };
  }, [isDragging, commitAndStop, cancelDrag]);

  // While dragging, the thumb previews the pointer's own live position — the
  // committed clampedIndex (and the actual print underneath) doesn't move
  // until release, see commitAndStop above.
  const displayIndex = isDragging && dragIndex != null ? dragIndex : clampedIndex;
  const scrubberRatio = visibleTargets.length > 1 ? displayIndex / (visibleTargets.length - 1) : 0;

  // Re-picks the default tab whenever the browsed target itself changes —
  // comments win whenever there are any (even alongside likes), likes only
  // default when a print has likes but no comments at all. Deliberately
  // keyed on photoId alone (not commentsByTarget/favoriteCounts) — those
  // change on every new comment/like on the *current* target too, and
  // re-running this on that would yank the pro back to Comments mid-browse
  // of the Likes tab just because a new like landed.
  useEffect(() => {
    if (!currentTarget) return;
    // initialView's own explicit choice wins on this component's very
    // first run (a plain useState initializer alone isn't enough — this
    // effect still fires once right after mount regardless, and would
    // otherwise immediately overwrite it with whatever this heuristic
    // picks instead).
    if (skipNextThreadViewAutoSelectRef.current) {
      skipNextThreadViewAutoSelectRef.current = false;
      return;
    }
    const hasComments = (commentsByTarget.get(currentTarget.photoId)?.length ?? 0) > 0;
    const hasLikes = (favoriteCounts?.[currentTarget.photoId] ?? 0) > 0;
    setThreadView(hasComments || !hasLikes ? "comments" : "likes");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTarget?.photoId]);

  const trimmedGuestName = (guestName ?? "").trim();
  const canSubmit = !requireAuthorName || trimmedGuestName.length > 0;
  // "Has this guest saved a name" — separate from guestName itself (live,
  // onGuestNameChange fires on every keystroke all the way up to
  // SharedPrintCommentsPanel's own state), since gating the name field's
  // visibility directly on trimmedGuestName used to make the field vanish
  // the instant a first character was typed (trimmedGuestName went from
  // "" to non-empty mid-type), reading as "only the first letter gets
  // typed" since the input unmounted, losing focus, right after. Seeded
  // once from whatever was already saved when the dialog opened, then
  // flipped true on an actual successful Send (not on every keystroke) —
  // same "name-once, then reuse silently" idiom PhotoCommentsPanel's own
  // savedName already uses.
  const [hasSavedName, setHasSavedName] = useState(() => trimmedGuestName.length > 0);

  const handleSend = () => {
    if (!currentTarget) return;
    const content = (drafts[currentTarget.photoId] ?? "").trim();
    if (!content || isSubmitting || !canSubmit) return;
    if (requireAuthorName && !hasSavedName) setHasSavedName(true);
    onSubmit(currentTarget.photoId, content, requireAuthorName ? trimmedGuestName : undefined);
    setDrafts((prev) => ({ ...prev, [currentTarget.photoId]: "" }));
  };

  // Only fetched once the Likes tab is actually open (enabled below) — the
  // aggregate favoriteCounts prop already covers every tab's own count
  // badge, this is just the "who" behind whichever one is currently open.
  // Both queries/mutations below are always called (hooks can't be
  // conditional), just enabled/inert for whichever of shareToken/owner
  // this session isn't — see shareCanComment's own doc in
  // PrintUnitEditorPage.tsx for why a guest reaches this component at all.
  const { data: likersOwner, isLoading: likersLoadingOwner } = trpc.orders.getFavoriteLikers.useQuery(
    { orderId, photoId: currentTarget?.photoId ?? "" },
    { enabled: !shareToken && threadView === "likes" && !!currentTarget, refetchInterval: 20000 },
  );
  const { data: likersGuest, isLoading: likersLoadingGuest } = trpc.orders.sharedGetFavoriteLikersByPhoto.useQuery(
    { token: shareToken ?? "", photoId: currentTarget?.photoId ?? "" },
    { enabled: !!shareToken && threadView === "likes" && !!currentTarget, refetchInterval: 20000 },
  );
  const likers = shareToken ? likersGuest : likersOwner;
  const likersLoading = shareToken ? likersLoadingGuest : likersLoadingOwner;
  const isLikedByMe = shareToken
    ? !!guestId && (likers ?? []).some((liker) => liker.guestId === guestId)
    : !!user && (likers ?? []).some((liker) => liker.guestId === user.id);

  const toggleFavoriteOwner = trpc.orders.toggleFavorite.useMutation({
    onSuccess: () => {
      if (currentTarget) utils.orders.getFavoriteLikers.invalidate({ orderId, photoId: currentTarget.photoId });
      utils.orders.getFavoriteCounts.invalidate({ orderId });
    },
  });
  const toggleFavoriteGuest = trpc.orders.sharedToggleFavoriteByPhoto.useMutation({
    onSuccess: () => {
      if (currentTarget) {
        utils.orders.sharedGetFavoriteLikersByPhoto.invalidate({ token: shareToken ?? "", photoId: currentTarget.photoId });
      }
      utils.orders.sharedGetFavoriteCounts.invalidate({ token: shareToken ?? "" });
    },
  });
  const toggleFavorite = shareToken ? toggleFavoriteGuest : toggleFavoriteOwner;

  // Always rendered inline inside .asideHeader now — that component's own
  // @media(max-width:900px) override switches its layout from
  // flex/space-between (desktop: tabs pushed to the right, the only other
  // child there) to a 3-column grid (mobile: label / tabs / actions, tabs
  // centered in their own column regardless of the other two's width).
  const threadTabsEl = currentTarget && (
    <div className={styles.threadTabs}>
      <button
        type="button"
        className={classNames(styles.threadTab, threadView === "comments" && styles.threadTab_active)}
        onClick={() => setThreadView("comments")}
      >
        <MessageCircle
          size={14}
          className={styles.commentIcon}
          fill={threadView === "comments" ? "currentColor" : "none"}
        />
        {/* Desktop only — mobile's own version of this row is already tight
            on width (see .asideHeader's own 3-column grid at
            max-width:900px), so it stays icon+count-only there. */}
        {!isMobile && t("pro:project_comments.tab_comments", "Comments")}
        {(commentsByTarget.get(currentTarget.photoId)?.length ?? 0) > 0 && (
          <span className={styles.threadTabBadge}>
            {commentsByTarget.get(currentTarget.photoId)?.length ?? 0}
          </span>
        )}
      </button>
      <button
        type="button"
        className={classNames(styles.threadTab, threadView === "likes" && styles.threadTab_active)}
        onClick={() => setThreadView("likes")}
      >
        <Heart
          size={14}
          className={styles.heartIcon}
          fill={threadView === "likes" ? "currentColor" : "none"}
        />
        {!isMobile && t("pro:project_comments.tab_likes", "Likes")}
        {(favoriteCounts?.[currentTarget.photoId] ?? 0) > 0 && (
          <span className={styles.threadTabBadge}>{favoriteCounts?.[currentTarget.photoId] ?? 0}</span>
        )}
      </button>
    </div>
  );

  // Shared between the mobile printArea copy and the desktop scrubberRow
  // copy — same single-definition recipe as BookCommentsView's own
  // identical hideUncommentedToggle.
  const hideUncommentedToggle = hasAnyComments && (
    <div className={styles.toggleSwitch}>
      <button
        type="button"
        role="switch"
        aria-checked={filter === "withComments"}
        className={styles.wtoggle}
        data-checked={filter === "withComments"}
        onClick={() => setFilter((f) => (f === "withComments" ? "all" : "withComments"))}
      >
        <span className={styles.wtoggleKnob} />
      </button>
      <span
        className={styles.toggleLabel}
        onClick={() => setFilter((f) => (f === "withComments" ? "all" : "withComments"))}
      >
        {t("pro:project_comments.hide_uncommented_prints", "Hide prints without comments or likes")}
      </span>
    </div>
  );

  return (
    <div
      className={styles.view}
      role="dialog"
      aria-modal="true"
    >
      {generalComments.length > 0 && (
          <div className={styles.generalBar}>
            <h3 className={styles.paneLabel}>{t("pro:project_comments.general", "General")}</h3>
            <CommentThread comments={generalComments} />
          </div>
        )}

        {isLoading ? (
          <p className={styles.emptyHint}>{t("pro:project_comments.loading", "Loading…")}</p>
        ) : targets.length === 0 ? (
          <p className={styles.emptyHint}>
            {t("print:editor.no_photos_yet", "No prints yet.")}
          </p>
        ) : visibleTargets.length === 0 ? (
          <p className={styles.emptyHint}>
            {t("pro:project_comments.no_commented_prints", "No prints have comments or likes yet.")}
          </p>
        ) : (
          <div className={styles.body}>
            <div className={styles.printArea}>
              {/* Desktop moves this into the scrubberRow below instead
                  (see hideUncommentedToggle's own doc comment) — kept here
                  for mobile only, which has no scrubber (its own carousel
                  is swipe-driven, not drag-scrubbed). */}
              {isMobile && hideUncommentedToggle}

              <div className={styles.thumbWrap} ref={setThumbWrapEl}>
                {currentTarget && availSize.width > 0 && availSize.height > 0 && (
                  <PhotoCarouselStrip
                    // Remounts fresh (x reset to 0) once a commit actually
                    // lands — see PhotoCarouselStrip's own doc comment for
                    // why that's exactly the reset a commit needs, with no
                    // manual bookkeeping.
                    key={currentTarget.photoId}
                    ref={carouselRef}
                    viewportWidth={availSize.width}
                    viewportHeight={availSize.height}
                    frameStyle={fitFrame(currentTarget.cardRatio)}
                    prevFrameStyle={prevTarget ? fitFrame(prevTarget.cardRatio) : {}}
                    nextFrameStyle={nextTarget ? fitFrame(nextTarget.cardRatio) : {}}
                    label={null}
                    prevContent={
                      prevTarget && (
                        <PrintCommentThumb target={prevTarget} widthMm={widthMm} heightMm={heightMm} isSquare={isSquare} shareToken={shareToken} />
                      )
                    }
                    currentContent={
                      <PrintCommentThumb target={currentTarget} widthMm={widthMm} heightMm={heightMm} isSquare={isSquare} shareToken={shareToken} />
                    }
                    nextContent={
                      nextTarget && (
                        <PrintCommentThumb target={nextTarget} widthMm={widthMm} heightMm={heightMm} isSquare={isSquare} shareToken={shareToken} />
                      )
                    }
                    onCommitPrev={prevTarget ? () => setCurrentIndex((i) => Math.max(0, i - 1)) : null}
                    onCommitNext={nextTarget ? () => setCurrentIndex((i) => Math.min(visibleTargets.length - 1, i + 1)) : null}
                  />
                )}
              </div>

              {/* Desktop-only floating prev/next, vertically centered over
                  the whole print area — same exact recipe as
                  BookCommentsView's own identical navControls. Mobile
                  keeps just its own inline arrows+label row below (its
                  carousel is swipe-driven already; a second floating pair
                  here would be redundant clutter on top of that). */}
              {!isMobile && visibleTargets.length > 1 && (
                <div className={styles.navControls}>
                  <button
                    type="button"
                    className={styles.navControlBtn}
                    onClick={goToPrev}
                    disabled={clampedIndex === 0}
                    aria-label={t("print:crop.prev_photo", "Previous photo")}
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <button
                    type="button"
                    className={styles.navControlBtn}
                    onClick={goToNext}
                    disabled={clampedIndex === visibleTargets.length - 1}
                    aria-label={t("print:crop.next_photo", "Next photo")}
                  >
                    <ChevronRight size={22} />
                  </button>
                </div>
              )}

              {/* Mobile: the existing swipe-driven carousel already has its
                  own gesture, so this stays a simple arrows+label row, not
                  the drag-scrubber (that one's desktop-only, right below).
                  Desktop: BookCommentsView's own exact scrubberRow —
                  label, drag-track, and (moved here from the now-removed
                  top header) the "Hide prints..." toggle, all in one
                  bottom row instead of a separate arrows row. */}
              {isMobile && visibleTargets.length > 1 && (
                <div className={styles.navRow}>
                  <button
                    type="button"
                    className={styles.navBtn}
                    onClick={goToPrev}
                    disabled={clampedIndex === 0}
                    aria-label={t("print:crop.prev_photo", "Previous photo")}
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <span className={styles.navLabel}>
                    {clampedIndex + 1} / {visibleTargets.length}
                  </span>
                  <button
                    type="button"
                    className={styles.navBtn}
                    onClick={goToNext}
                    disabled={clampedIndex === visibleTargets.length - 1}
                    aria-label={t("print:crop.next_photo", "Next photo")}
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>
              )}

              {!isMobile && visibleTargets.length > 1 ? (
                <div className={styles.scrubberRow}>
                  <span className={styles.scrubberLabel}>
                    {displayIndex + 1} / {visibleTargets.length}
                  </span>
                  <div
                    ref={trackRef}
                    className={classNames(styles.scrubberTrack, isDragging && styles.scrubberTrack_dragging)}
                    onPointerDown={handleTrackPointerDown}
                    onPointerMove={handleTrackPointerMove}
                    onPointerUp={handleTrackPointerUp}
                    onPointerCancel={handleTrackPointerCancel}
                    role="slider"
                    aria-valuemin={0}
                    aria-valuemax={Math.max(0, visibleTargets.length - 1)}
                    aria-valuenow={displayIndex}
                  >
                    <div className={styles.scrubberFill} style={{ width: `${scrubberRatio * 100}%` }} />
                    <div
                      className={classNames(styles.scrubberThumb, isDragging && styles.scrubberThumb_dragging)}
                      style={{ left: `${scrubberRatio * 100}%` }}
                    />
                  </div>
                  {hideUncommentedToggle}
                </div>
              ) : (
                // No scrubber needed for a single visible print, but the
                // toggle itself must stay reachable regardless — otherwise
                // turning it on to filter down to exactly one commented
                // print hides the only control that could turn it back off.
                !isMobile && hasAnyComments && (
                  <div className={styles.scrubberRow}>{hideUncommentedToggle}</div>
                )
              )}
            </div>

            {currentTarget && (
              <motion.aside
                ref={(node) => setAsideNode(node as HTMLDivElement | null)}
                className={classNames(styles.aside, isMobile && isAsideExpanded && styles.aside_expanded)}
                animate={{ y: isMobile && !isAsideExpanded ? asideCollapsedY : 0 }}
                transition={asideSpringTransition}
                drag={isMobile ? "y" : false}
                dragListener={false}
                dragControls={asideDragControls}
                dragConstraints={{ top: 0, bottom: asideCollapsedY }}
                dragElastic={0.15}
                onDragEnd={(_, info) => {
                  if (info.offset.y < -60 || info.velocity.y < -300) setIsAsideExpanded(true);
                  else if (info.offset.y > 60 || info.velocity.y > 300) setIsAsideExpanded(false);
                }}
              >
                {isMobile && (
                  <div className={styles.grabHandleRow} onPointerDown={(e) => asideDragControls.start(e)}>
                    <span className={styles.grabHandle} aria-hidden />
                  </div>
                )}

                <AnimatePresence initial={false}>
                  {isMobile && !isAsideExpanded && (
                    <PanelExpandToggle key="expand-toggle" onExpand={() => setIsAsideExpanded(true)} />
                  )}
                </AnimatePresence>

                <div className={styles.asideHeader}>
                  <h3 className={classNames(styles.paneLabel, styles.asideLabel)}>{currentTarget.label}</h3>
                  {/* Mobile only — desktop closes via the outer editor
                      header's own back button instead (that header swaps
                      to a minimal "Comments & likes" bar while this is
                      open, see PrintUnitEditorPage.tsx), so a second close
                      button here would be redundant. Removing it on desktop
                      also leaves .asideHeader with just two children
                      (label, tabs) there, which is what pushes
                      .threadTabs flush against the right edge via this
                      element's own flex/space-between — see
                      .asideHeader's own doc comment. Same recipe as
                      BookCommentsView's own identical asideHeader. */}
                  {threadTabsEl}
                  {isMobile && (
                    <div className={styles.asideHeaderActions}>
                      {isAsideExpanded && (
                        <button
                          type="button"
                          className={styles.closeBtn}
                          onClick={() => setIsAsideExpanded(false)}
                          aria-label={t("pro:project_comments.collapse", "Collapse comments")}
                        >
                          <ChevronDown size={17} />
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.closeBtn}
                        onClick={onClose}
                        aria-label={t("common:close", "Close")}
                      >
                        <X size={17} />
                      </button>
                    </div>
                  )}
                </div>

                <div className={styles.asideThread}>
                  {threadView === "comments" ? (
                    <CommentThread comments={commentsByTarget.get(currentTarget.photoId) ?? []} />
                  ) : (
                    <LikersList likers={likers} isLoading={likersLoading} myUserId={user?.id} />
                  )}
                </div>

                <motion.div
                  animate={{ y: isMobile && !isAsideExpanded ? -asideCollapsedY : 0 }}
                  transition={asideSpringTransition}
                  style={{ position: "relative", zIndex: 10, flex: "none" }}
                >
                  <div 
                    style={{ 
                      position: "absolute", 
                      top: 0, bottom: "-100vh", left: "-16px", right: "-16px", 
                      backgroundColor: "var(--gb-surface)", 
                      zIndex: -1 
                    }} 
                  />
                  {threadView === "comments" ? (
                    <>
                      {requireAuthorName && !hasSavedName && (
                        <div className={styles.field}>
                          <span className={styles.fieldLabel}>{t("pro:project_comments.your_name", "Your name")}</span>
                          <input
                            type="text"
                            className={styles.input}
                            placeholder={t("pro:project_comments.your_name_placeholder", "ex: Amine")}
                            value={guestName ?? ""}
                            onChange={(e) => onGuestNameChange?.(e.target.value)}
                          />
                        </div>
                      )}
                      <div className={styles.inputRow}>
                        <input
                          type="text"
                          className={styles.commentInput}
                          placeholder={t("pro:project_comments.placeholder", "Write a comment…")}
                          value={drafts[currentTarget.photoId] ?? ""}
                          onChange={(e) =>
                            setDrafts((prev) => ({ ...prev, [currentTarget.photoId]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSend();
                          }}
                        />
                        <button
                          type="button"
                          className={styles.sendBtn}
                          onClick={handleSend}
                          disabled={!(drafts[currentTarget.photoId] ?? "").trim() || isSubmitting || !canSubmit}
                          aria-label={t("pro:project_comments.send", "Send")}
                        >
                          <Send size={16} strokeWidth={2.5} />
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className={styles.inputRow}>
                    {/* The pro's own like toggle — reuses the exact same
                        orderPhotoFavorites toggle guests use on the shared
                        print page, just authenticated (see
                        OrdersService.toggleFavoriteAsPro's own doc
                        comment). */}
                    <button
                      type="button"
                      className={classNames(styles.likeToggleBtn, isLikedByMe && styles.likeToggleBtn_active)}
                      onClick={() => {
                        if (shareToken) {
                          toggleFavoriteGuest.mutate({
                            token: shareToken,
                            photoId: currentTarget.photoId,
                            guestId: guestId ?? "",
                            guestName: trimmedGuestName || undefined,
                          });
                        } else {
                          toggleFavoriteOwner.mutate({ orderId, photoId: currentTarget.photoId });
                        }
                      }}
                      disabled={toggleFavorite.isPending}
                    >
                      <Heart
                        size={16}
                        strokeWidth={2.5}
                        fill={isLikedByMe ? "currentColor" : "none"}
                        className={styles.heartIcon}
                      />
                      {isLikedByMe ? t("pro:project_comments.liked", "Liked") : t("pro:project_comments.like", "Like")}
                    </button>
                  </div>
                )}
                </motion.div>
              </motion.aside>
            )}
          </div>
        )}
    </div>
  );
};
