import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import {
  Check,
  ChevronDown,
  SlidersHorizontal,
  X,
  MessageCircle,
  Heart,
  ImagePlus,
  Trash2,
  Crop,
  LayoutTemplate,
  ArrowUpDown,
  Eye,
  FilePlus2,
  FileX2,
  Palette,
  BookOpen,
  Eraser,
} from "lucide-react";
import { Illustrations } from "@/components/atoms";
import { PageHeader, EmptyPage, ClientSearchSelect } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";
import { FilterCirclesIcon } from "@/components/pages/PrintUnit/Editor/FilterCirclesIcon";

import styles from "./ProActivityPage.module.css";

type ActivityType =
  | "comment"
  | "favorite"
  | "add_photo"
  | "remove_photo"
  | "edit_crop"
  | "edit_filter"
  | "edit_layout"
  | "reorder"
  | "opened_link"
  // BOOK-only, from here down — same types ProjectActivityModal handles
  // (see its own doc comment).
  | "add_page"
  | "delete_page"
  | "change_paper_finish"
  | "change_product"
  | "edit_page"
  | "clear_all_pages";

// Order matches how the type dropdown lists them — most guest-facing/common first.
const ACTIVITY_TYPES: ActivityType[] = [
  "comment",
  "favorite",
  "add_photo",
  "remove_photo",
  "edit_crop",
  "edit_filter",
  "edit_layout",
  "reorder",
  "add_page",
  "delete_page",
  "clear_all_pages",
  "change_paper_finish",
  "change_product",
  "edit_page",
  "opened_link",
];

function projectDisplayTitle(
  project: { title: string | null; client?: { name: string } | null; product?: { name: string } | null },
  fallback: string,
) {
  if (project.title?.trim()) return project.title;
  if (project.client && project.product) return `${project.client.name} — ${project.product.name}`;
  return project.product?.name ?? fallback;
}

function formatDate(date: Date) {
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Multi-select dropdown for the type filter — same open/close-on-outside-
 * click recipe as ClientSearchSelect, just a checkbox list instead of a
 * search combobox (there's only 9 fixed types, no need to search them).
 * Styled to sit alongside the client/project filters as one row of
 * dropdown-style controls, rather than the horizontal chip row this used
 * to be. */
const TypeFilterDropdown = ({
  types,
  selected,
  onToggle,
  onClear,
  typeLabel,
  typeIcon,
  disabled,
  openUpward,
}: {
  types: ActivityType[];
  selected: Set<ActivityType>;
  onToggle: (type: ActivityType) => void;
  onClear: () => void;
  typeLabel: (type: ActivityType) => string;
  typeIcon: (type: ActivityType) => { Icon: React.ComponentType<{ size?: number; strokeWidth?: number }>; bg: string };
  disabled?: boolean;
  /** The mobile filter sheet is short (just Type + Project) and pinned to
   * the bottom of the screen — opening this panel downward from Type (the
   * sheet's first control) needs more room than what's left between it and
   * the actual bottom of the viewport, so it rendered off-screen and never
   * appeared at all. Flips it to open upward there instead; desktop (Type
   * sits inline in the page, plenty of room below) keeps the default. */
  openUpward?: boolean;
}) => {
  const { t } = useTranslation("pro");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const singleType = selected.size === 1 ? [...selected][0] : null;
  const summary =
    selected.size === 0
      ? t("filter_type_all", "All activity")
      : singleType
        ? typeLabel(singleType)
        : t("filter_type_count", "{{count}} types", { count: selected.size });
  const singleTypeIcon = singleType ? typeIcon(singleType) : null;

  return (
    <div className={styles.typeFilter} ref={rootRef}>
      <span className={styles.projectFilterLabel}>{t("filter_type", "Type")}</span>
      <button
        type="button"
        className={styles.projectSelect}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className={styles.typeSummary}>
          {singleTypeIcon && (
            <span className={styles.typeIconSm} style={{ background: singleTypeIcon.bg }}>
              <singleTypeIcon.Icon size={11} strokeWidth={2} />
            </span>
          )}
          {summary}
        </span>
        <ChevronDown size={16} strokeWidth={2} className={open ? styles.chevronOpen : undefined} />
      </button>
      {open && (
        <ul
          className={`${styles.typeDropdownList} ${openUpward ? styles.typeDropdownList_up : ""}`}
          role="listbox"
          aria-multiselectable="true"
        >
          <li role="none">
            <button type="button" className={styles.typeDropdownItem} role="option" aria-selected={selected.size === 0} onClick={onClear}>
              <span className={styles.typeCheckbox} data-checked={selected.size === 0}>
                {selected.size === 0 && <Check size={13} strokeWidth={3} />}
              </span>
              {t("filter_type_all", "All activity")}
            </button>
          </li>
          {types.map((type) => {
            const { Icon, bg } = typeIcon(type);
            return (
            <li key={type} role="none">
              <button
                type="button"
                className={styles.typeDropdownItem}
                role="option"
                aria-selected={selected.has(type)}
                onClick={() => onToggle(type)}
              >
                <span className={styles.typeCheckbox} data-checked={selected.has(type)}>
                  {selected.has(type) && <Check size={13} strokeWidth={3} />}
                </span>
                <span className={styles.typeIconSm} style={{ background: bg }}>
                  <Icon size={11} strokeWidth={2} />
                </span>
                {typeLabel(type)}
              </button>
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

/**
 * Full, filterable guest-activity list across every one of the pro's
 * projects — "See all" from ProDashboardHome's own "Client activity" card
 * (which only ever shows the latest 4). Same underlying data/event types as
 * ProjectActivityModal (one project) and ProDashboardHome's own feed
 * (multi-project, no filters), just with client/project/type filters and
 * no artificial cap — orders.getRecentActivity is fetched once with a
 * generous limit (200) and every filter below is applied client-side
 * against that single fetch, same "fetch once, filter locally" idiom
 * ProProjectsPage/ProClientsPage already use for their own filters.
 */
export const ProActivityPage = () => {
  const { t } = useTranslation(["pro", "print", "common"]);
  const { data: projects, isLoading: projectsLoading } = trpc.pro.projects.list.useQuery();
  const { data: clients, isLoading: clientsLoading } = trpc.pro.clients.list.useQuery();
  const { data: activity, isLoading: activityLoading } = trpc.orders.getRecentActivity.useQuery({ limit: 200 });

  const isLoading = projectsLoading || clientsLoading || activityLoading;

  const [clientFilter, setClientFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [selectedTypes, setSelectedTypes] = useState<Set<ActivityType>>(new Set());

  // Below 1024px the three filters stacked inline (screenshot: sa.png) ate
  // most of the viewport before any actual activity showed. Split into two
  // mobile controls instead: a "Filter" trigger that opens a bottom sheet
  // for Type + Project (the two "pick one" filters), same sheet recipe
  // ProProjectsPage's own ProjectActionsMenu sheet variant uses, sitting
  // beside the actual Client search input (clientSearchControl) shown
  // directly — it's already its own self-contained text search, no sheet
  // needed to "open" a search box that's already a search box. Matches
  // MainLayout's own shell breakpoint — see its own doc.
  const isMobile = useMedia("(max-width: 1023px)");
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);
  const [isClosingMobileFilterSheet, setIsClosingMobileFilterSheet] = useState(false);
  const filterSheetDragControls = useDragControls();
  const closeMobileFilterSheet = () => {
    if (isClosingMobileFilterSheet) return;
    setIsClosingMobileFilterSheet(true);
    setTimeout(() => {
      setShowMobileFilterSheet(false);
      setIsClosingMobileFilterSheet(false);
    }, 240);
  };

  const allProjects = projects ?? [];
  const projectsById = new Map(allProjects.map((p) => [p.id, p]));
  const projectOptions = allProjects
    .filter((p) => !clientFilter || p.client?.id === clientFilter)
    .filter((p) => activity?.some((e) => e.orderId === p.id));

  // Client changed out from under a still-selected project filter (that
  // project isn't this client's) — drop it rather than silently keeping a
  // filter combination that can never match anything.
  useEffect(() => {
    if (projectFilter && !projectOptions.some((p) => p.id === projectFilter)) {
      setProjectFilter("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientFilter]);

  const toggleType = (type: ActivityType) => {
    setSelectedTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const typeLabel = (type: ActivityType) => {
    switch (type) {
      case "comment":
        return t("activity_type.comment", "Comments");
      case "favorite":
        return t("activity_type.favorite", "Likes");
      case "add_photo":
        return t("activity_type.add_photo", "Added photos");
      case "remove_photo":
        return t("activity_type.remove_photo", "Removed photos");
      case "edit_crop":
        return t("activity_type.edit_crop", "Crop edits");
      case "edit_filter":
        return t("activity_type.edit_filter", "Filter edits");
      case "edit_layout":
        return t("activity_type.edit_layout", "Layout edits");
      case "reorder":
        return t("activity_type.reorder", "Reorders");
      case "add_page":
        return t("activity_type.add_page", "Added pages");
      case "delete_page":
        return t("activity_type.delete_page", "Removed pages");
      case "change_paper_finish":
        return t("activity_type.change_paper_finish", "Paper finish changes");
      case "change_product":
        return t("activity_type.change_product", "Format changes");
      case "edit_page":
        return t("activity_type.edit_page", "Page edits");
      case "clear_all_pages":
        return t("activity_type.clear_all_pages", "Cleared books");
      case "opened_link":
        return t("activity_type.opened_link", "Opened link");
    }
  };

  const typeIcon = (type: ActivityType) => {
    switch (type) {
      case "comment":
        return { Icon: MessageCircle, bg: "var(--gb-pastel-mint)" };
      case "favorite":
        return { Icon: Heart, bg: "var(--gb-pastel-pink)" };
      case "add_photo":
        return { Icon: ImagePlus, bg: "var(--gb-pastel-blue)" };
      case "remove_photo":
        return { Icon: Trash2, bg: "var(--gb-pastel-coral)" };
      case "edit_crop":
        return { Icon: Crop, bg: "var(--gb-pastel-yellow)" };
      case "edit_filter":
        return { Icon: FilterCirclesIcon, bg: "var(--gb-pastel-yellow)" };
      case "edit_layout":
        return { Icon: LayoutTemplate, bg: "var(--gb-pastel-yellow)" };
      case "reorder":
        return { Icon: ArrowUpDown, bg: "var(--gb-pastel-blue)" };
      case "add_page":
        return { Icon: FilePlus2, bg: "var(--gb-pastel-blue)" };
      case "delete_page":
        return { Icon: FileX2, bg: "var(--gb-pastel-coral)" };
      case "change_paper_finish":
        return { Icon: Palette, bg: "var(--gb-pastel-yellow)" };
      case "change_product":
        return { Icon: BookOpen, bg: "var(--gb-pastel-yellow)" };
      case "edit_page":
        return { Icon: LayoutTemplate, bg: "var(--gb-pastel-yellow)" };
      case "clear_all_pages":
        return { Icon: Eraser, bg: "var(--gb-pastel-coral)" };
      case "opened_link":
        return { Icon: Eye, bg: "var(--gb-pastel-coral)" };
    }
  };

  const permissionLabel = (permission: "preview" | "edit" | "add_photos" | null | undefined) => {
    switch (permission) {
      case "edit":
        return t("activity_permission.edit", "full edit");
      case "add_photos":
        return t("activity_permission.add_photos", "add photos only");
      case "preview":
        return t("activity_permission.preview", "view only");
      default:
        return null;
    }
  };

  const verb = (type: ActivityType, isBook: boolean) => {
    switch (type) {
      case "comment":
        return t("activity_verb.comment", "commented on");
      case "favorite":
        return t("activity_verb.favorite", "liked a photo in");
      case "add_photo":
        return t("activity_verb.add_photo", "added a photo to");
      case "remove_photo":
        return t("activity_verb.remove_photo", "removed a photo from");
      case "edit_crop":
        return t("activity_verb.edit_crop", "changed a crop in");
      case "edit_filter":
        return t("activity_verb.edit_filter", "changed a filter in");
      case "edit_layout":
        return t("activity_verb.edit_layout", "changed a layout in");
      case "reorder":
        return isBook
          ? t("activity_verb.reorder_pages", "reordered pages in")
          : t("activity_verb.reorder", "reordered prints in");
      case "add_page":
        return t("activity_verb.add_page", "added pages to");
      case "delete_page":
        return t("activity_verb.delete_page", "removed pages from");
      case "change_paper_finish":
        return t("activity_verb.change_paper_finish", "changed the paper finish for");
      case "change_product":
        return t("activity_verb.change_product", "changed the format of");
      case "edit_page":
        return t("activity_verb.edit_page", "edited a page in");
      case "clear_all_pages":
        return t("activity_verb.clear_all_pages", "cleared all the pages in");
      case "opened_link":
        return t("activity_verb.opened_link", "opened the shared link for");
    }
  };

  const filteredActivity = (activity ?? []).filter((entry) => {
    const project = projectsById.get(entry.orderId);
    if (!project) return false;
    if (clientFilter && project.client?.id !== clientFilter) return false;
    if (projectFilter && entry.orderId !== projectFilter) return false;
    if (selectedTypes.size > 0 && !selectedTypes.has(entry.type as ActivityType)) return false;
    return true;
  });

  const filterSheetCount = selectedTypes.size + (projectFilter ? 1 : 0);
  const totalActiveFilters = filterSheetCount + (clientFilter ? 1 : 0);
  const resetFilters = () => {
    setSelectedTypes(new Set());
    setClientFilter("");
    setProjectFilter("");
  };

  // Type + Project — "what kind, on which project" filters, grouped
  // together behind the mobile "Filter" trigger below. Client is its own
  // thing (clientSearchControl further down): a real search input, not a
  // pick-one filter, so it stays directly visible rather than tucked into
  // this sheet too.
  const filterSheetControls = (
    <>
      <TypeFilterDropdown
        types={ACTIVITY_TYPES}
        selected={selectedTypes}
        onToggle={toggleType}
        onClear={() => setSelectedTypes(new Set())}
        typeLabel={typeLabel}
        typeIcon={typeIcon}
        disabled={isLoading}
        openUpward={isMobile}
      />
      <div className={styles.projectFilter}>
        <span className={styles.projectFilterLabel}>{t("filter_project", "Project")}</span>
        <select
          className={styles.projectSelect}
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          disabled={isLoading || projectOptions.length === 0}
        >
          <option value="">{t("filter_project_all", "All projects")}</option>
          {projectOptions.map((p) => (
            <option key={p.id} value={p.id}>
              {projectDisplayTitle(p, t("project_fallback", "Client project"))}
            </option>
          ))}
        </select>
      </div>
    </>
  );

  // The actual client search input (ClientSearchSelect is already its own
  // self-contained text-search-with-dropdown combobox) — shown directly on
  // mobile too, same as desktop, rather than hidden behind a button+sheet
  // like the pick-one filters above.
  const clientSearchControl = (
    <div className={styles.clientFilter}>
      <ClientSearchSelect
        clients={clients ?? []}
        value={clientFilter}
        onChange={setClientFilter}
        label={t("filter_client", "Client")}
        compact
        disabled={isLoading}
      />
    </div>
  );

  return (
    <div className={styles.page}>
      <PageHeader
        title={t("activity_title", "Activity")}
        subtitle={t("activity_sub", "Every guest comment, like and edit across your projects")}
      />

      <div className={styles.content}>
        <div className={styles.filters}>
          {isMobile ? (
            <div className={styles.mobileFilterRow}>
              <button
                type="button"
                className={styles.mobileSearchBtn}
                onClick={() => setShowMobileFilterSheet(true)}
                disabled={isLoading}
              >
                <SlidersHorizontal size={16} strokeWidth={2} />
                {t("filters", "Filter")}
                {filterSheetCount > 0 && (
                  <span className={styles.mobileFiltersBadge}>{filterSheetCount}</span>
                )}
              </button>
              {clientSearchControl}
            </div>
          ) : (
            <div className={styles.selectFilters}>
              {filterSheetControls}
              {clientSearchControl}
            </div>
          )}
          {totalActiveFilters > 0 && (
            <button type="button" className={styles.resetFiltersBtn} onClick={resetFilters}>
              <X size={14} strokeWidth={2.5} />
              {t("reset_filters", "Reset filters")}
            </button>
          )}
        </div>

        {isMobile && showMobileFilterSheet &&
          createPortal(
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: isClosingMobileFilterSheet ? 0 : 1 }}
                transition={{ duration: 0.24, ease: "easeInOut" }}
                className={styles.mobileSheetOverlay}
                onClick={closeMobileFilterSheet}
                aria-hidden
              />
              <motion.div
                initial={{ y: "100%", opacity: 0.95 }}
                animate={isClosingMobileFilterSheet ? { y: "100%", opacity: 0.95 } : { y: 0, opacity: 1 }}
                transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
                drag="y"
                dragListener={false}
                dragControls={filterSheetDragControls}
                dragConstraints={{ top: 0 }}
                dragElastic={{ top: 0, bottom: 0.5 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 60 || info.velocity.y > 200) closeMobileFilterSheet();
                }}
                className={styles.mobileSheet}
                role="dialog"
                aria-modal="true"
                aria-labelledby="activity-filters-title"
              >
                <div
                  className={styles.mobileSheetHandle}
                  onPointerDown={(e) => filterSheetDragControls.start(e)}
                />
                <div className={styles.mobileSheetHeader}>
                  <span id="activity-filters-title" className={styles.mobileSheetTitle}>
                    {t("filters", "Filter")}
                  </span>
                  <div className={styles.mobileSheetHeaderActions}>
                    {totalActiveFilters > 0 && (
                      <button type="button" className={styles.mobileSheetReset} onClick={resetFilters}>
                        {t("reset_filters", "Reset filters")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.mobileSheetClose}
                      onClick={closeMobileFilterSheet}
                      aria-label={t("common:close", "Close")}
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>
                <div className={styles.mobileSheetBody}>{filterSheetControls}</div>
              </motion.div>
            </>,
            document.body,
          )}

        {isLoading ? (
          <div className={styles.emptyHint}>{t("activity_loading", "Loading…")}</div>
        ) : filteredActivity.length > 0 ? (
          <ul className={styles.list}>
            {filteredActivity.map((entry, i) => {
              const project = projectsById.get(entry.orderId)!;
              const title = projectDisplayTitle(project, t("project_fallback", "Client project"));
              const name = entry.guestName?.trim() || t("activity_anonymous", "A guest");
              const { Icon, bg } = typeIcon(entry.type as ActivityType);
              const perm = entry.type === "opened_link" ? permissionLabel(entry.permission) : null;
              return (
                <li
                  key={`${entry.type}-${entry.orderId}-${entry.photoId ?? ""}-${entry.createdAt}-${i}`}
                  className={styles.row}
                >
                  <div className={styles.rowIcon} style={{ background: bg }}>
                    <Icon size={16} strokeWidth={2} />
                  </div>
                  <div className={styles.rowBody}>
                    <div className={styles.rowText}>
                      <b>{name}</b> {verb(entry.type as ActivityType, project.product?.type === "BOOK")} <b>{title}</b>
                      {perm && ` (${perm})`}
                    </div>
                    <div className={styles.rowDate}>{formatDate(new Date(entry.createdAt))}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyPage
            title={t("activity_empty", "No activity yet.")}
            illustration={Illustrations.OrdersEmpty}
          >
            <p className={styles.emptyHint}>
              {t(
                "activity_empty_hint",
                "Once a guest comments, likes, or edits a shared project, it'll show up here.",
              )}
            </p>
          </EmptyPage>
        )}
      </div>
    </div>
  );
};
