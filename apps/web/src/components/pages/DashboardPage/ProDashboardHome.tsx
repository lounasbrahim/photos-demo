import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Briefcase,
  Users,
  Plus,
  Share2,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  FolderPlus,
  TrendingUp,
  AlarmClock,
  Truck,
  CheckCheck,
  Printer,
  ClipboardCheck,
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
  type LucideIcon,
} from "lucide-react";
import { getProProjectEditPath, isProCreatableProductType } from "@photos/shared";
import { Skeleton } from "@/components/atoms";
import { PageHeader, CreateClientProductModal } from "@/components/molecules";
import { useAuthentication } from "@/components/providers";
import { trpc } from "@/locales/lib/trpc";
import { OrderCoverThumb } from "@/components/pages/shared/OrderCoverThumb";
import { AlbumCoverMosaic } from "@/components/pages/shared/AlbumCoverMosaic";
import { FilterCirclesIcon } from "@/components/pages/PrintUnit/Editor/FilterCirclesIcon";

import styles from "./ProDashboardHome.module.css";
import { albums } from "../../../../../../packages/db/schema/albums";
import { clients } from "../../../../../../packages/db/schema/clients";

type Translate = ReturnType<typeof useTranslation>["t"];

// .miniCoverWrap sets its own `background` (flat cream fill) — same
// specificity as Skeleton's own shimmer background, so which one actually
// wins depends on CSS module bundling order, not anything in this file.
// Forcing it inline (always wins) instead. Lighter than Skeleton.module
// .css's own --gb-line/--gb-line-strong pair by request.
const COVER_SKELETON_STYLE = {
  background: "linear-gradient(100deg, #F2F2F2 30%, #E8E8E8 50%, #F2F2F2 70%)",
  backgroundSize: "200% 100%",
} as const;

const MS_PER_DAY = 86_400_000;
// A draft counts as "needing a nudge" once it's sat untouched a few days —
// short enough to still be actionable, long enough that it's not just
// yesterday's work-in-progress.
const STALE_DRAFT_DAYS = 4;

// Statuses worth a feed line — the ones that mark real forward progress on
// a project, rather than every internal processing step.
const FEED_STATUS_ICON: Record<string, { icon: LucideIcon; bg: string }> = {
  CONFIRMED: { icon: ClipboardCheck, bg: "var(--gb-pastel-yellow)" },
  PRINTING: { icon: Printer, bg: "var(--gb-pastel-blue)" },
  SHIPPED: { icon: Truck, bg: "var(--gb-pastel-pink)" },
  DELIVERED: { icon: CheckCheck, bg: "var(--gb-pastel-mint)" },
};

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function projectDisplayTitle(
  project: {
    title: string | null;
    client?: { name: string } | null;
    product?: { name: string } | null;
  },
  fallback: string,
) {
  if (project.title?.trim()) return project.title;
  if (project.client && project.product) {
    return `${project.client.name} — ${project.product.name}`;
  }
  return project.product?.name ?? fallback;
}

function getEditPath(project: {
  id: string;
  albumId: string | null;
  product?: { type: string } | null;
  client?: { id: string } | null;
}) {
  const productType = project.product?.type;
  if (!productType) {
    // No product at all is a PHOTO_PRINT draft still waiting on a format
    // choice (see ProService.createClientPrintDraft) — same picker
    // ProProjectsPage's own identical case routes back into.
    return `/print/unit?albumId=${project.albumId ?? ""}&clientId=${project.client?.id ?? ""}&orderId=${project.id}`;
  }
  return isProCreatableProductType(productType)
    ? getProProjectEditPath(project.id, productType, project.albumId)
    : `/orders/${project.id}`;
}

function timeAgo(t: Translate, date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMins < 60) return t("home.time_ago.minutes", "{{count}}m ago", { count: diffMins });
  if (diffHours < 24) return t("home.time_ago.hours", "{{count}}h ago", { count: diffHours });
  if (diffDays < 7) return t("home.time_ago.days", "{{count}}d ago", { count: diffDays });
  return t("home.time_ago.weeks", "{{count}}w ago", { count: Math.floor(diffDays / 7) });
}

/** Pro-account homepage — the consumer DashboardPage sells the shop and tracks
 * personal orders, neither of which applies to a studio managing client work.
 * This surfaces the same "client work" data as ProProjectsPage/ProClientsPage,
 * laid out like the "Dashboard Pro" screen in the design system (HikayaBook
 * Pro v2 — WebPro2A.jsx's ProDash): a 4-up stats row, then a main column
 * ("needs follow-up" + recent projects) beside "Activité clients"/"Top
 * clients" columns.
 *
 * Two of the design system's four stat cards ("Marge encaissée", "Palier
 * remise -10%") aren't reproduced — nothing in the order model tracks a
 * price charged to the client (only an admin-set production `cost`), so
 * that would be an invented number. "Activité clients" merges three real
 * sources: a project being shared, a project's status reaching a real
 * milestone (confirmed/printing/shipped/delivered), and — for PHOTO_PRINT
 * projects — the same guest activity log (orders.getRecentActivity,
 * orderGuestEvents/orderComments/orderPhotoFavorites) ProjectActivityModal
 * shows scoped to one project, here spanning every project at once. Unlike
 * that per-project view, each row here also names *which* project it's
 * about (projectDisplayTitle) since there's no other context establishing
 * that on this page. */
export const ProDashboardHome = () => {
  const { t } = useTranslation(["pro", "common"]);
  const { user } = useAuthentication();
  const { data: profile } = trpc.pro.getProfile.useQuery();
  const { data: projects, isLoading: projectsLoading } = trpc.pro.projects.list.useQuery();
  const { data: clients, isLoading: clientsLoading } = trpc.pro.clients.list.useQuery();
  const { data: albums, isLoading: albumsLoading } = trpc.albums.list.useQuery();
  // Cross-project guest activity for the feed below — OrdersService.
  // getRecentActivity already excludes non-pro-owned orders server-side
  // (isOwnerPro's own doc comment), so every row here is safe to show.
  const { data: recentGuestActivity } = trpc.orders.getRecentActivity.useQuery({ limit: 20 });
  
  const [showCreate, setShowCreate] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const albumsRailRef = useRef<HTMLDivElement>(null);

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

  const firstName = (name?: string | null) =>
    name?.split(" ")[0] ?? t("common:dashboard.greeting.fallback_name", "there");
  const displayName = profile?.proName || firstName(user?.name);

  const isLoading = projectsLoading || clientsLoading || albumsLoading;

  const allProjects = projects ?? [];
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const projectsThisMonth = allProjects.filter((p) => new Date(p.createdAt) >= monthStart).length;
  const projectsPrevMonth = allProjects.filter(
    (p) => new Date(p.createdAt) >= prevMonthStart && new Date(p.createdAt) < monthStart,
  ).length;
  const monthDelta = projectsThisMonth - projectsPrevMonth;

  const convertedCount = allProjects.filter((p) => p.status !== "CREATING").length;
  const conversionRate = allProjects.length
    ? Math.round((convertedCount / allProjects.length) * 100)
    : 0;

  const staleDrafts = allProjects
    .filter((p) => p.status === "CREATING")
    .filter((p) => (now.getTime() - new Date(p.updatedAt).getTime()) / MS_PER_DAY >= STALE_DRAFT_DAYS)
    .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime())
    .slice(0, 4);

  const recentProjects = [...allProjects]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 8);

  // findByUserId (the query behind albums.list) orders createdAt ascending
  // (oldest first, for stable pagination elsewhere) — reversed here since
  // this rail wants the newest ones.
  const recentAlbums = [...(albums ?? [])]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8);

  // FilterCirclesIcon (edit_filter below) isn't a real LucideIcon (no
  // forwardRef, no strokeWidth of its own) — widened to just the two props
  // this feed's own row actually passes, which it happens to structurally
  // satisfy (extra unused props on a non-literal assignment are fine).
  type FeedIcon = React.ComponentType<{ size?: number; strokeWidth?: number }>;
  type FeedItem = { id: string; icon: FeedIcon; bg: string; text: React.ReactNode; date: Date };
  const feedItems: FeedItem[] = [];
  for (const project of allProjects) {
    const title = projectDisplayTitle(project, t("home.project_fallback", "Client project"));
    if (project.share) {
      feedItems.push({
        id: `share-${project.id}`,
        icon: Share2,
        bg: "var(--gb-pastel-blue)",
        text: (
          <>
            <b>{project.client?.name ?? title}</b> —{" "}
            {t("home.feed.shared", "{{title}} was shared", { title })}
          </>
        ),
        date: new Date(project.share.createdAt),
      });
    }
    const milestone = FEED_STATUS_ICON[project.status];
    if (milestone) {
      feedItems.push({
        id: `status-${project.id}`,
        icon: milestone.icon,
        bg: milestone.bg,
        text: (
          <>
            {title}: <b>{STATUS_LABELS[project.status] ?? project.status}</b>
          </>
        ),
        date: new Date(project.updatedAt),
      });
    }
  }

  // Guest activity (comments/likes/add/remove/reorder/edit/opened link) —
  // same event types ProjectActivityModal shows scoped to one project, but
  // this feed spans every project at once, so each row names *which*
  // project it's about instead (projectDisplayTitle) — there's no other
  // context on this page establishing that the way ProjectActivityModal's
  // own header does implicitly (it's already open on one specific project).
  // No "Print N" here (unlike that per-project view) — resolving that would
  // need each referenced order's own printInfo loaded, which this page
  // doesn't fetch for every project up front.
  const projectsById = new Map(allProjects.map((p) => [p.id, p]));
  const permissionLabel = (permission: "preview" | "edit" | "add_photos" | null | undefined) => {
    switch (permission) {
      case "edit":
        return t("home.feed.permission_edit", "full edit");
      case "add_photos":
        return t("home.feed.permission_add_photos", "add photos only");
      case "preview":
        return t("home.feed.permission_preview", "view only");
      default:
        return null;
    }
  };
  for (const entry of recentGuestActivity ?? []) {
    const project = projectsById.get(entry.orderId);
    if (!project) continue;
    const title = projectDisplayTitle(project, t("home.project_fallback", "Client project"));
    const name = entry.guestName?.trim() || t("home.feed.anonymous_guest", "A guest");
    const base: Pick<FeedItem, "id" | "date"> = {
      id: `activity-${entry.type}-${entry.orderId}-${entry.photoId ?? ""}-${entry.createdAt}`,
      date: new Date(entry.createdAt),
    };
    switch (entry.type) {
      case "comment":
        feedItems.push({
          ...base,
          icon: MessageCircle,
          bg: "var(--gb-pastel-mint)",
          text: <><b>{name}</b> {t("home.feed.commented", "commented on")} <b>{title}</b></>,
        });
        break;
      case "favorite":
        feedItems.push({
          ...base,
          icon: Heart,
          bg: "var(--gb-pastel-pink)",
          text: <><b>{name}</b> {t("home.feed.liked", "liked a photo in")} <b>{title}</b></>,
        });
        break;
      case "add_photo":
        feedItems.push({
          ...base,
          icon: ImagePlus,
          bg: "var(--gb-pastel-blue)",
          text: <><b>{name}</b> {t("home.feed.added", "added a photo to")} <b>{title}</b></>,
        });
        break;
      case "remove_photo":
        feedItems.push({
          ...base,
          icon: Trash2,
          bg: "var(--gb-pastel-coral)",
          text: <><b>{name}</b> {t("home.feed.removed", "removed a photo from")} <b>{title}</b></>,
        });
        break;
      case "edit_crop":
        feedItems.push({
          ...base,
          icon: Crop,
          bg: "var(--gb-pastel-yellow)",
          text: <><b>{name}</b> {t("home.feed.edited_crop", "changed a crop in")} <b>{title}</b></>,
        });
        break;
      case "edit_filter":
        feedItems.push({
          ...base,
          icon: FilterCirclesIcon,
          bg: "var(--gb-pastel-yellow)",
          text: <><b>{name}</b> {t("home.feed.edited_filter", "changed a filter in")} <b>{title}</b></>,
        });
        break;
      case "edit_layout":
        feedItems.push({
          ...base,
          icon: LayoutTemplate,
          bg: "var(--gb-pastel-yellow)",
          text: <><b>{name}</b> {t("home.feed.edited_layout", "changed a layout in")} <b>{title}</b></>,
        });
        break;
      case "reorder":
        feedItems.push({
          ...base,
          icon: ArrowUpDown,
          bg: "var(--gb-pastel-blue)",
          text:
            project.product?.type === "BOOK" ? (
              <><b>{name}</b> {t("home.feed.reordered_pages", "reordered pages in")} <b>{title}</b></>
            ) : (
              <><b>{name}</b> {t("home.feed.reordered", "reordered prints in")} <b>{title}</b></>
            ),
        });
        break;
      case "opened_link": {
        const perm = permissionLabel(entry.permission);
        feedItems.push({
          ...base,
          icon: Eye,
          bg: "var(--gb-pastel-coral)",
          text: (
            <>
              <b>{name}</b> {t("home.feed.opened_link", "opened the shared link for")} <b>{title}</b>
              {perm && ` (${perm})`}
            </>
          ),
        });
        break;
      }
      // BOOK-only, from here down — same 5 types ProjectActivityModal
      // handles (see its own doc comment), same "no page number" scoping.
      case "add_page":
        feedItems.push({
          ...base,
          icon: FilePlus2,
          bg: "var(--gb-pastel-blue)",
          text: <><b>{name}</b> {t("home.feed.added_pages", "added pages to")} <b>{title}</b></>,
        });
        break;
      case "delete_page":
        feedItems.push({
          ...base,
          icon: FileX2,
          bg: "var(--gb-pastel-coral)",
          text: <><b>{name}</b> {t("home.feed.removed_pages", "removed pages from")} <b>{title}</b></>,
        });
        break;
      case "change_paper_finish":
        feedItems.push({
          ...base,
          icon: Palette,
          bg: "var(--gb-pastel-yellow)",
          text: <><b>{name}</b> {t("home.feed.changed_paper_finish", "changed the paper finish for")} <b>{title}</b></>,
        });
        break;
      case "change_product":
        feedItems.push({
          ...base,
          icon: BookOpen,
          bg: "var(--gb-pastel-yellow)",
          text: <><b>{name}</b> {t("home.feed.changed_product", "changed the format of")} <b>{title}</b></>,
        });
        break;
      case "edit_page":
        feedItems.push({
          ...base,
          icon: LayoutTemplate,
          bg: "var(--gb-pastel-yellow)",
          text: <><b>{name}</b> {t("home.feed.edited_page", "edited a page in")} <b>{title}</b></>,
        });
        break;
      case "clear_all_pages":
        feedItems.push({
          ...base,
          icon: Eraser,
          bg: "var(--gb-pastel-coral)",
          text: <><b>{name}</b> {t("home.feed.cleared_all_pages", "cleared all the pages in")} <b>{title}</b></>,
        });
        break;
    }
  }

  const recentActivity = feedItems.sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 4);

  // Ranked by project count rather than shown chronologically — a pro cares
  // more about "who keeps coming back" than "who was added most recently",
  // and that's real data (unlike revenue, which nothing in the order model
  // tracks yet).
  const topClients = [...(clients ?? [])]
    .sort((a, b) => b.projectCount - a.projectCount)
    .slice(0, 3);
  const hasClients = (clients?.length ?? 0) > 0;

  const scrollRail = (ref: React.RefObject<HTMLDivElement | null>, direction: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: "smooth" });
  };

  return (
    <>
      <PageHeader
        title={t("home.greeting.title", "Hello, {{name}} 👋", { name: displayName })}
        subtitle={t("home.greeting.subtitle", "Here's what's happening with your clients")}
        showNotificationBell
      />

      <div className={styles.content}>
        {isLoading ? (
          // Labels/icons here are fixed copy, not data — same real markup as
          // the loaded state below, just with the actual numbers (and the
          // one genuinely data-dependent delta, card 1's month-over-month
          // line) swapped for skeletons. Cards 3/4's "See all" links and
          // card 2's delta are static text either way, so they render for
          // real immediately.
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <div className={styles.statLabelRow}>
                <FolderPlus size={14} strokeWidth={2} /> {t("home.stats.this_month", "Projects this month")}
              </div>
              <Skeleton height={26} width="35%" style={{ marginTop: 8 }} />
              <Skeleton height={12} width="45%" style={{ marginTop: 8 }} />
            </div>

            <div className={styles.statCard}>
              <div className={styles.statLabelRow}>
                <TrendingUp size={14} strokeWidth={2} /> {t("home.stats.conversion", "Draft → order conversion")}
              </div>
              <Skeleton height={26} width="35%" style={{ marginTop: 8 }} />
              <div className={styles.statDelta}>{t("home.stats.conversion_hint", "Across all projects")}</div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statLabelRow}>
                <Briefcase size={14} strokeWidth={2} /> {t("home.stats.projects", "Client projects")}
              </div>
              <Skeleton height={26} width="35%" style={{ marginTop: 8 }} />
              <div className={styles.statDelta}>
                <Link to="/pro/projects" className={styles.statLink}>
                  {t("home.section.see_all", "See all")}
                </Link>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statLabelRow}>
                <Users size={14} strokeWidth={2} /> {t("home.stats.clients", "Clients")}
              </div>
              <Skeleton height={26} width="35%" style={{ marginTop: 8 }} />
              <div className={styles.statDelta}>
                <Link to="/pro/clients" className={styles.statLink}>
                  {t("home.section.see_all", "See all")}
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <div className={styles.statLabelRow}>
                <FolderPlus size={14} strokeWidth={2} /> {t("home.stats.this_month", "Projects this month")}
              </div>
              <div className={styles.statValue}>{projectsThisMonth}</div>
              <div className={styles.statDelta}>
                {monthDelta === 0
                  ? t("home.stats.same_as_last_month", "Same as last month")
                  : monthDelta > 0
                    ? t("home.stats.up_vs_last_month", "+{{count}} vs last month", { count: monthDelta })
                    : t("home.stats.down_vs_last_month", "{{count}} vs last month", { count: monthDelta })}
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statLabelRow}>
                <TrendingUp size={14} strokeWidth={2} /> {t("home.stats.conversion", "Draft → order conversion")}
              </div>
              <div className={styles.statValue}>{conversionRate}%</div>
              <div className={styles.statDelta}>{t("home.stats.conversion_hint", "Across all projects")}</div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statLabelRow}>
                <Briefcase size={14} strokeWidth={2} /> {t("home.stats.projects", "Client projects")}
              </div>
              <div className={styles.statValue}>{allProjects.length}</div>
              <div className={styles.statDelta}>
                <Link to="/pro/projects" className={styles.statLink}>
                  {t("home.section.see_all", "See all")}
                </Link>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statLabelRow}>
                <Users size={14} strokeWidth={2} /> {t("home.stats.clients", "Clients")}
              </div>
              <div className={styles.statValue}>{clients?.length ?? 0}</div>
              <div className={styles.statDelta}>
                <Link to="/pro/clients" className={styles.statLink}>
                  {t("home.section.see_all", "See all")}
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Its copy/CTA depend on `hasClients` (unknown until loaded), but
            that's a binary switch between two fixed messages, not
            per-record data — not worth a skeleton for; it just waits and
            pops in with the rest of colMain/colSide below. */}
        {/* Defaults to the "has clients" copy while loading (its CTA works
            immediately either way — opening the create modal doesn't need
            `hasClients` itself) rather than waiting to know which of the
            two fixed messages applies; swaps to the empty-state one if it
            turns out there are no clients once that resolves. */}
        {isLoading || hasClients ? (
          <button type="button" className={styles.hero} onClick={() => setShowCreate(true)}>
            <div className={styles.heroText}>
              <div className={styles.heroTitle}>{t("home.hero.title", "Start a new client project")}</div>
              <div className={styles.heroSub}>
                {t("home.hero.subtitle", "Pick a client and a product — the editor handles the rest.")}
              </div>
              <span className={styles.heroCta}>
                <Plus size={18} strokeWidth={2.5} /> {t("home.hero.cta", "New project")}
              </span>
            </div>
            <div className={styles.heroIcon}>
              <Briefcase size={36} strokeWidth={1.5} />
            </div>
          </button>
        ) : (
          <Link to="/pro/clients" className={styles.hero}>
            <div className={styles.heroText}>
              <div className={styles.heroTitle}>{t("home.hero.empty_title", "Add your first client")}</div>
              <div className={styles.heroSub}>
                {t(
                  "home.hero.empty_subtitle",
                  "Create a client to start a book or print project for them.",
                )}
              </div>
              <span className={styles.heroCta}>
                <Plus size={18} strokeWidth={2.5} /> {t("home.hero.empty_cta", "Add a client")}
              </span>
            </div>
            <div className={styles.heroIcon}>
              <Users size={36} strokeWidth={1.5} />
            </div>
          </Link>
        )}

        <div className={styles.cols}>
          <div className={styles.colMain}>
            {isLoading && (
              <>
                <div>
                  <div className={styles.cardHeader}>
                    <span className={styles.cardTitle}>{t("home.section.recent_work", "Recent projects")}</span>
                  </div>
                  <div className={styles.rail}>
                    {Array.from({ length: 4 }, (_, i) => (
                      <div className={styles.mini} key={i}>
                        <Skeleton
                          className={styles.miniCoverWrap}
                          height="auto"
                          borderRadius="var(--gb-radius-md)"
                          style={COVER_SKELETON_STYLE}
                        />
                        <Skeleton height={13} width="70%" style={{ marginTop: 8 }} />
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className={styles.cardHeader}>
                    <span className={styles.cardTitle}>{t("home.section.recent_albums", "Recent albums")}</span>
                  </div>
                  <div className={styles.rail}>
                    {Array.from({ length: 4 }, (_, i) => (
                      <div className={styles.mini} key={i}>
                        <Skeleton
                          className={styles.miniCoverWrap}
                          height="auto"
                          borderRadius="var(--gb-radius-md)"
                          style={COVER_SKELETON_STYLE}
                        />
                        <Skeleton height={13} width="70%" style={{ marginTop: 8 }} />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {!isLoading && staleDrafts.length > 0 && (
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>
                    <AlarmClock size={16} strokeWidth={2} /> {t("home.follow_up.title", "Needs follow-up")}
                  </span>
                  <Link to="/pro/projects?status=CREATING" className={styles.cardHeaderLink}>
                    {t("home.section.see_all", "See all")}
                  </Link>
                </div>
                <div className={styles.rows}>
                  {staleDrafts.map((project) => {
                    const title = projectDisplayTitle(project, t("home.project_fallback", "Client project"));
                    const daysStale = Math.floor(
                      (now.getTime() - new Date(project.updatedAt).getTime()) / MS_PER_DAY,
                    );
                    return (
                      <div key={project.id} className={styles.relRow}>
                        <div className={styles.relThumb}>
                          <OrderCoverThumb order={project} />
                        </div>
                        <div className={styles.clientInfo}>
                          <div className={styles.clientName}>{title}</div>
                          <div className={styles.clientMeta}>
                            {t("home.follow_up.stale_draft", "Draft for {{count}} days", { count: daysStale })}
                          </div>
                        </div>
                        <Link to={getEditPath(project)} className={styles.followUpBtn}>
                          <ArrowRight size={14} strokeWidth={2.5} /> {t("home.follow_up.cta", "Continue")}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!isLoading && recentProjects.length > 0 && (
              <div>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>{t("home.section.recent_work", "Recent projects")}</span>
                  <div className={styles.cardHeaderActions}>
                    <button
                      type="button"
                      className={styles.carouselArrow}
                      onClick={() => scrollRail(railRef, -1)}
                      aria-label={t("home.carousel.prev", "Previous")}
                    >
                      <ChevronLeft size={16} strokeWidth={2.5} />
                    </button>
                    <button
                      type="button"
                      className={styles.carouselArrow}
                      onClick={() => scrollRail(railRef, 1)}
                      aria-label={t("home.carousel.next", "Next")}
                    >
                      <ChevronRight size={16} strokeWidth={2.5} />
                    </button>
                    <Link to="/pro/projects" className={styles.cardHeaderLink}>
                      {t("home.section.see_all", "See all")}
                    </Link>
                  </div>
                </div>
                <div className={styles.rail} ref={railRef}>
                  {recentProjects.map((project) => {
                    const title = projectDisplayTitle(project, t("home.project_fallback", "Client project"));
                    const statusKey = project.status.toLowerCase();
                    const badgeClass = styles[`badge_${statusKey}` as keyof typeof styles];

                    return (
                      <Link key={project.id} to={getEditPath(project)} className={styles.mini}>
                        <div className={styles.miniCoverWrap}>
                          <OrderCoverThumb order={project} />
                          <span className={`${styles.miniBadge} ${badgeClass ?? ""}`}>
                            {STATUS_LABELS[project.status] ?? project.status}
                          </span>
                          {project.share && (
                            <span className={styles.miniShareBadge} aria-label={t("home.shared", "Shared")}>
                              <Share2 size={11} strokeWidth={2.5} />
                            </span>
                          )}
                        </div>
                        <div className={styles.miniTitle}>{title}</div>
                        {project.client && <div className={styles.miniClient}>{project.client.name}</div>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {!isLoading && recentAlbums.length > 0 && (
              <div>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>{t("home.section.recent_albums", "Recent albums")}</span>
                  <div className={styles.cardHeaderActions}>
                    <button
                      type="button"
                      className={styles.carouselArrow}
                      onClick={() => scrollRail(albumsRailRef, -1)}
                      aria-label={t("home.carousel.prev", "Previous")}
                    >
                      <ChevronLeft size={16} strokeWidth={2.5} />
                    </button>
                    <button
                      type="button"
                      className={styles.carouselArrow}
                      onClick={() => scrollRail(albumsRailRef, 1)}
                      aria-label={t("home.carousel.next", "Next")}
                    >
                      <ChevronRight size={16} strokeWidth={2.5} />
                    </button>
                    <Link to="/albums" className={styles.cardHeaderLink}>
                      {t("home.section.see_all", "See all")}
                    </Link>
                  </div>
                </div>
                <div className={styles.rail} ref={albumsRailRef}>
                  {recentAlbums.map((album) => (
                    <Link key={album.id} to={`/albums/${album.id}`} className={styles.mini}>
                      <div className={styles.miniCoverWrap} style={{padding : 12}}>
                        <AlbumCoverMosaic
                          coverPhotoId={album.coverPhotoId}
                          previewPhotoIds={album.previewPhotoIds}
                        />
                        {album.isShared && (
                          <span className={`${styles.miniShareBadge} ${styles.miniShareBadge_withText}`}>
                            <Share2 size={11} strokeWidth={2.5} />
                            {t("home.shared", "Shared")}
                          </span>
                        )}
                      </div>
                      <div className={styles.miniTitle}>
                        {album.title || t("home.album_fallback", "Untitled album")}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {(isLoading || recentActivity.length > 0 || topClients.length > 0) && (
          <div className={styles.colSide}>
            {isLoading && (
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>{t("home.section.top_clients", "Top clients")}</span>
                </div>
                <div className={styles.rows}>
                  {Array.from({ length: 4 }, (_, i) => (
                    <div className={styles.clientRow} key={i}>
                      <Skeleton width={38} height={38} circle />
                      <div className={styles.clientInfo}>
                        <Skeleton height={13} width="60%" />
                        <Skeleton height={11} width="40%" style={{ marginTop: 4 }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!isLoading && topClients.length > 0 && (
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>{t("home.section.top_clients", "Top clients")}</span>
                  <Link to="/pro/clients" className={styles.cardHeaderLink}>
                    {t("home.section.see_all", "See all")}
                  </Link>
                </div>
                <div className={styles.rows}>
                  {topClients.map((client) => {
                    const contact = client.email || client.phone;
                    const meta = contact
                      ? t("home.top_clients.meta_with_contact", "{{count}} projects · {{contact}}", {
                          count: client.projectCount,
                          contact,
                        })
                      : t("home.top_clients.meta", "{{count}} projects", { count: client.projectCount });

                    return (
                      <Link
                        key={client.id}
                        to={`/pro/projects?client=${client.id}`}
                        className={styles.clientRow}
                      >
                        <div className={styles.clientAvatar}>{getInitials(client.name)}</div>
                        <div className={styles.clientInfo}>
                          <div className={styles.clientName}>{client.name}</div>
                          <div className={styles.clientMeta}>{meta}</div>
                        </div>
                        <ChevronRight size={18} strokeWidth={2} className={styles.clientChevron} />
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {!isLoading && recentActivity.length > 0 && (
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>{t("home.section.client_activity", "Client activity")}</span>
                  <Link to="/pro/activity" className={styles.cardHeaderLink}>
                    {t("home.section.see_all", "See all")}
                  </Link>
                </div>
                <div className={styles.feedList}>
                  {recentActivity.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.id} className={styles.feedRow}>
                        <div className={styles.feedIcon} style={{ background: item.bg }}>
                          <Icon size={15} strokeWidth={2} />
                        </div>
                        <div>
                          <div className={styles.feedText}>{item.text}</div>
                          <div className={styles.feedDate}>{timeAgo(t, item.date)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          )}
        </div>
      </div>

      {showCreate && <CreateClientProductModal onClose={() => setShowCreate(false)} />}
    </>
  );
};
