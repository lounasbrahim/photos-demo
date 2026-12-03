import { Heart, MessageCircle, Star, Trash2 } from "lucide-react";
import { classNames } from "@hubside/ui";

import styles from "./PhotoFeedbackBadges.module.css";

type Props = {
  /** Guest view: whether *this* guest has favorited the photo. Omit for
   * the pro view (they see an aggregate count instead, see favoriteCount). */
  isFavorited?: boolean;
  /** Presence of this handler is what makes the heart clickable — pass it
   * for the guest-facing gallery/viewer, omit it for the pro's own (read-
   * only) views. */
  onToggleFavorite?: () => void;
  /** Total favorite count, shared by both views — everyone with the link
   * sees the same number, there's no "hide my own like" tier. Pro: its own
   * read-only heart+count pill. Guest: once above 0, the count joins the
   * heart toggle inside one shared pill background instead of sitting bare
   * next to it (see onOpenLikers); at 0 the heart renders alone. */
  favoriteCount?: number;
  commentCount: number;
  onOpenComments: () => void;
  /** Guest-only: whether *this* guest has left a comment on the photo — same
   * "own activity" tint as isFavorited above, just green instead of red
   * (see .commentIcon_mine). Omit for the pro view, which has no per-guest
   * identity to check against. */
  isCommentedByMe?: boolean;
  /** Presence of this handler makes the favorite count clickable, opening
   * the list of who liked the photo — same PhotoLikersPanel either way. */
  onOpenLikers?: () => void;
  /** Presence of this handler adds a third icon (Trash2) — only passed
   * when the guest's share link actually allows removing photos
   * (SharedAlbumPage.canRemove), same on/off convention as
   * onToggleFavorite above. Omitted entirely on the pro's own views. */
  onDelete?: () => void;
  /** Pro-only: presence of this handler adds a Star icon for setting this
   * photo as the album cover. Omitted on guest-facing views, which have no
   * such concept. */
  onSetCover?: () => void;
  /** Whether this photo is already the album's cover — fills the star and
   * makes the button inert (clicking it again is a no-op, same photo). */
  isCover?: boolean;
  /** Guest-only: whether the share link allows liking/commenting at all
   * (SharedAlbumPage.canComment) — false hides the heart and comment
   * icons entirely (even an existing commentCount), independent of
   * onDelete's own permission. Ignored for the pro's read-only usage,
   * where there's no such link-level toggle to begin with. */
  canComment?: boolean;
  /** "overlay" = absolutely positioned corner badges for a grid thumbnail;
   * "inline" = sits plainly in a viewer page's topBar. */
  layout: "overlay" | "inline";
  /** Extra class merged onto each *bare* icon button — the heart with no
   * favorites yet, the comment glyph with no comments yet — opt-in only
   * (every existing call site is unaffected), for a caller whose own photos
   * can be bright/white enough that a bare icon with no backing chip (plain
   * transparent .heartBtn/.iconBtn, before there's any count to show a pill
   * for) is barely visible against them. Never applied to the pill variants
   * (.likePill/.commentCountPill) — those already carry their own dark
   * background regardless of what's behind the card. */
  className?: string;
};

/** Heart + comment-bubble pair shown on a photo, either as corner badges
 * over a grid thumbnail or inline in a single-photo viewer's topBar. Used
 * on all four surfaces (guest gallery/viewer, pro gallery/viewer) — the
 * guest instance passes onToggleFavorite (interactive heart, no count);
 * the pro instance passes favoriteCount instead (read-only count, no
 * toggle) and only renders once there's actually something to show, so
 * hundreds of untouched thumbnails don't all sprout empty badges. */
export function PhotoFeedbackBadges({
  isFavorited,
  onToggleFavorite,
  favoriteCount,
  commentCount,
  onOpenComments,
  isCommentedByMe,
  onOpenLikers,
  onDelete,
  onSetCover,
  isCover = false,
  canComment = true,
  layout,
  className,
}: Props) {
  const isGuest = !!onToggleFavorite;
  // The canComment gate only applies to the guest path — the pro's own
  // read-only view has no such link-level toggle, so it's always shown.
  const showLikeComment = !isGuest || canComment;
  const hasActivity = (favoriteCount ?? 0) > 0 || commentCount > 0;
  if (!showLikeComment && !hasActivity && !onDelete && !onSetCover) return null;

  // Inline (the photo viewer's topBar) sits at the same size as that
  // page's own close (X) button, so its icon is sized up to match —
  // overlay's small corner badges keep their original, more compact size.
  const iconSize = layout === "inline" ? 20 : 15;

  const heartLabel = isFavorited ? "Remove from favorites" : "Add to favorites";
  const toggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onToggleFavorite?.();
  };
  const openLikers = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onOpenLikers?.();
  };

  return (
    <div className={layout === "overlay" ? styles.overlay : styles.inline}>
      {showLikeComment && isGuest && (
        (favoriteCount ?? 0) > 0 ? (
          // One shared pill background for both halves — the heart still
          // only ever toggles *my* like, the number is a separate tap
          // target that opens who liked, but visually it's one chip, not
          // two hearts sitting side by side.
          <span className={styles.likePill}>
            <button
              type="button"
              className={classNames(styles.likePillHeart, isFavorited && styles.heartBtn_active)}
              onClick={toggleFavorite}
              aria-pressed={isFavorited}
              aria-label={heartLabel}
            >
              <Heart size={iconSize} strokeWidth={2} fill={isFavorited ? "currentColor" : "none"} />
            </button>
            {onOpenLikers ? (
              <button
                type="button"
                className={styles.likePillCount}
                onClick={openLikers}
                aria-label="See who liked this photo"
              >
                {favoriteCount}
              </button>
            ) : (
              <span className={styles.likePillCount}>{favoriteCount}</span>
            )}
          </span>
        ) : (
          <button
            type="button"
            className={classNames(styles.heartBtn, isFavorited && styles.heartBtn_active, className)}
            onClick={toggleFavorite}
            aria-pressed={isFavorited}
            aria-label={heartLabel}
          >
            <Heart size={iconSize} strokeWidth={2} fill={isFavorited ? "currentColor" : "none"} />
          </button>
        )
      )}
      {!isGuest && (favoriteCount ?? 0) > 0 && (
        onOpenLikers ? (
          <button
            type="button"
            className={classNames(styles.countBadge, styles.countBadge_clickable)}
            onClick={openLikers}
            aria-label="See who liked this photo"
          >
            <Heart size={13} strokeWidth={2} fill="currentColor" className={styles.countBadgeIcon} />
            {favoriteCount}
          </button>
        ) : (
          <span className={styles.countBadge}>
            <Heart size={13} strokeWidth={2} fill="currentColor" className={styles.countBadgeIcon} />
            {favoriteCount}
          </span>
        )
      )}

      {showLikeComment && (isGuest || commentCount > 0) && (
        // Once there's a count to show, same dark pill-on-a-button chip as
        // the heart's own .countBadge/.likePill (background #4a4a4ab0 +
        // blur) instead of the small green corner badge this used before —
        // both counters now read as the same visual language. Bare
        // .iconBtn glyph only while there's nothing to count yet (guest-only
        // case: an empty comment thread still needs a way in).
        commentCount > 0 ? (
          <button
            type="button"
            className={styles.commentCountPill}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onOpenComments();
            }}
            aria-label="Comments"
          >
            {/* Same "own activity" tint as the heart's own isFavorited,
                green instead of red — see .commentIcon_mine. */}
            <MessageCircle
              size={iconSize}
              strokeWidth={2}
              className={isCommentedByMe ? styles.commentIcon_mine : undefined}
            />
            {commentCount}
          </button>
        ) : (
          <button
            type="button"
            className={classNames(styles.iconBtn, className)}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onOpenComments();
            }}
            aria-label="Comments"
          >
            <MessageCircle size={iconSize} strokeWidth={2} />
          </button>
        )
      )}

      {onSetCover && (
        <button
          type="button"
          className={classNames(styles.iconBtn, styles.tooltipTrigger, isCover && styles.iconBtn_active)}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isCover) onSetCover();
          }}
          // aria-disabled (not the disabled attribute) — Chrome never fires
          // hover/focus on a truly disabled button, which would silently
          // kill this tooltip in the one state (already the cover) where a
          // hover check matters just as much. The click handler above
          // already no-ops when isCover, so nothing is actually clickable.
          aria-disabled={isCover}
          aria-pressed={isCover}
          aria-label={isCover ? "Album cover" : "Set as album cover"}
          data-tooltip={isCover ? "Album cover" : "Set as album cover"}
        >
          <Star size={iconSize} strokeWidth={2} fill={isCover ? "currentColor" : "none"} />
        </button>
      )}

      {onDelete && (
        <button
          type="button"
          className={classNames(styles.iconBtn, styles.iconBtn_danger, className)}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          aria-label="Delete photo"
        >
          <Trash2 size={iconSize} strokeWidth={2} />
        </button>
      )}
    </div>
  );
}
