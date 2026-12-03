import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, AnimatePresence, useDragControls } from "framer-motion";
import { Plus, Pencil, Copy, Trash2, MoreVertical, Share2, Images, MessageCircleHeart, History, X } from "lucide-react";
import { getProProjectEditPath, isProCreatableProductType } from "@photos/shared";
import { Skeleton, Illustrations } from "@/components/atoms";
import {
  PageHeader,
  EmptyPage,
  CreateClientProductModal,
  ConfirmDeleteModal,
  RenameProjectModal,
  ShareBookModal,
  ShareOrderModal,
  ClientSearchSelect,
  ProjectCommentsModal,
  ProjectActivityModal,
} from "@/components/molecules";
import { OrderCoverThumb } from "@/components/pages/shared/OrderCoverThumb";
import { trpc } from "@/locales/lib/trpc";

import styles from "./ProProjectsPage.module.css";

// The list is server-sorted by updatedAt desc, so a new card (e.g. from
// "Duplicate") lands at the top and pushes every other card down a slot in
// the same instant. Animating that reflow ("layout") fights the entering
// card's own fade and reads as a glitchy overlap, so cards don't animate
// their reflow at all — only the entering/exiting card itself fades, in
// its already-final slot.
const cardEnterExit = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0, transition: { duration: 0.15 } },
  transition: { duration: 0.25, ease: "easeOut" },
} as const;

type Project = {
  id: string;
  title: string | null;
  status: string;
  albumId: string | null;
  product?: { name: string; type: string } | null;
  client?: { id: string; name: string } | null;
  bookId?: string | null;
  share?: { token: string } | null;
  photoCount?: number;
  commentCount?: number;
  activityCount?: number;
};

function projectDisplayTitle(project: Project, fallback: string) {
  if (project.title?.trim()) return project.title;
  if (project.client && project.product) {
    return `${project.client.name} — ${project.product.name}`;
  }
  return project.product?.name ?? fallback;
}

function productTypeLabel(type: string | undefined, t: (key: string, fallback: string) => string) {
  if (type === "BOOK") return t("product_book", "Photo book");
  if (type === "PHOTO_PRINT") return t("product_prints", "Photo prints");
  return type ?? "—";
}

type ProjectActionsMenuProps = {
  canDelete: boolean;
  canDuplicate: boolean;
  isDuplicating: boolean;
  isOpen: boolean;
  albumHref: string | null;
  onToggle: () => void;
  onClose: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onShare: () => void;
  onComments: () => void;
  commentCount: number;
  /** PHOTO_PRINT projects that have actually been shared at least once —
      no share link means no guest could ever have left any activity, so
      the item stays hidden rather than opening onto a permanently-empty
      feed (see the call sites' own `!project.share` check). Activity also
      has no dedicated desktop icon button of its own (unlike View album/
      Comments/Share), it only ever lives in this menu on both desktop and
      mobile, so hideActivityItem doesn't share the other hide* flags'
      "desktop has its own button elsewhere" reasoning below. */
  onActivity: () => void;
  activityCount: number;
  hideActivityItem?: boolean;
  /** Desktop gives "View album", "Comments" and "Share" their own dedicated
      icon buttons next to this menu, so this menu only needs to carry the
      rest — mobile has no room for that, so it keeps every action here. */
  hideAlbumItem?: boolean;
  hideShareItem?: boolean;
  hideCommentsItem?: boolean;
  /** "dropdown" (default): small anchored menu, used on desktop. "sheet":
      a full bottom panel — same recipe as AlbumPage's "more options" sheet
      — used on mobile instead, where an anchored dropdown read as cramped/
      position-glitchy. */
  variant?: "dropdown" | "sheet";
};

const ProjectActionsMenu = ({
  canDelete,
  canDuplicate,
  isDuplicating,
  isOpen,
  albumHref,
  onToggle,
  onClose,
  onRename,
  onDuplicate,
  onDelete,
  onShare,
  onComments,
  commentCount,
  onActivity,
  activityCount,
  hideActivityItem,
  hideAlbumItem,
  hideShareItem,
  hideCommentsItem,
  variant = "dropdown",
}: ProjectActionsMenuProps) => {
  const { t } = useTranslation("pro");
  // Desktop and mobile each mount their own ProjectActionsMenu instance
  // (different item sets — see hideAlbumItem/hideShareItem above), sharing
  // one openMenuId in the parent. That means BOTH instances see isOpen=true
  // at once, whichever button was actually clicked — CSS hides the other
  // instance's wrapper div, but the sheet variant renders via createPortal
  // straight to document.body, which completely escapes that hidden
  // ancestor. Without this real viewport check, opening the desktop
  // dropdown would also portal the mobile sheet on top of it. Matches the
  // 1023px breakpoint .desktopActions/.mobileActions already switch on
  // (matches MainLayout's own shell breakpoint — see its own doc).
  const isMobileViewport = useMedia("(max-width: 1023px)");
  const [isClosing, setIsClosing] = useState(false);
  const dragControls = useDragControls();
  const menuWrapperRef = useRef<HTMLDivElement>(null);

  // Sheet variant only: slide out before actually unmounting (same recipe
  // as AlbumPage's "more options" sheet) — the dropdown variant closes
  // immediately since it has no exit animation to wait for.
  const handleClose = () => {
    if (variant !== "sheet") {
      onClose();
      return;
    }
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      onClose();
      setIsClosing(false);
    }, 240);
  };

  // Dropdown variant only — used to be a full-viewport .menuOverlay div
  // (position:fixed + onClick), but MainLayout wraps every routed page in
  // its own motion.div, which silently becomes the containing block for a
  // position:fixed descendant instead of the real viewport (same gotcha
  // PrintUnitSidebar.module.css's own .desktopPanel doc comment already
  // hit) — the overlay ended up scoped to that box, not the actual
  // viewport, so a click genuinely outside the menu but outside that box
  // too never reached it and the menu never closed. A real outside-click
  // listener sidesteps the whole containing-block question, same recipe
  // ClientSearchSelect/TypeFilterDropdown already use. Sheet variant
  // doesn't need this — its own overlay renders via createPortal straight
  // to document.body, clear of any transformed ancestor.
  //
  // isMobileViewport is also part of this guard, not just `variant !==
  // "dropdown"` — both instances share one openMenuId in the parent (see
  // this component's own doc comment above), so opening the mobile sheet
  // sets isOpen=true on the *desktop* dropdown instance too, even though
  // it's only CSS-hidden on a mobile viewport, not unmounted. Without this
  // check, that hidden instance's own listener still fired on every click
  // inside the sheet (portaled to document.body, so never inside this
  // instance's own menuWrapperRef either way) and closed both instances —
  // confirmed live as "tapping any item in the mobile sheet closes it
  // immediately, before its own onClick handler's action even runs".
  useEffect(() => {
    if (!isOpen || variant !== "dropdown" || isMobileViewport) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!menuWrapperRef.current?.contains(e.target as Node)) handleClose();
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, variant, isMobileViewport]);

  const items = (
    <>
      {!hideAlbumItem && albumHref && (
        <li role="none">
          <Link to={albumHref} className={styles.menuItem} role="menuitem" onClick={handleClose}>
            <Images size={16} strokeWidth={2} />
            {t("view_album", "View album")}
          </Link>
        </li>
      )}
      <li role="none">
        <button
          type="button"
          className={styles.menuItem}
          role="menuitem"
          onClick={() => {
            handleClose();
            onRename();
          }}
        >
          <Pencil size={16} strokeWidth={2} />
          {t("rename_project", "Rename")}
        </button>
      </li>
      {!hideShareItem && (
        <li role="none">
          <button
            type="button"
            className={styles.menuItem}
            role="menuitem"
            onClick={() => {
              handleClose();
              onShare();
            }}
          >
            <Share2 size={16} strokeWidth={2} />
            {t("share_project", "Share")}
          </button>
        </li>
      )}
      {!hideCommentsItem && (
        <li role="none">
          <button
            type="button"
            className={styles.menuItem}
            role="menuitem"
            onClick={() => {
              handleClose();
              onComments();
            }}
          >
            <MessageCircleHeart size={16} strokeWidth={2} />
            {t("view_comments", "Comments & Likes")}
            {commentCount > 0 && <span className={styles.menuItemBadge}>{commentCount}</span>}
          </button>
        </li>
      )}
      {!hideActivityItem && (
        <li role="none">
          <button
            type="button"
            className={styles.menuItem}
            role="menuitem"
            onClick={() => {
              handleClose();
              onActivity();
            }}
          >
            <History size={16} strokeWidth={2} />
            {t("view_activity", "Activity")}
            {activityCount > 0 && <span className={styles.menuItemBadge}>{activityCount}</span>}
          </button>
        </li>
      )}
      {canDuplicate && (
        <li role="none">
          <button
            type="button"
            className={styles.menuItem}
            role="menuitem"
            disabled={isDuplicating}
            onClick={() => {
              handleClose();
              onDuplicate();
            }}
          >
            <Copy size={16} strokeWidth={2} />
            {t("duplicate_project", "Duplicate")}
          </button>
        </li>
      )}
      {canDelete && (
        <li role="none">
          <button
            type="button"
            className={`${styles.menuItem} ${styles.menuItem_danger}`}
            role="menuitem"
            onClick={() => {
              handleClose();
              onDelete();
            }}
          >
            <Trash2 size={16} strokeWidth={2} />
            {t("delete_project", "Delete")}
          </button>
        </li>
      )}
    </>
  );

  return (
    <div className={styles.menuWrapper} ref={menuWrapperRef}>
      <button
        type="button"
        className={styles.menuBtn}
        onClick={onToggle}
        aria-label={t("project_actions", "Project actions")}
        aria-expanded={isOpen}
        aria-haspopup="menu"
      >
        <MoreVertical size={20} strokeWidth={2} />
      </button>

      {isOpen && variant === "dropdown" && !isMobileViewport && (
        <ul className={styles.menu} role="menu">
          {items}
        </ul>
      )}

      {isOpen && variant === "sheet" && isMobileViewport &&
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
              aria-labelledby="project-actions-title"
            >
              <div
                className={styles.mobileSheetHandle}
                onPointerDown={(e) => dragControls.start(e)}
              />
              <div className={styles.mobileSheetHeader}>
                <span id="project-actions-title" className={styles.mobileSheetTitle}>
                  {t("project_actions", "Project actions")}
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
    </div>
  );
};

export const ProProjectsPage = () => {
  const { t } = useTranslation(["pro", "common"]);
  const utils = trpc.useUtils();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(false);
  // Resets on remount (no localStorage) — the hint's own condition
  // (!clients?.length) already makes it self-resolving the moment a client
  // gets added, so there's nothing meaningful left to remember once it's
  // gone for that reason; dismissing it early is just "not now", not a
  // permanent preference.
  const [hintDismissed, setHintDismissed] = useState(false);
  const [renameProject, setRenameProject] = useState<Project | null>(null);
  const [deleteProject, setDeleteProject] = useState<Project | null>(null);
  const [shareProject, setShareProject] = useState<Project | null>(null);
  const [commentsProject, setCommentsProject] = useState<Project | null>(null);
  // PHOTO_PRINT and BOOK projects only — ProjectActionsMenu's own Activity
  // item is hidden for every other product type (see hideActivityItem below).
  const [activityProject, setActivityProject] = useState<Project | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const { data: projects, isLoading } = trpc.pro.projects.list.useQuery();

  const { data: clients } = trpc.pro.clients.list.useQuery();
  
  const deleteMutation = trpc.pro.projects.delete.useMutation({
    onSuccess: () => {
      utils.pro.projects.list.invalidate();
      setDeleteProject(null);
    },
  });

  const duplicateMutation = trpc.pro.projects.duplicate.useMutation({
    onSuccess: () => utils.pro.projects.list.invalidate(),
  });

  // Same status set/labels as the orders pages (OrderDetailPage) — a client
  // project is just an order under the hood, so its status badge should
  // read the same way everywhere in the app.
  const STATUS_LABELS: Record<string, string> = {
    CREATING: t("common:dashboard.status.creating", "Draft"),
    CONFIRMED: t("common:dashboard.status.confirmed", "Confirmed"),
    PROCESSING: t("common:dashboard.status.processing", "Processing"),
    SUBMITTED: t("common:dashboard.status.submitted", "Submitted"),
    PRINTING: t("common:dashboard.status.printing", "Printing"),
    SHIPPED: t("common:dashboard.status.shipped", "Shipped"),
    DELIVERED: t("common:dashboard.status.delivered", "Delivered"),
    FAILED: t("common:dashboard.status.failed", "Failed"),
    CANCELLED: t("common:dashboard.status.cancelled", "Cancelled"),
  };

  const statusFilter = searchParams.get("status") ?? "";
  const clientFilter = searchParams.get("client") ?? "";

  const setFilter = (key: "status" | "client", value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const filteredProjects = (projects ?? []).filter((project) => {
    if (statusFilter && project.status !== statusFilter) return false;
    if (clientFilter && project.client?.id !== clientFilter) return false;
    return true;
  });

  // Same chip pattern as OrdersPage — only offer statuses that actually
  // occur, same as that page does, instead of the full fixed vocabulary.
  const presentStatuses = Array.from(
    new Set((projects ?? []).map((p) => p.status)),
  ).filter(Boolean);

  return (
    <div className={styles.page}>
      <PageHeader
        title={t("projects_title", "Projects")}
        subtitle={t("projects_sub", "Manage client creation")}
      >
        <button
          type="button"
          className={styles.createBtn}
          onClick={() => setShowCreate(true)}
          disabled={!clients?.length}
        >
          <Plus size={18} strokeWidth={2} />
          {t("new_project", "New project")}
        </button>
      </PageHeader>

      {isLoading ? (
        <div className={styles.content}>
          <div className={styles.filters}>
            <div className={styles.statusChips}>
              {/* Static, and doesn't need `projects` to work — clearing the
                  status filter is a no-op until data arrives anyway. The
                  per-status chips next to it can't render for real without
                  knowing which statuses actually occur, so those stay
                  skeletons. */}
              <button
                type="button"
                className={`${styles.filterChip} ${styles.filterChip_on}`}
                onClick={() => setFilter("status", "")}
              >
                {t("filter_status_all", "All statuses")}
              </button>
              <Skeleton height={34} width={85} borderRadius="var(--gb-radius-pill)" />
              <Skeleton height={34} width={68} borderRadius="var(--gb-radius-pill)" />
            </div>
            <div className={styles.clientFilter}>
              <ClientSearchSelect
                clients={[]}
                value=""
                onChange={() => {}}
                label={t("filter_client", "Client")}
                compact
                disabled
              />
            </div>
          </div>
          <ul className={styles.list}>
            {Array.from({ length: 5 }, (_, i) => (
              <li className={styles.card} key={i}>
                <Skeleton className={styles.cardCover} width={76} height={76} borderRadius="var(--gb-radius-sm)" />
                <div className={styles.cardBody}>
                  <Skeleton height={16} width="55%" />
                  <Skeleton height={11} width="35%" style={{ marginTop: 8 }} />
                  <Skeleton height={20} width={80} borderRadius="var(--gb-radius-pill)" style={{ marginTop: 8 }} />
                </div>

                {/* Static chrome — icons/menu never change, only the title/
                    type/status above are waiting on data — so these render
                    for real, just non-interactive until the real project
                    backs them. "View album" is skipped: it only shows up
                    when the project actually has one, which isn't known
                    yet. */}
                <div className={styles.desktopActions}>
                  <button type="button" className={styles.iconBtn} disabled aria-hidden tabIndex={-1}>
                    <MessageCircleHeart size={21} strokeWidth={2} />
                  </button>
                  <button type="button" className={styles.iconBtn} disabled aria-hidden tabIndex={-1}>
                    <Share2 size={16} strokeWidth={2} />
                  </button>
                  <span className={styles.actionsDivider} />
                  <button type="button" className={styles.menuBtn} disabled aria-hidden tabIndex={-1}>
                    <MoreVertical size={20} strokeWidth={2} />
                  </button>
                </div>
                <div className={styles.mobileActions}>
                  <button type="button" className={styles.menuBtn} disabled aria-hidden tabIndex={-1}>
                    <MoreVertical size={20} strokeWidth={2} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
      <div className={styles.content}>
        {!clients?.length && !hintDismissed && (
          <div className={styles.createHintBanner}>
            <p className={styles.createHintText}>
              {t("add_client_first", "Add a client first to create a project.")}{" "}
              <Link to="/pro/clients" className={styles.createHintLink}>
                {t("go_to_clients", "Go to Clients")}
              </Link>
            </p>
            <button
              type="button"
              className={styles.createHintClose}
              onClick={() => setHintDismissed(true)}
              aria-label={t("close", "Close")}
            >
              <X size={16} strokeWidth={2} />
            </button>
          </div>
        )}

        {projects && projects.length > 0 && (
          <div className={styles.filters}>
            <div className={styles.statusChips}>
              <button
                type="button"
                className={`${styles.filterChip} ${statusFilter === "" ? styles.filterChip_on : ""}`}
                onClick={() => setFilter("status", "")}
              >
                {t("filter_status_all", "All statuses")}
              </button>
              {presentStatuses.map((status) => {
                const isActive = statusFilter === status;
                const badgeClass = styles[`badge_${status.toLowerCase()}` as keyof typeof styles];
                return (
                  <button
                    key={status}
                    type="button"
                    className={`${styles.filterChip} ${isActive ? styles.filterChip_on : ""} ${isActive && badgeClass ? badgeClass : ""}`}
                    onClick={() => setFilter("status", status)}
                  >
                    {STATUS_LABELS[status] ?? status}
                  </button>
                );
              })}
            </div>

            <div className={styles.clientFilter}>
              <ClientSearchSelect
                clients={clients ?? []}
                value={clientFilter}
                onChange={(id) => setFilter("client", id)}
                label={t("filter_client", "Client")}
                compact
              />
            </div>
          </div>
        )}

        {filteredProjects.length > 0 ? (
          <ul className={styles.list}>
            <AnimatePresence initial={false} mode="popLayout">
            {filteredProjects.map((project) => {
              const productType = project.product?.type;
              // A client project with no product at all is a PHOTO_PRINT
              // draft still waiting on a format choice (see ProService's
              // createClientPrintDraft — BOOK always has a product the
              // moment its own order exists, so this is the only way a
              // listed project ends up here) — routed back to the same
              // format picker CreateClientProductModal's own "Skip, go to
              // the editor" sends a fresh one through, passing this
              // project's existing orderId so a chosen format updates it
              // instead of creating a second, orphaned order.
              const editPath = productType
                ? isProCreatableProductType(productType)
                  ? getProProjectEditPath(project.id, productType, project.albumId)
                  : `/orders/${project.id}`
                : `/print/unit?albumId=${project.albumId ?? ""}&clientId=${project.client?.id ?? ""}&orderId=${project.id}`;
              const displayTitle = projectDisplayTitle(
                project,
                t("project_fallback", "Client project"),
              );
              // Duplicating and deleting both operate on draft state server-side
              // (OrdersService.duplicateDraft throws "Only draft orders can be
              // duplicated" otherwise) — a submitted project can do neither.
              const isDraft = project.status === "CREATING";

              const isMenuOpen = openMenuId === project.id;
              const statusKey = project.status.toLowerCase();
              const badgeClass = styles[`badge_${statusKey}` as keyof typeof styles];

              return (
                <motion.li
                  key={project.id}
                  className={`${styles.card} ${isMenuOpen ? styles.card_menuOpen : ""}`}
                  {...cardEnterExit}
                >
                  {/* The whole card navigates — covers it edge-to-edge,
                      sitting under the action buttons (which get their own
                      stacking context, see .module.css) so those stay
                      independently clickable instead of being swallowed.
                      This is also the only keyboard/screen-reader-reachable
                      way into the project now that there's no visible arrow
                      button, so it gets a real accessible name instead of
                      being hidden from the a11y tree. */}
                  <Link
                    to={editPath}
                    className={styles.cardLink}
                    aria-label={displayTitle}
                  />
                  <div className={styles.cardCover}>
                    <OrderCoverThumb order={project} />
                  </div>
                  <div className={styles.cardBody}>
                    <p className={styles.cardTitle}>{displayTitle}</p>
                    <p className={styles.cardProductType}>
                      {productTypeLabel(productType ?? "PHOTO_PRINT", t)}
                      {project.client ? ` - ${project.client.name}` : ""}
                    </p>
                    <span className={`${styles.statusBadge} ${badgeClass ?? ""}`}>
                      {STATUS_LABELS[project.status] ?? project.status}
                    </span>
                    {project.share && (
                      <span className={styles.shareBadge}>
                        <Share2 size={11} strokeWidth={2.5} />
                        {t("shared", "Shared")}
                      </span>
                    )}
                  </div>

                  {/* Desktop: only the three most-used actions get their own
                      button — everything else (rename/duplicate/delete)
                      moves into the same "..." menu mobile uses, so a row
                      no longer needs up to six separate icon buttons. */}
                  <div className={styles.desktopActions}>
                    {project.albumId && (
                      <Link
                        to={`/albums/${project.albumId}`}
                        className={`${styles.iconBtn} ${styles.tooltipTrigger}`}
                        aria-label={t("view_album", "View album")}
                        data-tooltip={t("view_album", "View album")}
                      >
                        <Images size={16} strokeWidth={2} />
                        {!!project.photoCount && (
                          <span className={styles.iconBtnBadge}>{project.photoCount}</span>
                        )}
                      </Link>
                    )}
                    <button
                      type="button"
                      className={`${styles.iconBtn} ${styles.tooltipTrigger}`}
                      aria-label={t("view_comments", "Comments & Likes")}
                      data-tooltip={t("view_comments", "Comments & Likes")}
                      onClick={() => setCommentsProject(project)}
                    >
                      <MessageCircleHeart size={21} strokeWidth={2} />
                      {!!project.commentCount && (
                        <span className={styles.iconBtnBadge}>{project.commentCount}</span>
                      )}
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={t("share_project", "Share")}
                      onClick={() => setShareProject(project)}
                    >
                      <Share2 size={16} strokeWidth={2} />
                    </button>
                    {/* Same grouping recipe as AlbumPage's header: separates
                        "act on this project directly" (view album/comments/
                        share) from the "..." catch-all instead of four
                        same-weight buttons in a row. */}
                    <span className={styles.actionsDivider} />
                    <ProjectActionsMenu
                      canDelete={isDraft}
                      canDuplicate={isDraft}
                      isDuplicating={
                        duplicateMutation.isPending &&
                        duplicateMutation.variables?.orderId === project.id
                      }
                      isOpen={isMenuOpen}
                      albumHref={project.albumId ? `/albums/${project.albumId}` : null}
                      hideAlbumItem
                      hideShareItem
                      hideCommentsItem
                      onToggle={() =>
                        setOpenMenuId((id) => (id === project.id ? null : project.id))
                      }
                      onClose={() => setOpenMenuId(null)}
                      onRename={() => setRenameProject(project)}
                      onShare={() => setShareProject(project)}
                      onComments={() => setCommentsProject(project)}
                      commentCount={project.commentCount ?? 0}
                      onActivity={() => setActivityProject(project)}
                      activityCount={project.activityCount ?? 0}
                      hideActivityItem={
                        (project.product?.type !== "PHOTO_PRINT" && project.product?.type !== "BOOK") ||
                        !project.share
                      }
                      onDuplicate={() => duplicateMutation.mutate({ orderId: project.id })}
                      onDelete={() => setDeleteProject(project)}
                    />
                  </div>

                  {/* Mobile: same "more options" bottom sheet as AlbumPage,
                      carrying every action (including View album/Share)
                      since there's no room for dedicated buttons at this
                      width. */}
                  <div className={styles.mobileActions}>
                    <ProjectActionsMenu
                      variant="sheet"
                      canDelete={isDraft}
                      canDuplicate={isDraft}
                      isDuplicating={
                        duplicateMutation.isPending &&
                        duplicateMutation.variables?.orderId === project.id
                      }
                      isOpen={isMenuOpen}
                      albumHref={project.albumId ? `/albums/${project.albumId}` : null}
                      onToggle={() =>
                        setOpenMenuId((id) => (id === project.id ? null : project.id))
                      }
                      onClose={() => setOpenMenuId(null)}
                      onRename={() => setRenameProject(project)}
                      onShare={() => setShareProject(project)}
                      onComments={() => setCommentsProject(project)}
                      commentCount={project.commentCount ?? 0}
                      onActivity={() => setActivityProject(project)}
                      activityCount={project.activityCount ?? 0}
                      hideActivityItem={
                        (project.product?.type !== "PHOTO_PRINT" && project.product?.type !== "BOOK") ||
                        !project.share
                      }
                      onDuplicate={() => duplicateMutation.mutate({ orderId: project.id })}
                      onDelete={() => setDeleteProject(project)}
                    />
                  </div>
                </motion.li>
              );
            })}
            </AnimatePresence>
          </ul>
        ) : projects && projects.length > 0 ? (
          <EmptyPage
            title={t("projects_no_match", "No projects match these filters.")}
            illustration={Illustrations.ProjectsEmpty}
          >
            <p className={styles.emptyHint}>
              {t("projects_no_match_hint", "Try a different status or client.")}
            </p>
          </EmptyPage>
        ) : (
          <EmptyPage
            title={t("projects_empty", "No client projects yet.")}
            illustration={Illustrations.ProjectsEmpty}
          >
            <p className={styles.emptyHint}>
              {t("projects_empty_hint", "Create a photo book or unit prints for a client.")}
            </p>
          </EmptyPage>
        )}
      </div>
      )}

      {showCreate && (
        <CreateClientProductModal onClose={() => setShowCreate(false)} />
      )}

      {renameProject && (
        <RenameProjectModal
          orderId={renameProject.id}
          initialTitle={projectDisplayTitle(
            renameProject,
            t("project_fallback", "Client project"),
          )}
          onClose={() => setRenameProject(null)}
        />
      )}

      {deleteProject && (
        <ConfirmDeleteModal
          title={t("delete_project_title", "Delete project?")}
          description={t(
            "delete_project_desc",
            "This will permanently delete this draft project, along with its album and all photos in it. This cannot be undone.",
          )}
          confirmLabel={t("delete_project", "Delete project")}
          isPending={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate({ orderId: deleteProject.id })}
          onClose={() => setDeleteProject(null)}
        />
      )}

      {shareProject && shareProject.product?.type === "BOOK" && shareProject.bookId && (
        <ShareBookModal
          bookId={shareProject.bookId}
          isLocked={shareProject.status !== "CREATING"}
          onClose={() => {
            setShareProject(null);
            utils.pro.projects.list.invalidate();
          }}
        />
      )}

      {shareProject && shareProject.product?.type !== "BOOK" && (
        <ShareOrderModal
          orderId={shareProject.id}
          isLocked={shareProject.status !== "CREATING"}
          onClose={() => {
            setShareProject(null);
            utils.pro.projects.list.invalidate();
          }}
        />
      )}

      {commentsProject && (
        <ProjectCommentsModal
          orderId={commentsProject.id}
          productType={
            commentsProject.product?.type === "BOOK" || commentsProject.product?.type === "PHOTO_PRINT"
              ? commentsProject.product.type
              : undefined
          }
          onClose={() => setCommentsProject(null)}
        />
      )}

      {activityProject && (
        <ProjectActivityModal
          orderId={activityProject.id}
          productType={activityProject.product?.type === "BOOK" ? "BOOK" : "PHOTO_PRINT"}
          onClose={() => setActivityProject(null)}
        />
      )}
    </div>
  );
};
