import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { useState } from "react";
import { motion, useDragControls } from "framer-motion";
import {
  ArrowUpDown,
  BookOpen,
  Crop,
  Eraser,
  Eye,
  FilePlus2,
  FileX2,
  Heart,
  History,
  ImagePlus,
  LayoutTemplate,
  MessageCircle,
  Palette,
  Trash2,
  X,
} from "lucide-react";
import { getProProjectEditPath } from "@photos/shared";
import { trpc } from "@/locales/lib/trpc";
import { FilterCirclesIcon } from "@/components/pages/PrintUnit/Editor/FilterCirclesIcon";

import styles from "./ProjectActivityModal.module.css";

type Props = {
  orderId: string;
  /** Which product this order actually is — the two source product types
   * this modal covers differ enough in how a target print/page can (or
   * can't) be resolved that most of this component's own rendering
   * branches on it: PHOTO_PRINT fetches printInfo.get to build "Print N"
   * labels/links (renderPrintRef); BOOK skips that fetch entirely and
   * never renders a page reference at all (see this file's own module doc
   * comment for why — books have no stable per-page id to resolve a
   * "Page N" link against the way a print's own photoId does). */
  productType: "PHOTO_PRINT" | "BOOK";
  onClose: () => void;
  /** Present only when this modal is opened from inside the print editor
   * itself (PrintUnitEditorPage's own header/more-options Activity entry)
   * — a grid (and, for comment/favorite entries, the Comments & Likes
   * dialog) is actually mounted right there to jump within, so "Print N"
   * becomes a same-page action instead of a navigation: "highlight"
   * scrolls to and pulses that card (same behavior as the low-resolution
   * warning banner's own "Print N" links there), "comments"/"likes" opens
   * the Comments & Likes dialog browsed straight to that print's own
   * thread/likers tab. Omitted for ProProjectsPage's own instance (no
   * editor mounted there at all), which falls back to a real navigation
   * via getProProjectEditPath instead — see renderPrintRef below for the
   * branch. Doesn't go through this component's own handleClose/exit-
   * animation machinery — the caller is expected to close this modal
   * itself (immediately, no animation) as part of handling the jump, same
   * as a route change would just unmount it. */
  onOpenPrint?: (photoId: string, action: "comments" | "likes" | "highlight") => void;
  /** BOOK's own counterpart of onOpenPrint — present only when this modal
   * is opened from inside the book editor itself (PrintBookView's own
   * header/mobile-Options Activity entry), where a page grid (and, for
   * comment/like entries, the Comments panel — books have their own Likes
   * tab now too, see BookCommentsView's own threadView doc comment) is
   * actually mounted right there to jump within. "highlight" scrolls to and
   * pulses the page (renderPageRef below, PrintBookView's own
   * highlightPage); "comments"/"likes" both open the Comments panel browsed
   * straight to that target, just landing on a different tab
   * (PrintBookView's own commentsJumpTargetKey/commentsJumpView →
   * BookCommentsView's initialTargetKey/initialView). `pageIndex` here
   * means two different things depending on `action`, per BooksService.
   * logSaveActivity's own doc comment: a position-keyed page reference
   * ("frontCover"/"backCover"/0-based content index) for "highlight", or a
   * BookCommentsView `Target.key` ("frontCover"/"backCover"/"cover"/
   * "spread-N") for "comments"/"likes" — renderPageRef below parses
   * whichever convention `action` implies. Omitted for ProProjectsPage's
   * own instance, which falls back to a real navigation via
   * getProProjectEditPath instead, same as onOpenPrint's own fallback. */
  onOpenPage?: (pageIndex: string, action: "highlight" | "comments" | "likes") => void;
  /** "modal" (default): centered backdrop card on desktop — used by
   * ProProjectsPage's own instance. "panel": a right-docked slide-in panel
   * instead, `position: fixed` over the page rather than reflowing it —
   * used by PrintUnitEditorPage's own instance, so opening Activity
   * doesn't shift the print grid the way a centered modal's own layout
   * doesn't but reads oddly *inside* an already-busy editor. Mobile is
   * unaffected either way — both variants share the exact same bottom
   * sheet below max-width:1023px. */
  desktopLayout?: "modal" | "panel";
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

/**
 * Guest activity feed for a PHOTO_PRINT or BOOK order — "Yann commented on
 * Print 6", "Sarah liked Print 7", "A guest opened the shared link (view
 * only)" for prints; "Yann added a photo to Page 4", "Sarah changed the
 * layout of Page 9" for books (renderPageRef below — same "Page N"/"the
 * front cover"/"the back cover" naming as the book editor's own low-res
 * warning banner). Two mount points share this exact same component per
 * product type: ProProjectsPage's own per-card actions menu (project-level,
 * next to Comments/Share — no editor mounted there, so a "Print N"/"Page N"
 * reference is a real navigation via getProProjectEditPath) and each
 * editor's own header/more-options Activity entry (PrintUnitEditorPage for
 * prints, PrintBookView for books — inside the editor itself, where the
 * reference instead jumps/highlights in place, see onOpenPrint/onOpenPage's
 * own doc comments for the branch; PHOTO_PRINT additionally opens the
 * Comments & Likes dialog for comment/favorite entries, which BOOK doesn't
 * attempt — see onOpenPage's own doc comment for why). Same centered-card/
 * mobile-bottom-sheet chrome as ProjectCommentsModal (see its own identical
 * recipe) — read-only, so no input row, just the list.
 */
export const ProjectActivityModal = ({ orderId, productType, onClose, onOpenPrint, onOpenPage, desktopLayout = "modal" }: Props) => {
  const { t } = useTranslation(["pro", "print", "common"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const [isClosing, setIsClosing] = useState(false);
  const dragControls = useDragControls();

  const { data: printInfo } = trpc.printInfo.get.useQuery(
    { orderId },
    { enabled: productType === "PHOTO_PRINT" },
  );
  const { data: entries, isLoading } = trpc.orders.getActivity.useQuery({ orderId }, { refetchInterval: 20000 });

  // Same 1-based "Print N" numbering the editor itself uses (position
  // order, not raw array order — printInfoItems rows aren't guaranteed
  // pre-sorted by their own position column). Stays empty for a BOOK order
  // (printInfo.get itself is disabled above), which is exactly what makes
  // renderPrintRef's own `!n` fallback kick in for every entry there.
  const photoIdToPrintNumber: Record<string, number> = {};
  [...(printInfo?.items ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .forEach((item, i) => {
      photoIdToPrintNumber[item.photoId] = i + 1;
    });

  const editorPath = getProProjectEditPath(orderId, productType);

  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => onClose(), 240);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) handleClose();
  };

  const permissionLabel = (permission: "preview" | "edit" | "add_photos" | null | undefined) => {
    switch (permission) {
      case "edit":
        return t("activity.permission_edit", "full edit");
      case "add_photos":
        return t("activity.permission_add_photos", "add photos only");
      case "preview":
        return t("activity.permission_preview", "view only");
      default:
        return null;
    }
  };

  const renderPrintRef = (photoId: string | null, action: "comments" | "likes" | "highlight") => {
    const n = photoId ? photoIdToPrintNumber[photoId] : undefined;
    if (!n || !photoId) return <span>{t("activity.a_print", "a print")}</span>;
    if (onOpenPrint) {
      return (
        <button type="button" className={styles.printLink} onClick={() => onOpenPrint(photoId, action)}>
          {t("print:editor.print", "Print {{n}}", { n })}
        </button>
      );
    }
    return (
      <Link to={editorPath} className={styles.printLink} onClick={handleClose}>
        {t("print:editor.print", "Print {{n}}", { n })}
      </Link>
    );
  };

  /** BOOK's own counterpart of renderPrintRef — same click-to-jump split:
   * onOpenPage (only passed from inside the book editor, see its own doc
   * comment) scrolls to and pulses the page, or opens the Comments panel
   * (on the Comments or Likes tab) to it, depending on `action`; otherwise
   * falls back to a real navigation via editorPath, same as renderPrintRef's
   * own fallback. `pageIndex` itself means two different things depending
   * on `action` (see onOpenPage's own doc comment for why): for
   * "highlight" it's the position-keyed page reference BooksService.
   * logSaveActivity's own diff writes ("frontCover"/"backCover"/0-based
   * content index), labeled "the front/back cover" or "Page N" (1-based).
   * For "comments"/"likes" it's a BookCommentsView `Target.key` —
   * "frontCover"/"backCover" label the same way, "cover" (a combined
   * wraparound cover, front+spine+back as one physical piece) labels "the
   * cover", and "spread-N" labels "Page {{2N+1}}" — the *first* of that
   * spread's two facing pages, approximated without the book's own
   * offsetBefore (front-matter/paste-down pages a hardcover product can add
   * before page 1 — see orderGuestEvents.ts's own doc comment on why this
   * modal doesn't fetch full book data just to resolve that precisely):
   * exactly right for the common case (most products carry no such
   * offset), off by that offset's own amount for the rare ones that do —
   * the click still opens the *correct* thread regardless, since that goes
   * by `pageIndex` (the real target key), not by this label. Returns null
   * when pageIndex is missing/unparsable so callers can fall back to a
   * generic phrase instead of rendering nothing. */
  const renderPageRef = (
    pageIndex: string | null | undefined,
    action: "highlight" | "comments" | "likes" = "highlight",
  ) => {
    const isTargetKeyed = action === "comments" || action === "likes";
    let label: string | null = null;
    if (pageIndex === "frontCover") label = t("activity.front_cover", "the front cover");
    else if (pageIndex === "backCover") label = t("activity.back_cover", "the back cover");
    else if (isTargetKeyed && pageIndex === "cover") label = t("activity.the_cover", "the cover");
    else if (isTargetKeyed && pageIndex?.startsWith("spread-")) {
      const spreadIndex = Number(pageIndex.slice("spread-".length));
      if (Number.isFinite(spreadIndex)) label = t("activity.page_n", "Page {{n}}", { n: spreadIndex * 2 + 1 });
    } else if (action === "highlight" && pageIndex != null && Number.isFinite(Number(pageIndex))) {
      label = t("activity.page_n", "Page {{n}}", { n: Number(pageIndex) + 1 });
    }
    if (label == null || pageIndex == null) return null;
    if (onOpenPage) {
      return (
        <button type="button" className={styles.printLink} onClick={() => onOpenPage(pageIndex, action)}>
          {label}
        </button>
      );
    }
    return (
      <Link to={editorPath} className={styles.printLink} onClick={handleClose}>
        {label}
      </Link>
    );
  };

  /** delete_page's own label — never a link, unlike every other page-scoped
   * type: the page(s) it names are gone by the time this row renders, so
   * there's nothing left for a click to scroll to/highlight or navigate
   * into (BooksService.deletePagesByShare's own doc comment). Pages delete
   * in pairs, one event for the whole delete (not one per page — same doc
   * comment), so `pageIndex` is a comma-joined list of 0-based content
   * indices ("5,6") rather than a single one; both are named together
   * ("Page 5 and Page 6"), not as two separate activity rows. */
  const renderDeletedPagesLabel = (pageIndex: string | null | undefined) => {
    if (pageIndex == null) return null;
    const labels = pageIndex
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        if (part === "frontCover") return t("activity.front_cover", "the front cover");
        if (part === "backCover") return t("activity.back_cover", "the back cover");
        const n = Number(part);
        return Number.isFinite(n) ? t("activity.page_n", "Page {{n}}", { n: n + 1 }) : null;
      })
      .filter((label): label is string => label != null);
    if (labels.length === 0) return null;
    return <span>{labels.join(` ${t("activity.and", "and")} `)}</span>;
  };

  const entryMeta = (
    entry: NonNullable<typeof entries>[number],
    name: string,
  ): { icon: React.ReactNode; iconClass: string; content: React.ReactNode } => {
    switch (entry.type) {
      case "comment": {
        const bookPageRef = productType === "BOOK" ? renderPageRef(entry.pageIndex, "comments") : null;
        return {
          icon: <MessageCircle size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_comment,
          content:
            productType === "BOOK" ? (
              <>{name} {t("activity.commented_on", "commented on")} {bookPageRef ?? t("activity.the_book", "the book")}</>
            ) : (
              <>{name} {t("activity.commented_on", "commented on")} {renderPrintRef(entry.photoId, "comments")}</>
            ),
        };
      }
      case "favorite": {
        const bookPageRef = productType === "BOOK" ? renderPageRef(entry.pageIndex, "likes") : null;
        return {
          icon: <Heart size={12} strokeWidth={2.5} fill="currentColor" />,
          iconClass: styles.entryIcon_liked,
          content:
            productType === "BOOK" ? (
              <>{name} {t("activity.liked_verb", "liked")} {bookPageRef ?? t("activity.a_page", "a page")}</>
            ) : (
              <>{name} {t("activity.liked_verb", "liked")} {renderPrintRef(entry.photoId, "likes")}</>
            ),
        };
      }
      case "add_photo": {
        const pageRef = productType === "BOOK" ? renderPageRef(entry.pageIndex) : null;
        return {
          icon: <ImagePlus size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_added,
          content:
            productType === "BOOK" ? (
              <>{name} {t("activity.added_photo_to", "added a photo to")} {pageRef ?? t("activity.a_page", "a page")}</>
            ) : (
              <>{name} {t("activity.added_verb", "added")} {renderPrintRef(entry.photoId, "highlight")}</>
            ),
        };
      }
      case "remove_photo": {
        const pageRef = productType === "BOOK" ? renderPageRef(entry.pageIndex) : null;
        return {
          icon: <Trash2 size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_removed,
          content:
            productType === "BOOK" ? (
              <>{name} {t("activity.removed_photo_from", "removed a photo from")} {pageRef ?? t("activity.a_page", "a page")}</>
            ) : (
              <>{name} {t("activity.removed_verb", "removed")} {renderPrintRef(entry.photoId, "highlight")}</>
            ),
        };
      }
      case "edit_crop": {
        const pageRef = productType === "BOOK" ? renderPageRef(entry.pageIndex) : null;
        return {
          icon: <Crop size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_edited,
          content:
            productType === "BOOK" ? (
              <>{name} {t("activity.edited_crop_on", "changed a crop on")} {pageRef ?? t("activity.a_page", "a page")}</>
            ) : (
              <>{name} {t("activity.edited_crop", "changed the crop on")} {renderPrintRef(entry.photoId, "highlight")}</>
            ),
        };
      }
      case "edit_filter": {
        const pageRef = productType === "BOOK" ? renderPageRef(entry.pageIndex) : null;
        return {
          icon: <FilterCirclesIcon size={12} />,
          iconClass: styles.entryIcon_edited,
          content:
            productType === "BOOK" ? (
              <>{name} {t("activity.edited_filter_on", "changed a filter on")} {pageRef ?? t("activity.a_page", "a page")}</>
            ) : (
              <>{name} {t("activity.edited_filter", "changed the filter on")} {renderPrintRef(entry.photoId, "highlight")}</>
            ),
        };
      }
      case "edit_layout": {
        const pageRef = productType === "BOOK" ? renderPageRef(entry.pageIndex) : null;
        return {
          icon: <LayoutTemplate size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_edited,
          content:
            productType === "BOOK" ? (
              <>{name} {t("activity.edited_layout_of", "changed the layout of")} {pageRef ?? t("activity.a_page", "a page")}</>
            ) : (
              <>{name} {t("activity.edited_layout", "changed the layout on")} {renderPrintRef(entry.photoId, "highlight")}</>
            ),
        };
      }
      case "reorder":
        return {
          icon: <ArrowUpDown size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_reordered,
          content:
            productType === "BOOK" ? (
              <>{name} {t("activity.reordered_pages", "reordered the pages")}</>
            ) : (
              <>{name} {t("activity.reordered", "reordered the prints")}</>
            ),
        };
      // BOOK-only, from here down (see orderGuestEvents.ts's own doc
      // comment).
      case "add_page": {
        const pageRef = renderPageRef(entry.pageIndex);
        return {
          icon: <FilePlus2 size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_added,
          content: pageRef ? (
            <>{name} {t("activity.added_pages_after", "added pages after")} {pageRef}</>
          ) : (
            <>{name} {t("activity.added_pages", "added pages")}</>
          ),
        };
      }
      case "delete_page": {
        const pagesLabel = renderDeletedPagesLabel(entry.pageIndex);
        return {
          icon: <FileX2 size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_removed,
          content: pagesLabel ? (
            <>{name} {t("activity.deleted_page", "deleted")} {pagesLabel}</>
          ) : (
            <>{name} {t("activity.removed_pages", "removed pages")}</>
          ),
        };
      }
      case "clear_all_pages":
        return {
          icon: <Eraser size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_removed,
          content: <>{name} {t("activity.cleared_all_pages", "cleared all the pages")}</>,
        };
      case "change_paper_finish":
        return {
          icon: <Palette size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_edited,
          content: <>{name} {t("activity.changed_paper_finish", "changed the paper finish")}</>,
        };
      case "change_product":
        return {
          icon: <BookOpen size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_edited,
          content: <>{name} {t("activity.changed_product", "changed the book format")}</>,
        };
      case "edit_page": {
        const pageRef = renderPageRef(entry.pageIndex);
        return {
          icon: <LayoutTemplate size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_edited,
          content: pageRef ? (
            <>{name} {t("activity.edited_page_ref", "edited")} {pageRef}</>
          ) : (
            <>{name} {t("activity.edited_page", "edited a page")}</>
          ),
        };
      }
      case "opened_link": {
        const perm = permissionLabel(entry.permission);
        return {
          icon: <Eye size={12} strokeWidth={2.5} />,
          iconClass: styles.entryIcon_opened,
          content: (
            <>
              {name} {t("activity.opened_link", "opened the shared link")}
              {perm && <span className={styles.entryPermission}> ({perm})</span>}
            </>
          ),
        };
      }
    }
  };

  const list = (
    <div className={styles.list}>
      {isLoading ? (
        <p className={styles.emptyHint}>{t("activity.loading", "Loading…")}</p>
      ) : entries && entries.length > 0 ? (
        entries.map((entry, i) => {
          const name = entry.guestName?.trim() || t("activity.anonymous", "Guest");
          const { icon, iconClass, content } = entryMeta(entry, name);
          return (
            <div key={`${entry.type}-${entry.photoId}-${entry.createdAt}-${i}`} className={styles.entry}>
              <div className={styles.avatar}>{getInitials(name)}</div>
              <div className={styles.entryBody}>
                <span className={styles.entryText}>
                  <span className={`${styles.entryIcon} ${iconClass}`}>{icon}</span>
                  {content}
                </span>
                <span className={styles.entryDate}>{formatDate(new Date(entry.createdAt))}</span>
              </div>
            </div>
          );
        })
      ) : (
        <p className={styles.emptyHint}>{t("activity.empty", "No activity yet.")}</p>
      )}
    </div>
  );

  const header = (
    <span className={styles.headerTitle}>
      <History size={17} strokeWidth={2} />
      {t("activity.title", "Activity")}
    </span>
  );

  if (isMobile) {
    return createPortal(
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
        >
          <div className={styles.mobileSheetHandle} onPointerDown={(e) => dragControls.start(e)} />
          <div className={styles.header}>
            {header}
            <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label={t("close", "Close")}>
              <X size={18} />
            </button>
          </div>
          {list}
        </motion.div>
      </>,
      document.body,
    );
  }

  if (desktopLayout === "panel") {
    return createPortal(
      <>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: isClosing ? 0 : 1 }}
          transition={{ duration: 0.2, ease: "easeInOut" }}
          className={styles.desktopPanelOverlay}
          onClick={handleClose}
          aria-hidden
        />
        <motion.div
          initial={{ x: "100%" }}
          animate={{ x: isClosing ? "100%" : 0 }}
          transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
          className={styles.desktopPanel}
          role="dialog"
          aria-modal="true"
        >
          <div className={styles.header}>
            {header}
            <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label={t("close", "Close")}>
              <X size={18} />
            </button>
          </div>
          {list}
        </motion.div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div className={styles.backdrop} onClick={handleBackdropClick}>
      <div className={styles.modal} role="dialog" aria-modal="true">
        <div className={styles.header}>
          {header}
          <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label={t("close", "Close")}>
            <X size={18} />
          </button>
        </div>
        {list}
      </div>
    </div>,
    document.body,
  );
};
