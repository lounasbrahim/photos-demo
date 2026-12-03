import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Plus,
  Trash2,
  StickyNote,
  Pencil,
  Check,
  Share2,
  UserPlus,
  Truck,
  CheckCheck,
  Printer,
  ClipboardCheck,
  ChevronLeft,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { getProProjectEditPath, isProCreatableProductType } from "@photos/shared";
import { Skeleton, Illustrations } from "@/components/atoms";
import {
  PageHeader,
  EmptyPage,
  ConfirmDeleteModal,
  CreateClientProductModal,
} from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";
import { OrderCoverThumb } from "@/components/pages/shared/OrderCoverThumb";
import { AlbumCoverMosaic } from "@/components/pages/shared/AlbumCoverMosaic";

import styles from "./ProClientDetailPage.module.css";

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

// .notesCard's background is --gb-pastel-yellow — shimmers between that and
// a slightly deeper gold so it reads as "this card is loading" instead of a
// mismatched grey patch.
const NOTES_SKELETON_STYLE = {
  background: "linear-gradient(100deg, #E8C066 30%, var(--gb-pastel-yellow) 50%, #E8C066 70%)",
  backgroundSize: "200% 100%",
} as const;

type Project = {
  id: string;
  title: string | null;
  status: string;
  albumId: string | null;
  updatedAt: string | Date;
  product?: { name: string; type: string } | null;
  client?: { id: string; name: string } | null;
  share?: { token: string; createdAt: string | Date } | null;
};

// Same milestones ProDashboardHome's feed treats as real forward progress —
// kept in sync so a client's timeline reads the same way as the dashboard's.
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

function projectDisplayTitle(project: Project, fallback: string) {
  if (project.title?.trim()) return project.title;
  return project.product?.name ?? fallback;
}

function getEditPath(project: Project) {
  const productType = project.product?.type;
  return productType && isProCreatableProductType(productType)
    ? getProProjectEditPath(project.id, productType, project.albumId)
    : `/orders/${project.id}`;
}

function formatDate(t: Translate, date: Date): string {
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const STATUS_LABEL_KEYS: Record<string, [string, string]> = {
  CREATING: ["common:dashboard.status.creating", "Draft"],
  CONFIRMED: ["common:dashboard.status.confirmed", "Confirmed"],
  PROCESSING: ["common:dashboard.status.processing", "Processing"],
  SUBMITTED: ["common:dashboard.status.submitted", "Submitted"],
  PRINTING: ["common:dashboard.status.printing", "Printing"],
  SHIPPED: ["common:dashboard.status.shipped", "Shipped"],
  DELIVERED: ["common:dashboard.status.delivered", "Delivered"],
  FAILED: ["common:dashboard.status.failed", "Failed"],
  CANCELLED: ["common:dashboard.status.cancelled", "Cancelled"],
};

export const ProClientDetailPage = () => {
  const { t } = useTranslation(["pro", "common"]);
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const utils = trpc.useUtils();

  const { data: client, isLoading: clientLoading } = trpc.pro.clients.getById.useQuery(
    { id: clientId ?? "" },
    { enabled: !!clientId },
  );
  const { data: projects, isLoading: projectsLoading } = trpc.pro.projects.list.useQuery();
  const { data: albums } = trpc.albums.list.useQuery();


  const [showCreate, setShowCreate] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  const projectsRailRef = useRef<HTMLUListElement>(null);
  const albumsRailRef = useRef<HTMLUListElement>(null);
  const scrollRail = (ref: React.RefObject<HTMLUListElement | null>, direction: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: "smooth" });
  };
  const [deleteError, setDeleteError] = useState("");
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");

  const deleteClient = trpc.pro.clients.delete.useMutation({
    onSuccess: () => {
      utils.pro.clients.list.invalidate();
      navigate("/pro/clients");
    },
    onError: (error) => setDeleteError(error.message),
  });

  const updateClient = trpc.pro.clients.update.useMutation({
    onSuccess: () => {
      utils.pro.clients.getById.invalidate({ id: clientId ?? "" });
      utils.pro.clients.list.invalidate();
      setEditingNotes(false);
    },
  });

  const STATUS_LABELS: Record<string, string> = Object.fromEntries(
    Object.entries(STATUS_LABEL_KEYS).map(([status, [key, fallback]]) => [status, t(key, fallback)]),
  );

  if (clientLoading || projectsLoading) {
    return (
      <>
        <div className={styles.topBar}>
          <Link to="/pro/clients" className={styles.backLink}>
            <ArrowLeft size={16} strokeWidth={2} />
            {t("back_to_clients", "Back to clients")}
          </Link>
        </div>

        <PageHeader
          className={styles.pageHeader}
          title={<Skeleton height={22} width={180} />}
          subtitle={<Skeleton height={13} width={140} style={{ marginTop: 4 }} />}
        >
          {/* Static label — not the client's name/date this page is
              actually waiting on — so it renders for real like every other
              fixed heading below, just disabled since opening the modal
              needs `client` to still be loaded once this branch returns. */}
          <button type="button" className={styles.newProjectBtn} disabled>
            <Plus size={18} strokeWidth={2} />
            {t("new_project", "New project")}
          </button>
        </PageHeader>

        <div className={styles.cols}>
          <div className={styles.colSide}>
            <div className={styles.profileCard}>
              <Skeleton width={76} height={76} circle style={{ margin: "0 auto 12px" }} />
              <Skeleton height={19} width="60%" style={{ margin: "0 auto" }} />
              <Skeleton height={12} width="45%" style={{ margin: "6px auto 0" }} />
              <div className={styles.statRow}>
                <div className={styles.stat}>
                  <Skeleton height={15} width={30} style={{ margin: "0 auto" }} />
                  <div className={styles.statLabel}>{t("client_detail.projects_stat", "projects")}</div>
                </div>
                <div className={styles.stat}>
                  <Skeleton height={15} width={60} style={{ margin: "0 auto" }} />
                  <div className={styles.statLabel}>{t("client_detail.last_activity_stat", "last activity")}</div>
                </div>
              </div>
            </div>

            <div className={styles.notesCard}>
              <span className={styles.notesTitle}>
                <StickyNote size={14} strokeWidth={2} /> {t("client_notes_title", "Internal notes")}
              </span>
              <Skeleton height={13} width="80%" style={{ ...NOTES_SKELETON_STYLE, marginTop: 10 }} />
              <Skeleton height={13} width="60%" style={{ ...NOTES_SKELETON_STYLE, marginTop: 6 }} />
            </div>
          </div>

          <div className={styles.colMain}>
            <div className={styles.card}>
              <div className={styles.cardHeader}>
                {t("client_detail.history_title", "History & activity")}
              </div>
              <div className={styles.timeline}>
                {Array.from({ length: 3 }, (_, i) => (
                  <div className={styles.tlItem} key={i}>
                    <div className={styles.tlRail}>
                      <Skeleton width={30} height={30} circle />
                      {i < 2 && <div className={styles.tlLine} />}
                    </div>
                    <div className={styles.tlBody}>
                      <Skeleton height={14} width="70%" />
                      <Skeleton height={12} width="35%" style={{ marginTop: 4 }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 20 }}>
              <p className={styles.cardHeader} style={{ marginBottom: 0 }}>
                {t("client_projects_title", "Projects")}
              </p>
              <div className={styles.projectsGrid}>
                {Array.from({ length: 4 }, (_, i) => (
                  <div className={styles.mini} key={i}>
                    <Skeleton
                      className={styles.miniCoverWrap}
                      height="auto"
                      borderRadius="var(--gb-radius-md)"
                      style={COVER_SKELETON_STYLE}
                    />
                    <Skeleton height={14} width="70%" style={{ marginTop: 8 }} />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 20 }}>
              <p className={styles.cardHeader} style={{ marginBottom: 0 }}>
                {t("client_albums_title", "Albums")}
              </p>
              <div className={styles.albumsGrid}>
                {Array.from({ length: 4 }, (_, i) => (
                  <div className={styles.mini} key={i}>
                    <Skeleton
                      className={styles.miniCoverWrap}
                      height="auto"
                      borderRadius="var(--gb-radius-md)"
                      style={COVER_SKELETON_STYLE}
                    />
                    <Skeleton height={14} width="70%" style={{ marginTop: 8 }} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }
  if (!client) {
    return (
      <EmptyPage
        title={t("client_not_found", "Client not found")}
        illustration={Illustrations.PhotosEmpty}
      >
        <Link to="/pro/clients" className={styles.backLink}>
          <ArrowLeft size={16} strokeWidth={2} />
          {t("back_to_clients", "Back to clients")}
        </Link>
      </EmptyPage>
    );
  }

  const clientProjects: Project[] = (projects ?? []).filter((p) => p.client?.id === client.id);

  // Projects/Albums below only ever show the most recent ones in a rail (see
  // recentClientProjects/recentClientAlbums), same as ProDashboardHome's own
  // "Recent projects" — clientProjects itself stays the full, unsliced list
  // since lastActivityDate/timeline below both need every project, not just
  // the recent ones.
  const recentClientProjects = [...clientProjects]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 10);

  // Each client project gets its own dedicated album (ProService.createProjectForClient)
  // — surface those actual photo albums here, not just the project/order cards above.
  const albumsById = new Map((albums ?? []).map((a) => [a.id, a]));
  const recentClientAlbums = recentClientProjects
    .map((p) => (p.albumId ? albumsById.get(p.albumId) : undefined))
    .filter((a): a is NonNullable<typeof a> => !!a);

  const lastActivityDate = clientProjects.reduce<Date | null>((latest, p) => {
    const updated = new Date(p.updatedAt);
    return !latest || updated > latest ? updated : latest;
  }, null);

  type TimelineItem = { id: string; icon: LucideIcon; bg: string; text: React.ReactNode; date: Date };
  const timeline: TimelineItem[] = [];
  for (const project of clientProjects) {
    const title = projectDisplayTitle(project, t("project_fallback", "Client project"));
    if (project.share) {
      timeline.push({
        id: `share-${project.id}`,
        icon: Share2,
        bg: "var(--gb-pastel-blue)",
        text: t("client_detail.timeline_shared", "Shared {{title}}", { title }),
        date: new Date(project.share.createdAt),
      });
    }
    const milestone = FEED_STATUS_ICON[project.status];
    if (milestone) {
      timeline.push({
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
  timeline.push({
    id: "created",
    icon: UserPlus,
    bg: "#fff",
    text: t("client_detail.timeline_created", "Client added"),
    date: new Date(client.createdAt),
  });
  timeline.sort((a, b) => b.date.getTime() - a.date.getTime());

  const startEditingNotes = () => {
    setNotesDraft(client.notes ?? "");
    setEditingNotes(true);
  };

  const saveNotes = () => {
    updateClient.mutate({ id: client.id, notes: notesDraft.trim() });
  };

  return (
    <>
      <div className={styles.topBar}>
        <Link to="/pro/clients" className={styles.backLink}>
          <ArrowLeft size={16} strokeWidth={2} />
          {t("back_to_clients", "Back to clients")}
        </Link>
      </div>

      <PageHeader
        className={styles.pageHeader}
        title={client.name}
        subtitle={t("client_detail_sub", "Client since {{date}}", {
          date: formatDate(t, new Date(client.createdAt)),
        })}
      >
        <button type="button" className={styles.newProjectBtn} onClick={() => setShowCreate(true)}>
          <Plus size={18} strokeWidth={2} />
          {t("new_project", "New project")}
        </button>
      </PageHeader>

      <div className={styles.cols}>
        <div className={styles.colSide}>
          <div className={styles.profileCard}>
            <button
              type="button"
              className={styles.deleteBtn}
              onClick={() => setShowDelete(true)}
              aria-label={t("delete_client", "Delete client")}
            >
              <Trash2 size={15} strokeWidth={2} />
            </button>
            <div className={styles.avatar}>{getInitials(client.name)}</div>
            <p className={styles.profileName}>{client.name}</p>
            <p className={styles.profileMeta}>
              {[client.phone, client.email].filter(Boolean).join(" · ")}
            </p>
            <div className={styles.statRow}>
              <div className={styles.stat}>
                <div className={styles.statValue}>{client.projectCount}</div>
                <div className={styles.statLabel}>{t("client_detail.projects_stat", "projects")}</div>
              </div>
              <div className={styles.stat}>
                <div className={styles.statValue}>
                  {lastActivityDate
                    ? formatDate(t, lastActivityDate)
                    : t("client_detail.no_activity_value", "—")}
                </div>
                <div className={styles.statLabel}>{t("client_detail.last_activity_stat", "last activity")}</div>
              </div>
            </div>
          </div>

          <div className={styles.notesCard}>
            <div className={styles.notesTitleRow}>
              <span className={styles.notesTitle}>
                <StickyNote size={14} strokeWidth={2} /> {t("client_notes_title", "Internal notes")}
              </span>
              {!editingNotes && (
                <button type="button" className={styles.notesEditBtn} onClick={startEditingNotes}>
                  <Pencil size={13} strokeWidth={2} /> {t("edit", "Edit")}
                </button>
              )}
            </div>
            {editingNotes ? (
              <div className={styles.notesEdit}>
                <textarea
                  className={styles.notesTextarea}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  rows={3}
                  autoFocus
                />
                <div className={styles.notesEditActions}>
                  <button
                    type="button"
                    className={styles.notesCancelBtn}
                    onClick={() => setEditingNotes(false)}
                    disabled={updateClient.isPending}
                  >
                    {t("cancel", "Cancel")}
                  </button>
                  <button
                    type="button"
                    className={styles.notesSaveBtn}
                    onClick={saveNotes}
                    disabled={updateClient.isPending}
                  >
                    <Check size={14} strokeWidth={2.5} />
                    {updateClient.isPending ? t("saving", "Saving...") : t("save", "Save")}
                  </button>
                </div>
              </div>
            ) : (
              <p className={styles.notesText}>
                {client.notes || t("client_notes_empty", "No notes yet.")}
              </p>
            )}
          </div>
        </div>

        <div className={styles.colMain}>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              {t("client_detail.history_title", "History & activity")}
            </div>
            {timeline.length > 0 ? (
              <div className={styles.timeline}>
                {timeline.map((item, i) => {
                  const Icon = item.icon;
                  return (
                    <div className={styles.tlItem} key={item.id}>
                      <div className={styles.tlRail}>
                        <div className={styles.tlDot} style={{ background: item.bg }}>
                          <Icon size={14} strokeWidth={2} />
                        </div>
                        {i < timeline.length - 1 && <div className={styles.tlLine} />}
                      </div>
                      <div className={styles.tlBody}>
                        <div className={styles.tlText}>{item.text}</div>
                        <div className={styles.tlDate}>{formatDate(t, item.date)}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className={styles.emptyHint}>
                {t("client_detail.history_empty", "No activity yet.")}
              </p>
            )}
          </div>

          <div style={{ marginTop: 20 }}>
            <div className={styles.railHeaderRow}>
              <p className={styles.cardHeader} style={{ marginBottom: 0 }}>
                {t("client_projects_title", "Projects")}
              </p>
              {clientProjects.length > 0 && (
                <div className={styles.railHeaderActions}>
                  <button
                    type="button"
                    className={styles.carouselArrow}
                    onClick={() => scrollRail(projectsRailRef, -1)}
                    aria-label={t("common:dashboard.carousel.prev", "Previous")}
                  >
                    <ChevronLeft size={16} strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    className={styles.carouselArrow}
                    onClick={() => scrollRail(projectsRailRef, 1)}
                    aria-label={t("common:dashboard.carousel.next", "Next")}
                  >
                    <ChevronRight size={16} strokeWidth={2.5} />
                  </button>
                  <Link to={`/pro/projects?client=${client.id}`} className={styles.railSeeAll}>
                    {t("see_all", "See all")}
                  </Link>
                </div>
              )}
            </div>
            {recentClientProjects.length > 0 ? (
              <ul className={styles.projectsGrid} ref={projectsRailRef}>
                {recentClientProjects.map((project) => {
                  const title = projectDisplayTitle(project, t("project_fallback", "Client project"));
                  const statusKey = project.status.toLowerCase();
                  const badgeClass = styles[`badge_${statusKey}` as keyof typeof styles];
                  return (
                    <li key={project.id}>
                      <Link to={getEditPath(project)} className={styles.mini}>
                        <div className={styles.miniCoverWrap}>
                          <OrderCoverThumb order={project} />
                          <span className={`${styles.miniBadge} ${badgeClass ?? ""}`}>
                            {STATUS_LABELS[project.status] ?? project.status}
                          </span>
                          {project.share && (
                            <span className={styles.miniShareBadge} aria-label={t("common:dashboard.shared", "Shared")}>
                              <Share2 size={11} strokeWidth={2.5} />
                            </span>
                          )}
                        </div>
                        <div className={styles.miniTitle}>{title}</div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.emptyHint}>
                {t("client_projects_empty", "No projects yet for this client.")}
              </p>
            )}
          </div>

          <div style={{ marginTop: 20 }}>
            <div className={styles.railHeaderRow}>
              <p className={styles.cardHeader} style={{ marginBottom: 0 }}>
                {t("client_albums_title", "Albums")}
              </p>
              {recentClientAlbums.length > 0 && (
                <div className={styles.railHeaderActions}>
                  <button
                    type="button"
                    className={styles.carouselArrow}
                    onClick={() => scrollRail(albumsRailRef, -1)}
                    aria-label={t("common:dashboard.carousel.prev", "Previous")}
                  >
                    <ChevronLeft size={16} strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    className={styles.carouselArrow}
                    onClick={() => scrollRail(albumsRailRef, 1)}
                    aria-label={t("common:dashboard.carousel.next", "Next")}
                  >
                    <ChevronRight size={16} strokeWidth={2.5} />
                  </button>
                  <Link to={`/pro/projects?client=${client.id}`} className={styles.railSeeAll}>
                    {t("see_all", "See all")}
                  </Link>
                </div>
              )}
            </div>
            {recentClientAlbums.length > 0 ? (
              <ul className={styles.albumsGrid} ref={albumsRailRef}>
                {recentClientAlbums.map((album) => (
                  <li key={album.id}>
                    <Link to={`/albums/${album.id}`} className={styles.mini}>
                      <div className={styles.miniCoverWrap} style={{ padding: 12 }}>
                        <AlbumCoverMosaic
                          coverPhotoId={album.coverPhotoId}
                          previewPhotoIds={album.previewPhotoIds}
                        />
                        {album.isShared && (
                          <span className={`${styles.miniShareBadge} ${styles.miniShareBadge_withText}`}>
                            <Share2 size={11} strokeWidth={2.5} />
                            {t("common:dashboard.shared", "Shared")}
                          </span>
                        )}
                      </div>
                      <div className={styles.miniTitle}>
                        {album.title || t("client_album_fallback", "Untitled album")}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.emptyHint}>
                {t("client_albums_empty", "No albums yet for this client.")}
              </p>
            )}
          </div>
        </div>
      </div>

      {showCreate && (
        <CreateClientProductModal
          initialClientId={client.id}
          onClose={() => setShowCreate(false)}
        />
      )}

      {showDelete && (
        <ConfirmDeleteModal
          title={t("delete_client_title", "Delete client?")}
          description={
            client.projectCount > 0
              ? t(
                  "delete_client_has_projects_desc",
                  "{{name}} has {{count}} linked project(s). Delete those projects first before removing this client.",
                  { name: client.name, count: client.projectCount },
                )
              : t(
                  "delete_client_desc",
                  "This will permanently remove {{name}} from your client list. This cannot be undone.",
                  { name: client.name },
                )
          }
          confirmLabel={t("delete_client", "Delete client")}
          cancelLabel={t("cancel", "Cancel")}
          isPending={deleteClient.isPending}
          confirmDisabled={client.projectCount > 0}
          error={deleteError || undefined}
          onConfirm={() => {
            setDeleteError("");
            deleteClient.mutate({ id: client.id });
          }}
          onClose={() => {
            setShowDelete(false);
            setDeleteError("");
          }}
        />
      )}
    </>
  );
};
