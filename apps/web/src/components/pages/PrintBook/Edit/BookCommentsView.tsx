import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { classNames } from "@hubside/ui";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { X, Send, ChevronLeft, ChevronRight, ChevronDown, Heart, MessageCircle } from "lucide-react";

import { trpc } from "@/locales/lib/trpc";
import { useAuthentication } from "@/components/providers";
import { useBookContext, useBookData } from "./Context";
import { BookPage, BookPageContextProvider } from "./Page/BookPage";
import { Spread, getSpreadPageRefs } from "./Layout/Spreads";
import { CoverSpreadCanvas } from "./Layout/CoverSpreadCanvas";
import { PanelExpandToggle } from "./Sidebar/BookSidebar";
import styles from "./BookCommentsView.module.css";

// Matches the CSS's slideOutRight/slideOutDown animation-duration — the
// view stays mounted this long after isOpen flips to false so its exit
// animation actually gets to play before it's removed from the DOM.
const CLOSE_ANIMATION_MS = 220;

// How many slides on each side of the current one render real content —
// see the virtualization comment at the render site.
const RENDER_WINDOW = 2;

export type BookCommentEntry = {
  id: string;
  authorName: string;
  authorRole: "pro" | "client";
  content: string;
  createdAt: string | Date;
  // Stringified target key ("frontCover", "backCover", "spread-0", …) —
  // null for general/whole-project comments predating this per-page
  // feature.
  pageIndex: string | null;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  comments: BookCommentEntry[] | undefined;
  isLoading: boolean;
  isSubmitting: boolean;
  onSubmit: (targetKey: string, content: string, authorName?: string) => void;
  /** Shared/guest view only — prompts for & remembers a name locally
   * (see guestName.ts) instead of assuming the pro's own profile name,
   * which the server fills in for the authenticated path. */
  requireAuthorName?: boolean;
  guestName?: string;
  onGuestNameChange?: (name: string) => void;
  /** Set by PrintBookView when this view is opened from a book Activity
   * feed row's own "Page N"/"the front cover" link (ProjectActivityModal's
   * onOpenPage, action "comments"/"likes") — a `Target.key` (see this
   * file's own Target type) to browse straight to instead of wherever this
   * view was last left. This component never unmounts (isOpen only toggles
   * its animated visibility), so a plain useState initializer can't pick
   * this up on a second/third jump — see the dedicated effect below
   * instead. */
  initialTargetKey?: string;
  /** Paired with initialTargetKey — which tab (Comments/Likes) to land on,
   * same "Page N" click that seeded initialTargetKey. Undefined for a plain
   * open (no jump), which falls back to the usual per-target auto-select
   * heuristic instead (see the threadView effect below). */
  initialView?: "comments" | "likes";
  /** Like counts per Target.key, for the Likes tab's own count badge — the
   * BOOK counterpart of PrintCommentsView's own favoriteCounts prop.
   * Fetched by BookCommentsPanel/SharedBookCommentsPanel (own trpc wiring),
   * same split as comments (comments/isLoading/isSubmitting/onSubmit props
   * above); everything else Likes-tab-specific (likers list, the toggle
   * itself) this component fetches/calls directly — see the queries below
   * — since unlike comments those only ever need whichever target is
   * currently browsed, not the whole order's history up front. */
  favoriteCounts?: Record<string, number>;
  /** Shared/guest view only — same client-generated anonymous id every
   * other guest-facing "like" in this codebase uses (apps/web's
   * guestId.ts), needed here to know *this* browser's own like state and
   * to attribute a new one. The pro's own session instead uses their own
   * authenticated userId (useAuthentication() below), same as
   * PrintCommentsView. */
  guestId?: string;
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

// A comment target is a single cover, a combined back+spine+front cover
// (when the product prints both — see hasCombinedCover below, same check
// Spreads.tsx's own SpreadsList uses to decide between CoverSpread and two
// separate FrontCover/BackCover slides), or a spread (the two facing
// pages a reader actually sees together — see Spreads.tsx's own Spread/
// getSpreadPageRefs). One thread per spread/cover, not per side: a
// comment made while looking at a spread is about whichever page(s) are
// actually showing, same as how a client would point at an open book, not
// at "the left half" specifically.
type Target =
  | { kind: "cover"; pageIndex: "frontCover" | "backCover"; key: string; label: string }
  | { kind: "combinedCover"; key: string; label: string }
  | { kind: "spread"; spreadIndex: number; key: string; label: string };

const CommentThread = ({ comments }: { comments: BookCommentEntry[] }) => {
  const { t } = useTranslation(["pro"]);
  if (comments.length === 0) {
    return (
      <p className={styles.emptyHint}>
        {t("project_comments.empty_page", "No comments on this page yet.")}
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

type PageLiker = { guestId: string; guestName: string | null; createdAt: string | Date };

/** Likes tab body — mirrors PrintCommentsView's own identical LikersList
 * (same table/toggle shape, orderFavorites instead of orderPhotoFavorites,
 * see that table's own doc comment). */
const LikersList = ({
  likers,
  isLoading,
  myId,
}: {
  likers: PageLiker[] | undefined;
  isLoading: boolean;
  myId: string | undefined;
}) => {
  const { t } = useTranslation(["pro", "common"]);
  if (isLoading) {
    return <p className={styles.emptyHint}>{t("pro:project_comments.loading", "Loading…")}</p>;
  }
  if (!likers || likers.length === 0) {
    return (
      <p className={styles.emptyHint}>
        {t("pro:project_comments.no_likes", "No likes on this page yet.")}
      </p>
    );
  }
  return (
    <div className={styles.thread}>
      {likers.map((liker) => {
        const isMe = liker.guestId === myId;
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

/** Full-view replacement for the old book-wide BookCommentsPanel/
 * SharedCommentsPanel thread. Presentation mirrors the "Défilement"
 * preview mode (Spreads.tsx's own SpreadsList) as closely as this
 * different use case allows: one big two-page spread at a time — same
 * Spread component the real editor/preview renders, so sizing and layout
 * match exactly — in a plain horizontal-scroll viewport (no CSS
 * scroll-snap, same free-scroll-plus-deliberate-navigation as the real
 * preview), with a comment thread for whichever spread is currently in
 * view living in a fixed aside on the right (stacked below on narrow
 * widths) instead of traveling with each spread. */
export const BookCommentsView = ({
  isOpen,
  onClose,
  comments,
  isLoading,
  isSubmitting,
  onSubmit,
  requireAuthorName,
  guestName,
  onGuestNameChange,
  initialTargetKey,
  initialView,
  favoriteCounts,
  guestId,
}: Props) => {
  const { t } = useTranslation(["pro", "print", "common"]);
  const utils = trpc.useUtils();
  const { user } = useAuthentication();
  const { product, orderId, shareToken } = useBookContext();
  const { book } = useBookData();
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Which thread the aside currently shows for the browsed target — swaps
  // in place rather than opening a separate panel, same recipe as
  // PrintCommentsView's own identical threadView. Re-picked whenever the
  // browsed target itself changes (see the effect near visibleTargets
  // below) unless pendingInitialViewRef has a jump's own explicit choice
  // waiting.
  const [threadView, setThreadView] = useState<"comments" | "likes">(initialView ?? "comments");
  // Set by the initialTargetKey jump effect (below scrollToIndex) right
  // before it changes currentIndex, consumed by the target-change effect
  // right after — lets an activity-feed jump's own explicit initialView win
  // over that effect's usual per-target heuristic, without a second,
  // divergent code path. This component never unmounts (isOpen only
  // toggles animated visibility), so a plain useState initializer for
  // threadView alone only ever applies on this component's very first ever
  // mount, not a second/third jump — same reasoning as initialTargetKey's
  // own doc comment.
  const pendingInitialViewRef = useRef<"comments" | "likes" | null>(null);
  // Mobile-only expand of the *aside* specifically (not the whole view) —
  // see the grab-handle row's own doc. Only two states, same recipe as
  // CoverEditorScreen's own panelWrap: its normal "comme avant" size (the
  // aside's original ~45%-of-screen split, page area still visible above
  // it) by default, or expanded to fill the whole screen — never anything
  // in between, and never hidden down to just the grab handle. Desktop's
  // own right-docked aside never needs this (drag is disabled there too),
  // so isAsideExpanded just stays false and has no effect.
  const isMobile = useMedia("(max-width: 900px)");
  const [isAsideExpanded, setIsAsideExpanded] = useState(false);
  // Mirrors viewportRef/viewportNode's own recipe just below — the aside
  // only mounts once past the isLoading/currentTarget checks further down,
  // so a plain useRef never tells the measuring effect "the node just
  // became available" if that happens on a later render (comments loading
  // async after the view itself opens). This state re-render is what lets
  // the ResizeObserver effect below actually (re)attach once it exists,
  // instead of measuring a still-null ref once and never trying again —
  // which otherwise left asideCollapsedY stuck at 0, i.e. the aside always
  // rendering fully expanded regardless of isAsideExpanded.
  const [asideNode, setAsideNode] = useState<HTMLDivElement | null>(null);
  const [asideCollapsedY, setAsideCollapsedY] = useState(0);
  // Gates the spring transition below (see .commentsAside/its shadow
  // motion.div) — stays false through the sync measurement that follows,
  // so that very first correction from the default 0 to the real
  // collapsed offset applies instantly instead of animating (which read
  // as "opens expanded, then springs down to collapsed"). A plain
  // useEffect (fires after paint, not before like the layout effect
  // below) is what flips it, so only genuine later toggles/drags animate.
  const [hasMeasuredCollapsedY, setHasMeasuredCollapsedY] = useState(false);
  // Gesture only starts from the grab-handle row's own onPointerDown below
  // (dragListener={false} + this), not from anywhere in the aside's own
  // content — a plain drag="y" on the whole aside would otherwise steal
  // vertical panning from .asideThread's own scrolling.
  const asideDragControls = useDragControls();
  // Défilement-style browse mode: "withComments" (default, once there's
  // something to review) lists only spreads someone already commented on,
  // so reviewing feedback doesn't mean scrolling past a dozen blank
  // spreads first; "all" lists every spread, for starting a comment on
  // one that has none yet. Set once, from whatever the first load found —
  // a manual toggle afterwards should stick even as new comments come in,
  // not keep getting overridden by this effect.
  const [filter, setFilter] = useState<"all" | "withComments">("all");
  const didSetInitialFilterRef = useRef(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  // Same "commit only on release" recipe as BookFlipView.tsx's own
  // PageScrubber (see its own comment) — the thumb/label track the pointer
  // live via dragIndex, but the actual scroll only fires once, in
  // commitAndStop. isDragging is its own state (not derived from dragIndex,
  // which changes on every pointermove) so the window-fallback effect below
  // only attaches/detaches once per gesture instead of on every tick.
  const [isDragging, setIsDragging] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  // Bridges the gap between "commitAndStop just fired" and "the scroll-spy
  // poll actually noticed the resulting scrollLeft" (up to 125ms, see that
  // effect below) — without it, dragIndex/isDragging clear immediately on
  // release, displayIndex falls straight back to the still-stale
  // currentIndex, and the thumb visibly snaps back to where the drag
  // started before jumping to where it was released a beat later. Cleared
  // once currentIndex actually catches up (or, failing that — e.g. the
  // poll landing one index off due to rounding — by the fallback timeout
  // in commitAndStop, so this can never get stuck holding a stale value).
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const pendingIndexTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  // The page viewport only exists once past the isLoading/empty-state
  // branches below, so on first load it mounts *after* the initial render
  // that decided this component's effects' dependencies (isLoading/
  // visibleTargets.length can easily come out the same before and after —
  // e.g. a book with zero existing comments never changes `filter`, so
  // visibleTargets.length never changes either). A plain useRef wouldn't
  // tell any effect "the node just became available", so those effects
  // would run once too early (ref still null, no-op) and never re-run —
  // this state mirror does re-render + re-run them right when it mounts.
  const [viewportNode, setViewportNode] = useState<HTMLDivElement | null>(null);
  const setViewportRef = useCallback((node: HTMLDivElement | null) => {
    viewportRef.current = node;
    setViewportNode(node);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      return;
    }
    setIsAsideExpanded(false);
    const timer = setTimeout(() => setShouldRender(false), CLOSE_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // How far down the aside travels while not expanded — the aside itself
  // is always the full screen tall (see .commentsAside's own CSS, same
  // "translate a fixed-size box" trick as CoverEditorScreen's panelWrap),
  // so this is purely how much of that to hide below the fold to reveal
  // its "comme avant" ~45%-of-screen peek at the bottom, not a literal
  // collapse toward zero. A ResizeObserver (not a one-off measure + resize
  // listener) both re-measures on window/orientation resize AND fires as
  // soon as it's attached to an already-sized node — covering the late
  // mount asideNode exists for, unlike the effect this replaced.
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

  const offsetBefore = product.offsets?.before ?? 0;
  const offsetAfter = product.offsets?.after ?? 0;
  const totalPages = book.pages.length + offsetBefore + offsetAfter;
  // Same "2 physical slots per spread" packing getSpreadPageRefs itself
  // uses — this view isn't nested inside BookLayout.tsx's own subtree (it
  // mounts as a sibling of the editor canvas, not a descendant), so
  // useBookLayoutContext()'s `spreads` (sort-order-aware, for drag
  // reordering) isn't reachable here; a browsing view has no use for
  // mid-drag sort state anyway, so plain ascending order is exactly right.
  const numSpreads = Math.ceil(totalPages / 2);
  // Same check SpreadsList itself uses to choose between one combined
  // wraparound CoverSpread (back + spine + front, edge to edge) and two
  // independent FrontCover/BackCover slides.
  const hasCombinedCover = !!product.front?.printable && !!product.back?.printable;

  const targets = useMemo<Target[]>(() => {
    const list: Target[] = [];
    if (hasCombinedCover) {
      list.push({
        kind: "combinedCover",
        key: "cover",
        label: t("print:book_step_selection.cover_spread_label", "Cover"),
      });
    } else if (product.front?.printable) {
      list.push({
        kind: "cover",
        pageIndex: "frontCover",
        key: "frontCover",
        label: t("print:book_step_selection.cover_page", "Front Cover"),
      });
    }
    for (let spreadIndex = 0; spreadIndex < numSpreads; spreadIndex++) {
      const { left, right } = getSpreadPageRefs(spreadIndex, offsetBefore, offsetAfter, totalPages, book.pages);
      // Both sides land outside the real page range — an all-offset
      // spread with nothing to show or comment on (shouldn't normally
      // happen, but a book can have an odd offset/page-count combo).
      if (left.kind === "empty" && right.kind === "empty") continue;
      const leftNum = left.kind === "page" ? left.pageIndex + 1 : null;
      const rightNum = right.kind === "page" ? right.pageIndex + 1 : null;
      const label =
        leftNum != null && rightNum != null
          ? t("print:book_step_selection.spread_pages_label", "Pages {{a}}-{{b}}", { a: leftNum, b: rightNum })
          : t("book_editor.delete_pages.page_label", "Page {{number}}", { number: leftNum ?? rightNum });
      list.push({ kind: "spread", spreadIndex, key: `spread-${spreadIndex}`, label });
    }
    if (!hasCombinedCover && product.back?.printable) {
      list.push({
        kind: "cover",
        pageIndex: "backCover",
        key: "backCover",
        label: t("print:book_step_selection.back_cover_page", "Back Cover"),
      });
    }
    return list;
  }, [product, hasCombinedCover, numSpreads, offsetBefore, offsetAfter, totalPages, book.pages, t]);

  const commentsByTarget = useMemo(() => {
    const map = new Map<string, BookCommentEntry[]>();
    for (const comment of comments ?? []) {
      const key = comment.pageIndex ?? "__general";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(comment);
    }
    return map;
  }, [comments]);

  // "Has feedback" in general, not just comments — a page a guest only
  // liked (never commented on) is just as worth surfacing as one they
  // commented on, so the toggle/filter below considers both (same
  // reasoning as PrintCommentsView's own identical hasFeedback).
  const hasFeedback = (key: string) =>
    (commentsByTarget.get(key)?.length ?? 0) > 0 || (favoriteCounts?.[key] ?? 0) > 0;
  const hasAnyPageComments = targets.some((target) => hasFeedback(target.key));

  useEffect(() => {
    if (didSetInitialFilterRef.current || isLoading) return;
    didSetInitialFilterRef.current = true;
    if (hasAnyPageComments) setFilter("withComments");
  }, [isLoading, hasAnyPageComments]);

  const generalComments = commentsByTarget.get("__general") ?? [];
  const trimmedGuestName = (guestName ?? "").trim();
  const canSubmit = !requireAuthorName || trimmedGuestName.length > 0;
  // "Has this guest saved a name" — separate from guestName itself (live,
  // onGuestNameChange fires on every keystroke all the way up to
  // SharedBookCommentsPanel's own state), since gating the name field's
  // visibility directly on trimmedGuestName made the field vanish the
  // instant a first character was typed (trimmedGuestName went from "" to
  // non-empty mid-type), reading as "only the first letter gets typed"
  // since the input unmounted, losing focus, right after. Seeded once from
  // whatever was already saved when the view opened, then flipped true on
  // an actual successful Send (not on every keystroke) — same "name-once,
  // then reuse silently" idiom PrintCommentsView's own identical
  // hasSavedName already uses.
  const [hasSavedName, setHasSavedName] = useState(() => trimmedGuestName.length > 0);
  const visibleTargets = filter === "withComments" ? targets.filter((target) => hasFeedback(target.key)) : targets;
  // Computed ahead of currentTarget itself (which only exists past the
  // shouldRender early-return below, out of reach for hooks) — the Likes
  // tab's own trpc queries/mutations further down need a key to build their
  // input from regardless of whether this view is actually visible right
  // now, since — unlike PrintCommentsView, which the parent conditionally
  // mounts/unmounts via showComments — this component never unmounts
  // (isOpen only toggles shouldRender's own animated visibility), so its
  // hooks must stay unconditional.
  const browsedTargetKey = (visibleTargets[currentIndex] ?? visibleTargets[0])?.key;

  // Jumping back to the first spread whenever the visible set changes (the
  // filter toggle, mainly) — the previous currentIndex otherwise points at
  // a now-unrelated spread, or past the end of a shorter filtered list.
  useEffect(() => {
    setCurrentIndex(0);
    viewportNode
      ?.querySelector<HTMLElement>("[data-page-slide]")
      ?.scrollIntoView({ behavior: "auto", inline: "start", block: "nearest" });
  }, [filter, visibleTargets.length, viewportNode]);

  // Scroll-spy — polls scrollLeft on a fixed interval rather than reacting
  // to 'scroll' events or an IntersectionObserver. Both of those depend on
  // the browser's real paint/compositor loop actually running, which some
  // environments suspend for a backgrounded/automated tab (confirmed here:
  // neither a plain scroll listener nor an IntersectionObserver ever fired
  // once, even though scrollLeft itself updated correctly) — a real user's
  // foregrounded tab wouldn't have that problem, but polling costs nothing
  // meaningful (one division, no DOM measurement — every slide is exactly
  // the viewport's own width, so the index is exact, not an estimate) and
  // sidesteps the dependency entirely either way. Capped at ~8/sec, well
  // below anything that could visibly compete with scrolling itself.
  useEffect(() => {
    const viewport = viewportNode;
    if (!viewport) return;
    const slideCount = viewport.querySelectorAll("[data-page-slide]").length;
    if (slideCount === 0) return;
    const tick = () => {
      const width = viewport.clientWidth || 1;
      const index = Math.min(slideCount - 1, Math.max(0, Math.round(viewport.scrollLeft / width)));
      setCurrentIndex((prev) => (prev === index ? prev : index));
    };
    tick();
    const intervalId = window.setInterval(tick, 125);
    return () => window.clearInterval(intervalId);
  }, [visibleTargets.length, viewportNode]);

  const scrollToIndex = useCallback((index: number, behavior: ScrollBehavior) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const slides = viewport.querySelectorAll<HTMLElement>("[data-page-slide]");
    const target = slides[index];
    target?.scrollIntoView({ behavior, inline: "center", block: "nearest" });
  }, []);

  // Jumps to a specific target when opened from the book Activity feed's
  // own "Page N"/"the front cover" link (see initialTargetKey's own doc
  // comment) — keyed on isOpen/initialTargetKey rather than a plain
  // useState initializer since this view never unmounts between opens
  // (isOpen only toggles animated visibility, see the shouldRender effect
  // above), so a lazy initializer would only ever fire once, on this
  // component's very first mount, not on a second/third jump. Both sets
  // currentIndex (which comment thread the aside shows) and scrolls the
  // carousel there — the scroll-spy poll only ever drives currentIndex
  // *from* scroll position, never the other way, so without the explicit
  // scrollToIndex call here the carousel would stay wherever it physically
  // was, showing a mismatched page/thread pairing until the user manually
  // scrolled.
  useEffect(() => {
    if (!isOpen || !initialTargetKey) return;
    const i = visibleTargets.findIndex((target) => target.key === initialTargetKey);
    if (i < 0) return;
    // Consumed by the threadView auto-select effect just below, right
    // after currentIndex (and so currentTarget) actually changes — lets
    // this jump's own explicit tab choice win over that effect's usual
    // per-target heuristic.
    pendingInitialViewRef.current = initialView ?? "comments";
    setCurrentIndex(i);
    scrollToIndex(i, "auto");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTargetKey, initialView]);

  // Re-picks the default tab whenever the browsed target itself changes —
  // comments win whenever there are any (even alongside likes), likes only
  // default when a page has likes but no comments at all. Deliberately
  // keyed on the target's own key alone (not commentsByTarget/
  // favoriteCounts) — those change on every new comment/like on the
  // *current* target too, and re-running this on that would yank the pro
  // back to Comments mid-browse of the Likes tab just because a new like
  // landed. Mirrors PrintCommentsView's own identical effect.
  useEffect(() => {
    if (!browsedTargetKey) return;
    if (pendingInitialViewRef.current) {
      setThreadView(pendingInitialViewRef.current);
      pendingInitialViewRef.current = null;
      return;
    }
    const hasComments = (commentsByTarget.get(browsedTargetKey)?.length ?? 0) > 0;
    const hasLikes = (favoriteCounts?.[browsedTargetKey] ?? 0) > 0;
    setThreadView(hasComments || !hasLikes ? "comments" : "likes");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browsedTargetKey]);

  // Only fetched once the Likes tab is actually open (enabled below) — the
  // aggregate favoriteCounts prop already covers every tab's own count
  // badge, this is just the "who" behind whichever one is currently open.
  // Both queries/mutations below are always called (hooks can't be
  // conditional), just enabled/inert for whichever of shareToken/owner this
  // session isn't — same recipe as PrintCommentsView's own identical pair.
  const { data: likersOwner, isLoading: likersLoadingOwner } = trpc.orders.getPageFavoriteLikers.useQuery(
    { orderId, pageIndex: browsedTargetKey ?? "" },
    { enabled: !shareToken && threadView === "likes" && !!browsedTargetKey, refetchInterval: 20000 },
  );
  const { data: likersGuest, isLoading: likersLoadingGuest } = trpc.books.getSharedLikers.useQuery(
    { token: shareToken ?? "", pageIndex: browsedTargetKey ?? "" },
    { enabled: !!shareToken && threadView === "likes" && !!browsedTargetKey, refetchInterval: 20000 },
  );
  const likers = shareToken ? likersGuest : likersOwner;
  const likersLoading = shareToken ? likersLoadingGuest : likersLoadingOwner;
  const isLikedByMe = shareToken
    ? !!guestId && (likers ?? []).some((liker) => liker.guestId === guestId)
    : !!user && (likers ?? []).some((liker) => liker.guestId === user.id);

  const toggleFavoriteOwner = trpc.orders.togglePageFavorite.useMutation({
    onSuccess: () => {
      if (browsedTargetKey) utils.orders.getPageFavoriteLikers.invalidate({ orderId, pageIndex: browsedTargetKey });
      utils.orders.getPageFavoriteCounts.invalidate({ orderId });
    },
  });
  const toggleFavoriteGuest = trpc.books.sharedToggleFavorite.useMutation({
    onSuccess: () => {
      if (browsedTargetKey) {
        utils.books.getSharedLikers.invalidate({ token: shareToken ?? "", pageIndex: browsedTargetKey });
      }
      utils.books.getSharedFavoriteCounts.invalidate({ token: shareToken ?? "" });
    },
  });
  const toggleFavorite = shareToken ? toggleFavoriteGuest : toggleFavoriteOwner;

  // Tap-anywhere-or-drag on the track — same "distance along the track ⇒
  // spread index" recipe, and now the same pointer-capture drag-commit-on-
  // release choreography, as BookFlipView.tsx's own PageScrubber: the page
  // only actually changes once, on release, not on every pointermove tick.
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
      if (finalIndex != null) {
        scrollToIndex(finalIndex, "auto");
        // Holds the thumb at the release target until currentIndex's own
        // poll confirms it (see that effect below) — the 400ms fallback is
        // just a safety net for that poll never landing exactly on
        // finalIndex (e.g. off-by-one scrollLeft rounding), not the normal
        // path.
        setPendingIndex(finalIndex);
        if (pendingIndexTimeoutRef.current) clearTimeout(pendingIndexTimeoutRef.current);
        pendingIndexTimeoutRef.current = setTimeout(() => setPendingIndex(null), 400);
      }
      const track = trackRef.current;
      if (track?.hasPointerCapture(dragPointerIdRef.current)) {
        track.releasePointerCapture(dragPointerIdRef.current);
      }
      dragPointerIdRef.current = null;
      setDragIndex(null);
      setIsDragging(false);
    },
    [indexFromClientX, dragIndex, scrollToIndex],
  );

  // A cancelled gesture discards whatever the pointer was last hovering
  // over instead of committing it.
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

  // Pointer capture is supposed to guarantee this element gets the matching
  // pointerup no matter where the pointer physically ends up — but if the
  // button is released while the window itself isn't focused, that event
  // can simply never arrive (same fallback PageScrubber itself relies on).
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

  // Releases pendingIndex's hold on the thumb as soon as currentIndex's own
  // scroll-spy poll actually agrees with it — see commitAndStop's own doc.
  useEffect(() => {
    if (pendingIndex === null || currentIndex !== pendingIndex) return;
    if (pendingIndexTimeoutRef.current) {
      clearTimeout(pendingIndexTimeoutRef.current);
      pendingIndexTimeoutRef.current = null;
    }
    setPendingIndex(null);
  }, [currentIndex, pendingIndex]);

  useEffect(() => {
    return () => {
      if (pendingIndexTimeoutRef.current) clearTimeout(pendingIndexTimeoutRef.current);
    };
  }, []);

  if (!shouldRender) return null;

  const currentTarget = visibleTargets[currentIndex] ?? visibleTargets[0];

  const handleSend = (target: Target) => {
    const content = (drafts[target.key] ?? "").trim();
    if (!content || isSubmitting || !canSubmit) return;
    if (requireAuthorName && !hasSavedName) setHasSavedName(true);
    onSubmit(target.key, content, requireAuthorName ? trimmedGuestName : undefined);
    setDrafts((prev) => ({ ...prev, [target.key]: "" }));
  };

  // While dragging, the thumb previews the pointer's own live position —
  // the committed currentIndex (and the actual page underneath) doesn't
  // move until release, see commitAndStop above. Right after release,
  // pendingIndex takes over (instead of falling straight through to
  // currentIndex, which is still stale for a beat — see its own doc) so
  // the thumb holds its release position instead of visibly snapping back.
  const displayIndex = isDragging && dragIndex != null
    ? dragIndex
    : pendingIndex != null
      ? pendingIndex
      : currentIndex;
  const scrubberRatio = visibleTargets.length > 1 ? displayIndex / (visibleTargets.length - 1) : 0;

  // Filters the page list the scroller/scrubber walks through, so it's
  // rendered right by that scroller — as its own row up top on mobile
  // (nothing else to sit next to there), or next to the scrubber bar
  // itself on desktop, where there's room to spare. Same markup either
  // way, just two different mount points below (isMobile-gated).
  const hideUncommentedToggle = hasAnyPageComments && (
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
        {t("pro:project_comments.hide_uncommented_pages", "Hide pages without comments or likes")}
      </span>
    </div>
  );

  return (
    <motion.div
      className={styles.view}
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: isOpen ? 0 : 24, opacity: isOpen ? 1 : 0 }}
      transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
    >
      {generalComments.length > 0 && (
        <div className={styles.generalBar}>
          <h2 className={styles.paneLabel}>{t("pro:project_comments.general", "General")}</h2>
          <CommentThread comments={generalComments} />
        </div>
      )}

      {isLoading ? (
        <p className={styles.emptyHint}>{t("pro:project_comments.loading", "Loading…")}</p>
      ) : visibleTargets.length === 0 ? (
        <p className={styles.emptyHint}>
          {t("pro:project_comments.no_commented_pages", "No pages have comments or likes yet.")}
        </p>
      ) : (
        <div className={styles.body}>
          <div className={styles.pageArea}>
            {isMobile && hideUncommentedToggle}

            <div ref={setViewportRef} className={styles.pageViewport}>
              {visibleTargets.map((target, i) => {
                // Virtualized — a book can have 60+ spreads, each a real
                // Spread with two full, photo-filled pages; mounting all of
                // them at once (as the first version of this view did) was
                // heavy enough to make scrolling/clicking feel unresponsive
                // or even briefly freeze the tab. Only the pages actually
                // near view render for real; everything else is an empty,
                // identically-sized placeholder — scrollWidth and every
                // slide's position stay exactly the same either way, so
                // scrollIntoView targeting isn't affected.
                const isNearCurrent = Math.abs(i - currentIndex) <= RENDER_WINDOW;
                return (
                  <div key={target.key} data-page-slide className={styles.pageSlide}>
                    {isNearCurrent && target.kind === "cover" && (
                      <div className={styles.pageThumbWrap}>
                        <BookPageContextProvider
                          page={target.pageIndex === "frontCover" ? book.frontCoverPage : book.backCoverPage}
                          pageIndex={target.pageIndex}
                          location={target.pageIndex === "frontCover" ? "front" : "back"}
                        >
                          <BookPage className={styles.pageThumb} isActive={false} />
                        </BookPageContextProvider>
                      </div>
                    )}
                    {isNearCurrent && target.kind === "combinedCover" && (
                      <div className={styles.spreadThumbWrap}>
                        <CoverSpreadCanvas isActive={false} />
                      </div>
                    )}
                    {isNearCurrent && target.kind === "spread" && (
                      <div className={styles.spreadThumbWrap}>
                        <Spread
                          spreadIndex={target.spreadIndex}
                          offsetBefore={offsetBefore}
                          offsetAfter={offsetAfter}
                          totalPages={totalPages}
                          pages={book.pages}
                          aria-hidden
                          disableSharedLayout
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* "auto" (instant), not "smooth" — a smooth scrollIntoView on
                this container reliably produced zero movement in testing
                (confirmed with raw scrollLeft polling: 10 readings, all
                stayed put), while "auto"/"instant" jumped correctly every
                time. Losing the animation is a fair trade for navigation
                that actually works. */}
            {visibleTargets.length > 1 && (
              <div className={styles.navControls}>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => scrollToIndex(currentIndex - 1, "auto")}
                  disabled={currentIndex === 0}
                  aria-label={t("print:book_step_selection.modes.preview.prev", "Previous page")}
                >
                  <ChevronLeft size={22} />
                </button>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => scrollToIndex(currentIndex + 1, "auto")}
                  disabled={currentIndex === visibleTargets.length - 1}
                  aria-label={t("print:book_step_selection.modes.preview.next", "Next page")}
                >
                  <ChevronRight size={22} />
                </button>
              </div>
            )}

            {visibleTargets.length > 1 ? (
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
                {!isMobile && hideUncommentedToggle}
              </div>
            ) : (
              // No scrubber/nav needed for a single visible page, but the
              // toggle itself must stay reachable regardless — otherwise
              // turning it on to filter down to exactly one commented page
              // hides the only control that could turn it back off.
              !isMobile && hasAnyPageComments && (
                <div className={styles.scrubberRow}>{hideUncommentedToggle}</div>
              )
            )}
          </div>

          {currentTarget && (
            <motion.aside
              ref={(node) => setAsideNode(node as HTMLDivElement | null)}
              className={classNames(
                styles.commentsAside,
                isMobile && isAsideExpanded && styles.commentsAside_expanded,
              )}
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
                // Otherwise: no state change, so `animate` above springs it
                // straight back to whichever position it already was at.
              }}
            >
              {/* Mobile-only — swipe the handle up/down to expand the aside
                  to fill the whole screen (or back down to its normal
                  size) — same swipe gesture as the mobile page-editor's own
                  layout-panel expand/collapse (CoverEditorScreen.tsx's
                  panelGrabHandle). Never fully hidden: the "collapsed"
                  state is just the aside's own normal size, not tucked
                  away behind the grab handle alone. */}
              {isMobile && (
                <div
                  className={styles.grabHandleRow}
                  onPointerDown={(e) => asideDragControls.start(e)}
                >
                  <span className={styles.grabHandle} aria-hidden />
                </div>
              )}

              {/* Same tap-to-expand affordance (and exact same button) as
                  CoverEditorScreen's own panelWrap — only while collapsed;
                  once expanded, the mirror action (tap-to-collapse) moves
                  into .asideHeaderActions below, next to Close, same as
                  that screen's own ChevronDown-in-the-tab-row once
                  expanded. */}
              <AnimatePresence initial={false}>
                {isMobile && !isAsideExpanded && (
                  <PanelExpandToggle key="expand-toggle" onExpand={() => setIsAsideExpanded(true)} />
                )}
              </AnimatePresence>

              <div className={styles.asideHeader}>
                {/* Mobile only — desktop's own docked aside already sits
                    right next to the page/spread it's about, so its plain
                    "Cover"/"Pages 2-3" label alone reads fine there; on
                    mobile this aside can cover the whole screen once
                    expanded (isAsideExpanded), with the actual page no
                    longer visible at all, so it needs the "Comments -"
                    prefix to still read as a comments panel and not just a
                    stray page label. */}
                <h2 className={styles.paneLabel}>
                  {isMobile
                    ? `${t("pro:project_comments.title", "Comments")} · ${currentTarget.label}`
                    : currentTarget.label}
                </h2>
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
                    {/* Desktop only — mobile's own version of this row is
                        already tight on width (see .asideHeader's own
                        3-column grid at max-width:900px), so it stays
                        icon+count-only there. */}
                    {!isMobile && t("pro:project_comments.tab_comments", "Comments")}
                    {(commentsByTarget.get(currentTarget.key)?.length ?? 0) > 0 && (
                      <span className={styles.threadTabBadge}>
                        {commentsByTarget.get(currentTarget.key)?.length ?? 0}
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
                    {(favoriteCounts?.[currentTarget.key] ?? 0) > 0 && (
                      <span className={styles.threadTabBadge}>{favoriteCounts?.[currentTarget.key] ?? 0}</span>
                    )}
                  </button>
                </div>
                {/* Mobile only — desktop closes via the outer editor
                    header's own back button instead (that header swaps to
                    a minimal "Comments & likes" bar while this is open, see
                    PrintBookView.tsx), so a second close button here would
                    be redundant. Removing it on desktop also leaves
                    .asideHeader with just two children (label, tabs) there,
                    which is what pushes .threadTabs flush against the
                    right edge via this element's own flex/space-between —
                    see .asideHeader's own doc comment. */}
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
                  <CommentThread comments={commentsByTarget.get(currentTarget.key) ?? []} />
                ) : (
                  <LikersList likers={likers} isLoading={likersLoading} myId={shareToken ? guestId : user?.id} />
                )}
              </div>

              {/* Same "ask once, then remember" recipe as SharedCommentsPanel
                  (the album-sharing equivalent) — trimmedGuestName is
                  seeded from getSavedGuestName() one level up (see
                  SharedBookCommentsPanel.tsx), so a guest who already named
                  themselves here (or on an album) never sees this field
                  again, on this page or any other. */}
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
                        value={drafts[currentTarget.key] ?? ""}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [currentTarget.key]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSend(currentTarget);
                        }}
                      />
                      <button
                        type="button"
                        className={styles.sendBtn}
                        onClick={() => handleSend(currentTarget)}
                        disabled={!(drafts[currentTarget.key] ?? "").trim() || isSubmitting || !canSubmit}
                        aria-label={t("pro:project_comments.send", "Send")}
                      >
                        <Send size={16} strokeWidth={2.5} />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className={styles.inputRow}>
                    {/* The pro's own like toggle — reuses the exact same
                        orderFavorites toggle guests use on the shared book
                        page, just authenticated (see
                        OrdersService.togglePageFavoriteAsPro's own doc
                        comment). */}
                    <button
                      type="button"
                      className={classNames(styles.likeToggleBtn, isLikedByMe && styles.likeToggleBtn_active)}
                      onClick={() => {
                        if (shareToken) {
                          toggleFavoriteGuest.mutate({
                            token: shareToken,
                            pageIndex: currentTarget.key,
                            guestId: guestId ?? "",
                            guestName: trimmedGuestName || undefined,
                          });
                        } else {
                          toggleFavoriteOwner.mutate({ orderId, pageIndex: currentTarget.key });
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
    </motion.div>
  );
};
