import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useMedia } from "react-use";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence, useDragControls } from "framer-motion";
import { Plus, Play, Pencil, MoreHorizontal, Trash2, Copy, Share2, X } from "lucide-react";
import { Loader, SectionLoader, Skeleton, Illustrations } from "@/components/atoms";
import { EmptyPage, PageHeader, ConfirmDeleteModal, ShareOrderModal } from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";
import { OrderCoverThumb, useOrderContinueUrl } from "@/components/pages/shared/OrderCoverThumb";

import styles from "./DraftOrdersPage.module.css";
import { orders } from "../../../../../../packages/db/schema/orders";

const MotionLink = motion.create(Link);

// .deskCover sets its own `background` (flat cream fill) — same specificity
// as Skeleton's own shimmer background, so which one actually wins depends
// on CSS module bundling order rather than anything in this file. Forcing
// it inline (always wins) instead. Lighter than Skeleton.module.css's own
// --gb-line/--gb-line-strong pair, matching the other pages' cover skeletons.
const COVER_SKELETON_STYLE = {
  background: "linear-gradient(100deg, #F2F2F2 30%, #E8E8E8 50%, #F2F2F2 70%)",
  backgroundSize: "200% 100%",
} as const;

type Translate = ReturnType<typeof useTranslation>["t"];

const cardEnterExit = {
  layout: "position",
  initial: { opacity: 0, scale: 0.85, y: 14 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.85, transition: { duration: 0.15 } },
  transition: { type: "spring", stiffness: 380, damping: 32 },
} as const;

type Order = {
  id: string;
  status: string;
  albumId: string | null;
  cost: number | null;
  updatedAt: string | Date;
  album?: { title: string } | null;
  product?: { type: string; name: string; specs?: unknown } | null;
};

function timeAgo(t: Translate, date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMins < 60) return t("orders.draft_page.time_ago.minutes", "il y a {{count}} min", { count: diffMins });
  if (diffHours < 24) return t("orders.draft_page.time_ago.hours", "il y a {{count}} h", { count: diffHours });
  if (diffDays < 7) return t("orders.draft_page.time_ago.days", "il y a {{count}} j", { count: diffDays });
  return t("orders.draft_page.time_ago.weeks", "il y a {{count}} sem", { count: Math.floor(diffDays / 7) });
}

const draftInfo = (t: Translate, order: Order) => {
  const isBook = order.product?.type === "BOOK";
  const minPages = isBook
    ? (order.product?.specs as { minPages?: number } | undefined)?.minPages
    : undefined;
  const currentCount = order.cost ?? 0;
  const pct =
    isBook && minPages && currentCount > 0
      ? Math.min(100, Math.round((currentCount / minPages) * 100))
      : null;
  const productName = order.product?.name ?? null;
  const title =
    order.album?.title ||
    productName ||
    (isBook
      ? t("orders.draft_page.fallback_title_book", "Nouveau livre")
      : t("orders.draft_page.fallback_title_prints", "Nouveaux tirages"));
  const typeLabel = isBook
    ? t("orders.draft_page.type_book", "Livre photo")
    : t("orders.draft_page.type_prints", "Tirages photo");
  // Only show the format when it isn't already the title (e.g. no album, so the
  // title itself fell back to the product name).
  const format = productName && productName !== title ? productName : null;
  return { isBook, minPages, currentCount, pct, title, typeLabel, format };
};

type DraftInfo = ReturnType<typeof draftInfo>;

const DraftDeskCard = ({
  order,
  info,
  t,
  duplicatePending,
  isNavigating,
  onNavigate,
  onDuplicate,
  onDelete,
  onShare,
}: {
  order: Order;
  info: DraftInfo;
  t: Translate;
  duplicatePending: boolean;
  isNavigating: boolean;
  onNavigate: (orderId: string) => void;
  onDuplicate: (e: React.MouseEvent, orderId: string) => void;
  onDelete: (e: React.MouseEvent, orderId: string) => void;
  onShare: (e: React.MouseEvent, orderId: string) => void;
}) => {
  const to = useOrderContinueUrl(order);
  return (
    <MotionLink
      to={to}
      className={styles.deskCard}
      onClick={() => onNavigate(order.id)}
      {...cardEnterExit}
    >
      {isNavigating && (
        <div className={styles.navOverlay} aria-hidden>
          <SectionLoader immediate />
        </div>
      )}
      <div className={styles.deskCover}>
        <OrderCoverThumb order={order} />
        {info.pct !== null && (
          <>
            <span className={`${styles.deskPct} ${info.pct >= 60 ? styles.tone_mint : styles.tone_yellow}`}>
              {info.pct}%
            </span>
            <div className={styles.deskCoverBar}>
              <div className={styles.deskCoverBarFill} style={{ width: `${info.pct}%` }} />
            </div>
          </>
        )}
      </div>
      <div className={styles.deskMeta}>
        <div className={styles.deskTitle}>{info.title}</div>
        <div className={styles.deskType}>
          {info.typeLabel}
          {info.format ? ` · ${info.format}` : ""}
        </div>
        <div className={styles.deskSub}>
          {info.pct !== null ? `${info.currentCount}/${info.minPages} pages · ` : ""}
          {timeAgo(t, new Date(order.updatedAt))}
        </div>
        <div className={styles.deskFoot}>
          <span className={styles.deskContinue}>
            <Pencil size={15} /> {t("orders.draft_page.continue", "Continuer")}
          </span>
          <button
            type="button"
            className={styles.deskMore}
            aria-label={t("orders.draft_page.share_aria", "Partager le brouillon")}
            onClick={(e) => onShare(e, order.id)}
          >
            <Share2 size={15} />
          </button>
          <button
            type="button"
            className={styles.deskMore}
            aria-label={t("orders.draft_page.duplicate_aria", "Dupliquer le brouillon")}
            disabled={duplicatePending}
            onClick={(e) => onDuplicate(e, order.id)}
          >
            <Copy size={15} />
          </button>
          <button
            type="button"
            className={styles.deskDelete}
            aria-label={t("orders.draft_page.delete_aria", "Supprimer le brouillon")}
            onClick={(e) => onDelete(e, order.id)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
    </MotionLink>
  );
};

const DraftMobileResume = ({
  order,
  info,
  t,
  isNavigating,
  onNavigate,
}: {
  order: Order;
  info: DraftInfo;
  t: Translate;
  isNavigating: boolean;
  onNavigate: (orderId: string) => void;
}) => {
  const to = useOrderContinueUrl(order);
  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={order.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
        >
          <Link to={to} className={styles.resume} onClick={() => onNavigate(order.id)}>
            {isNavigating && (
              <div className={styles.navOverlay} aria-hidden>
                <SectionLoader immediate />
              </div>
            )}
            <div className={styles.resumeThumb}>
              <OrderCoverThumb order={order} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className={styles.resumeTitle}>
                {t("orders.draft_page.resume_title", "Reprendre « {{title}} »", { title: info.title })}
              </div>
              <div className={styles.resumeType}>
                {info.typeLabel}
                {info.format ? ` · ${info.format}` : ""}
              </div>
              <div className={styles.resumeSub}>
                {info.pct !== null
                  ? t(
                      "orders.draft_page.resume_pages_left",
                      "Il vous reste {{count}} pages à compléter",
                      { count: Math.max(0, (info.minPages ?? 0) - info.currentCount) },
                    )
                  : t("orders.draft_page.resume_continue_order", "Continuez votre commande")}
              </div>
              {info.pct !== null && (
                <div className={styles.bar}>
                  <div className={styles.barFill} style={{ width: `${info.pct}%` }} />
                </div>
              )}
            </div>
          </Link>
        </motion.div>
      </AnimatePresence>
      <Link to={to} className={styles.continueBtn} onClick={() => onNavigate(order.id)}>
        {isNavigating ? (
          <Loader immediate className={styles.continueBtnLoader} />
        ) : (
          <Play size={18} strokeWidth={2.5} />
        )}
        {t("orders.draft_page.continue_editing", "Continuer l'édition")}
      </Link>
    </>
  );
};

const DraftRow = ({
  order,
  info,
  t,
  isMenuOpen,
  duplicatePending,
  isNavigating,
  onNavigate,
  onToggleMenu,
  onClose,
  onDuplicate,
  onDelete,
  onShare,
}: {
  order: Order;
  info: DraftInfo;
  t: Translate;
  isMenuOpen: boolean;
  duplicatePending: boolean;
  isNavigating: boolean;
  onNavigate: (orderId: string) => void;
  onToggleMenu: (e: React.MouseEvent, orderId: string) => void;
  onClose: () => void;
  onDuplicate: (e: React.MouseEvent, orderId: string) => void;
  onDelete: (e: React.MouseEvent, orderId: string) => void;
  onShare: (e: React.MouseEvent, orderId: string) => void;
}) => {
  const to = useOrderContinueUrl(order);
  const dragControls = useDragControls();

  return (
    <MotionLink to={to} className={styles.row} onClick={() => onNavigate(order.id)} {...cardEnterExit}>
      {isNavigating && (
        <div className={styles.navOverlay} aria-hidden>
          <SectionLoader immediate />
        </div>
      )}
      <div className={styles.rowThumb}>
        <OrderCoverThumb order={order} />
        {info.pct !== null && (
          <div className={styles.rowThumbBar}>
            <div className={styles.rowThumbBarFill} style={{ width: `${info.pct}%` }} />
          </div>
        )}
      </div>
      <div className={styles.rowInfo}>
        <div className={styles.rowTitle}>{info.title}</div>
        <div className={styles.rowType}>
          {info.typeLabel}
          {info.format ? ` · ${info.format}` : ""}
        </div>
        <div className={styles.rowMeta}>
          {t("orders.draft_page.modified_at", "Modifié {{time}}", {
            time: timeAgo(t, new Date(order.updatedAt)),
          })}
          {info.pct !== null ? ` · ${info.currentCount}/${info.minPages} pages` : ""}
        </div>
        {info.pct !== null && (
          <span className={`${styles.rowBadge} ${info.pct >= 60 ? styles.tone_mint : styles.tone_yellow}`}>
            {t("orders.draft_page.percent_done", "{{pct}}% terminé", { pct: info.pct })}
          </span>
        )}
      </div>
      <button
        type="button"
        className={styles.rowAct}
        aria-label={t("orders.draft_page.more_options_aria", "Plus d'options")}
        onClick={(e) => onToggleMenu(e, order.id)}
      >
        <MoreHorizontal size={18} />
      </button>

      {/* Bottom sheet instead of an anchored dropdown — same mobile-sheet
          recipe as ShareAlbumModal (grab handle, drag-to-dismiss, slide up
          from the bottom) rather than a small popover, which reads as a
          desktop pattern stranded on a touch screen. */}
      {createPortal(
        <AnimatePresence>
          {isMenuOpen && (
            <>
              <motion.div
                key="row-menu-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: "easeInOut" }}
                className={styles.sheetOverlay}
                onClick={(e) => {
                  // Portaled into document.body, but React's synthetic events
                  // still bubble through the *component* tree, not the DOM
                  // tree — without stopping it here, this click reaches the
                  // ancestor <MotionLink> and navigates to the draft instead
                  // of just closing the sheet.
                  e.stopPropagation();
                  e.preventDefault();
                  onClose();
                }}
                aria-hidden
              />
              <motion.div
                key="row-menu-sheet"
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
                drag="y"
                dragListener={false}
                dragControls={dragControls}
                dragConstraints={{ top: 0 }}
                dragElastic={{ top: 0, bottom: 0.5 }}
                // Blanket safety net — any click landing on the sheet itself
                // (not one of its buttons, e.g. empty padding) would
                // otherwise still bubble through React's tree into the
                // ancestor <MotionLink> and navigate. Buttons below stop
                // their own clicks explicitly too, since this alone doesn't
                // help onDragEnd's synthetic close.
                onClick={(e) => e.stopPropagation()}
                onDragEnd={(_, dragInfo) => {
                  if (dragInfo.offset.y > 60 || dragInfo.velocity.y > 200) onClose();
                }}
                className={styles.sheet}
                role="dialog"
                aria-modal="true"
              >
                <div className={styles.sheetHandle} onPointerDown={(e) => dragControls.start(e)} />
                <div className={styles.sheetHeader}>
                  <span className={styles.sheetTitle}>
                    {t("orders.draft_page.more_options_aria", "Plus d'options")}
                  </span>
                  <button
                    type="button"
                    className={styles.sheetClose}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onClose();
                    }}
                    aria-label={t("common:close", "Close")}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className={styles.sheetDivider} />
                <button
                  type="button"
                  className={styles.sheetItem}
                  onClick={(e) => onShare(e, order.id)}
                >
                  <Share2 size={18} strokeWidth={2} /> {t("orders.draft_page.share", "Partager")}
                </button>
                <button
                  type="button"
                  className={styles.sheetItem}
                  disabled={duplicatePending}
                  onClick={(e) => onDuplicate(e, order.id)}
                >
                  <Copy size={18} strokeWidth={2} /> {t("orders.draft_page.duplicate", "Dupliquer")}
                </button>
                <button
                  type="button"
                  className={`${styles.sheetItem} ${styles.sheetItem_danger}`}
                  onClick={(e) => onDelete(e, order.id)}
                >
                  <Trash2 size={18} strokeWidth={2} /> {t("orders.draft_page.delete", "Supprimer")}
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </MotionLink>
  );
};

export const DraftOrdersPage = () => {
  const { t } = useTranslation(["orders"]);
  const { data: orders, isLoading } = trpc.orders.list.useQuery();
  //const { data: orders, isLoading } = { data: [], isLoading: true}
  // Matches MainLayout's own shell breakpoint (sidebar vs. bottom nav) —
  // see its own doc — so this page's layout switches together with the
  // shell instead of a 768–1023px gap where the sidebar shows but this
  // still renders its mobile branch.
  const isDesktop = useMedia("(min-width: 1024px)");
  const utils = trpc.useUtils();
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [sharingOrderId, setSharingOrderId] = useState<string | null>(null);
  const [openMenuOrderId, setOpenMenuOrderId] = useState<string | null>(null);
  // Tracks which draft's card was just tapped, purely for the loading
  // overlay it renders while its destination route mounts — never reset,
  // since a successful tap always navigates away (unmounting this page)
  // and a failed one leaves the overlay up, which is the same "something's
  // stuck" signal a real hang would need to show anyway.
  const [navigatingId, setNavigatingId] = useState<string | null>(null);

  const deleteDraft = trpc.orders.deleteDraft.useMutation({
    onSuccess: () => {
      utils.orders.list.invalidate();
      setDeletingOrderId(null);
    },
  });

  const duplicateDraft = trpc.orders.duplicateDraft.useMutation({
    onSuccess: () => {
      utils.orders.list.invalidate();
    },
  });

  // Bottom sheet closes itself (backdrop click, X, drag-dismiss) — none of
  // those originate from a click on the underlying <Link>, so unlike
  // toggleMenu below there's no navigation to guard against.
  const closeMenu = () => setOpenMenuOrderId(null);

  const drafts = [...(orders ?? [])]
    .filter((o) => o.status === "CREATING")
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const requestDelete = (e: React.MouseEvent, orderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setOpenMenuOrderId(null);
    setDeletingOrderId(orderId);
  };

  const requestDuplicate = (e: React.MouseEvent, orderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setOpenMenuOrderId(null);
    duplicateDraft.mutate({ orderId });
  };

  const toggleMenu = (e: React.MouseEvent, orderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setOpenMenuOrderId((prev) => (prev === orderId ? null : orderId));
  };

  const requestShare = (e: React.MouseEvent, orderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setOpenMenuOrderId(null);
    setSharingOrderId(orderId);
  };

  const deleteModal = deletingOrderId && (
    <ConfirmDeleteModal
      title={t("orders.draft_page.delete_modal.title", "Supprimer ce brouillon ?")}
      description={t(
        "orders.draft_page.delete_modal.description",
        "Cette action est irréversible. Le brouillon sera définitivement supprimé.",
      )}
      confirmLabel={t("orders.draft_page.delete_modal.confirm", "Supprimer")}
      isPending={deleteDraft.isPending}
      onConfirm={() => deleteDraft.mutate({ orderId: deletingOrderId })}
      onClose={() => setDeletingOrderId(null)}
    />
  );

  const shareModal = sharingOrderId && (
    <ShareOrderModal
      orderId={sharingOrderId}
      onClose={() => setSharingOrderId(null)}
    />
  );

  const header = (
    <PageHeader
      title={t("orders.draft_page.header.title", "Brouillons")}
      subtitle={
        isLoading ? (
          <Skeleton height={13} width={90} />
        ) : drafts.length > 0 ? (
          t("orders.draft_page.header.subtitle", "{{count}} livre{{suffix}} en cours", {
            count: drafts.length,
            suffix: drafts.length > 1 ? "s" : "",
          })
        ) : undefined
      }
      showNotificationBell
    />
  );

  if (isLoading) {
    return (
      <>
        {header}
        {isDesktop ? (
          <div className={styles.deskContent}>
            <div className={styles.deskGrid}>
              {Array.from({ length: 4 }, (_, i) => (
                <div className={styles.deskCard} key={i}>
                  <Skeleton
                    className={styles.deskCover}
                    height="auto"
                    borderRadius={0}
                    style={COVER_SKELETON_STYLE}
                  />
                  <div className={styles.deskMeta}>
                    <Skeleton height={16} width="70%" />
                    <Skeleton height={12} width="40%" style={{ marginTop: 6 }} />
                    <Skeleton height={12} width="55%" style={{ marginTop: 6 }} />
                    {/* Static chrome — the label/icons never change, only
                        this card's title/type/dates above are waiting on
                        data — so these render for real, just non-interactive
                        until the real order backs them. */}
                    <div className={styles.deskFoot}>
                      <span className={`${styles.deskContinue} ${styles.deskContinue_disabled}`}>
                        <Pencil size={15} /> {t("orders.draft_page.continue", "Continuer")}
                      </span>
                      <button type="button" className={styles.deskMore} disabled aria-hidden tabIndex={-1}>
                        <Share2 size={15} />
                      </button>
                      <button type="button" className={styles.deskMore} disabled aria-hidden tabIndex={-1}>
                        <Copy size={15} />
                      </button>
                      <button type="button" className={styles.deskDelete} disabled aria-hidden tabIndex={-1}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {/* Static and fully functional (no data dependency) — same
                  position it holds once loaded. */}
              <Link to="/shop" className={styles.deskNew}>
                <div className={styles.deskNewIcon}>
                  <Plus size={30} strokeWidth={2.4} />
                </div>
                <div className={styles.deskNewLabel}>
                  {t("orders.draft_page.new_creation", "New creation")}
                </div>
              </Link>
            </div>
          </div>
        ) : (
          <div className={styles.content}>
            <div className={styles.resume}>
              <Skeleton
                className={styles.resumeThumb}
                width={56}
                height={70}
                borderRadius="var(--gb-radius-sm)"
                style={COVER_SKELETON_STYLE}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <Skeleton height={15} width="70%" />
                <Skeleton height={12} width="50%" style={{ marginTop: 6 }} />
                <Skeleton height={12} width="60%" style={{ marginTop: 6 }} />
              </div>
            </div>
            <button type="button" className={styles.continueBtn} disabled aria-hidden tabIndex={-1}>
              <Play size={18} strokeWidth={2.5} />
              {t("orders.draft_page.continue_editing", "Continuer l'édition")}
            </button>
            <div className={styles.sectionHeader}>
              <p className={styles.sectionTitle}>
                {t("orders.draft_page.all_drafts", "Tous les brouillons")}
              </p>
            </div>
            <div className={styles.list}>
              {Array.from({ length: 3 }, (_, i) => (
                <div className={styles.row} key={i}>
                  <Skeleton
                    className={styles.rowThumb}
                    width={56}
                    height={56}
                    borderRadius="var(--gb-radius-sm)"
                    style={COVER_SKELETON_STYLE}
                  />
                  <div className={styles.rowInfo}>
                    <Skeleton height={14} width="65%" />
                    <Skeleton height={11} width="40%" style={{ marginTop: 4 }} />
                    <Skeleton height={11} width="50%" style={{ marginTop: 4 }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </>
    );
  }

  if (drafts.length === 0) {
    return (
      <>
        {header}
        <EmptyPage
          title={t("orders.draft_page.empty.title", "Aucun brouillon")}
          illustration={Illustrations.DraftsEmpty}
          className={styles.empty}
        >
          <Link to="/shop" className={styles.ctaBtn}>
            <Plus size={16} strokeWidth={2.5} /> {t("orders.draft_page.new_creation", "New creation")}
          </Link>
        </EmptyPage>
      </>
    );
  }

  const first = drafts[0];
  const firstInfo = draftInfo(t, first);

  if (isDesktop) {
    return (
      <>
        {header}
        <div className={styles.deskContent}>
          <div className={styles.deskGrid}>
            <AnimatePresence initial={false} mode="popLayout">
              {drafts.map((order) => (
                <DraftDeskCard
                  key={order.id}
                  order={order}
                  info={draftInfo(t, order)}
                  t={t}
                  duplicatePending={duplicateDraft.isPending && duplicateDraft.variables?.orderId === order.id}
                  isNavigating={navigatingId === order.id}
                  onNavigate={setNavigatingId}
                  onDuplicate={requestDuplicate}
                  onDelete={requestDelete}
                  onShare={requestShare}
                />
              ))}
            </AnimatePresence>
            <Link to="/shop" className={styles.deskNew}>
              <div className={styles.deskNewIcon}>
                <Plus size={30} strokeWidth={2.4} />
              </div>
              <div className={styles.deskNewLabel}>
                {t("orders.draft_page.new_creation", "New creation")}
              </div>
            </Link>
          </div>
        </div>
        {deleteModal}
        {shareModal}
      </>
    );
  }

  return (
    <>
      {header}
      <div className={styles.content}>
        <DraftMobileResume
          order={first}
          info={firstInfo}
          t={t}
          isNavigating={navigatingId === first.id}
          onNavigate={setNavigatingId}
        />

        <div className={styles.sectionHeader}>
          <p className={styles.sectionTitle}>
            {t("orders.draft_page.all_drafts", "Tous les brouillons")}
          </p>
        </div>
        <div className={styles.list}>
          <AnimatePresence initial={false} mode="popLayout">
            {drafts.map((order) => (
              <DraftRow
                key={order.id}
                order={order}
                info={draftInfo(t, order)}
                t={t}
                isMenuOpen={openMenuOrderId === order.id}
                duplicatePending={duplicateDraft.isPending && duplicateDraft.variables?.orderId === order.id}
                isNavigating={navigatingId === order.id}
                onNavigate={setNavigatingId}
                onToggleMenu={toggleMenu}
                onClose={closeMenu}
                onDuplicate={requestDuplicate}
                onDelete={requestDelete}
                onShare={requestShare}
              />
            ))}
          </AnimatePresence>
        </div>
        <Link to="/shop" className={styles.newBtn}>
          <Plus size={18} strokeWidth={2.5} /> {t("orders.draft_page.new_creation", "New creation")}
        </Link>
      </div>
      {deleteModal}
      {shareModal}
    </>
  );
};
