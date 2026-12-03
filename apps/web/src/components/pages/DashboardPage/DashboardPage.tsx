import { useRef } from "react";
import { Link } from "react-router-dom";
import { useMedia } from "react-use";
import { useTranslation } from "react-i18next";
import { WandSparkles, Play, Gift, ChevronRight, ChevronLeft, BookImage } from "lucide-react";
import { SectionLoader, Skeleton } from "@/components/atoms";
import { PageHeader } from "@/components/molecules";
import { useAuthentication } from "@/components/providers";
import { SHOP_CATEGORIES, getShopCategoryHref } from "@/locales/lib/shopCatalog";
import { trpc } from "@/locales/lib/trpc";
import { OrderCoverThumb, useOrderContinueUrl } from "@/components/pages/shared/OrderCoverThumb";
import { ProDashboardHome } from "./ProDashboardHome";

import styles from "./DashboardPage.module.css";
import { orders } from "../../../../../../packages/db/schema/orders";

// "What do you want to create today?" only teases the top 3 (photo books,
// calendars, photo prints) — the full catalog is one tap away via its own
// "See all" link to /shop, so this stays a quick-pick shortcut row rather
// than repeating the whole shop grid.
const DASHBOARD_SHOP_CATEGORIES = SHOP_CATEGORIES.slice(0, 3);

// .miniCoverWrap/.deskResumeCover/.resumeCover all set their own
// `background` (a flat cream fill) — same specificity as Skeleton's own
// shimmer background, so which one actually wins depends on CSS module
// bundling order rather than anything in this file. Forcing it inline
// (always wins) instead of gambling on that order leaving the shimmer
// invisible under the flat fill. Lighter than Skeleton.module.css's own
// --gb-line/--gb-line-strong pair by request.
const COVER_SKELETON_STYLE = {
  background: "linear-gradient(100deg, #F2F2F2 30%, #E8E8E8 50%, #F2F2F2 70%)",
  backgroundSize: "200% 100%",
} as const;

type Order = {
  id: string;
  status: string;
  albumId: string | null;
  cost: number | null;
  updatedAt: string | Date;
  album?: { title: string; coverPhotoId: string | null } | null;
  product?: { type: string; name: string; specs?: unknown } | null;
};

/**
 * Draft orders resume via the correct in-progress step (book editor, or
 * print selection/checkout depending on whether photos were picked yet —
 * see useOrderContinueUrl); finished orders just go to their detail page.
 * `useContinue: false` skips the printInfo lookup entirely for orders that
 * don't need it (nothing to resume).
 */
const OrderLink = ({
  order,
  useContinue,
  className,
  children,
}: {
  order: Order;
  useContinue: boolean;
  className: string;
  children: React.ReactNode;
}) => {
  const continueUrl = useOrderContinueUrl(order, { enabled: useContinue });
  const to = useContinue ? continueUrl : `/orders/${order.id}`;
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
};

const CoverThumb = ({
  coverPhotoId,
  className,
}: {
  coverPhotoId?: string | null;
  className: string;
}) => {
  const { data } = trpc.photos.getSignedUrl.useQuery(
    { photoId: coverPhotoId!, size: "thumb" },
    { enabled: !!coverPhotoId },
  );
  return (
    <div
      className={className}
      style={data?.url ? { backgroundImage: `url(${data.url})` } : undefined}
    />
  );
};

export const DashboardPage = () => {
  const { isPro, isSessionConfirmed } = useAuthentication();
  // isPro can still reflect a *previous* account cached in this tab until
  // the real session round-trip confirms it (see AuthenticationProvider's
  // isSessionConfirmed doc comment) — branching on it before that resolves
  // is what caused the wrong dashboard (customer vs pro) to flash on
  // account switch. A brief neutral loader here is a real, unavoidable
  // wait, not a fixable one — DashboardPage.tsx.
  if (!isSessionConfirmed) return <SectionLoader expanded />;
  if (isPro) return <ProDashboardHome />;
  return <CustomerDashboardHome />;
};

const CustomerDashboardHome = () => {
  const { t } = useTranslation(["common"]);
  const { user } = useAuthentication();
  const { data: orders, isLoading } = trpc.orders.list.useQuery();

  // Matches MainLayout's own shell breakpoint (sidebar vs. bottom nav) —
  // see its own doc — so this page's layout switches together with the
  // shell instead of a 768–1023px gap where the sidebar shows but this
  // still renders its mobile branch.
  const isDesktop = useMedia("(min-width: 1024px)");
  // Narrower slice of the isDesktop range (tablet landscape / small
  // laptop) — same 1024-1395px tier PrintBook.module.css and
  // PrintUnitEditorPage.module.css already use for this kind of density
  // adjustment. Only consulted by the "What do you want to create today?"
  // shortcut cards below, to pick the mobile-style .shortcut card design
  // over .deskShort at this width — see that section's own comment.
  const isTabletWidth = useMedia("(min-width: 1024px) and (max-width: 1395px)");
  const recentsRef = useRef<HTMLDivElement>(null);
  const scrollRecents = (dir: 1 | -1) => {
    recentsRef.current?.scrollBy({ left: dir * 340, behavior: "smooth" });
  };

  const STATUS_LABELS: Record<string, string> = {
    CREATING: t("dashboard.status.creating", "Draft"),
    CONFIRMED: t("dashboard.status.confirmed", "Confirmed"),
    PROCESSING: t("dashboard.status.processing", "Processing"),
    SUBMITTED: t("dashboard.status.submitted", "Submitted"),
    PRINTING: t("dashboard.status.printing", "Printing"),
    SHIPPED: t("dashboard.status.shipped", "Shipped"),
    DELIVERED: t("dashboard.status.delivered", "Delivered"),
    FAILED: t("dashboard.status.failed", "Failed"),
    CANCELLED: t("dashboard.status.cancelled", "Cancelled"),
  };

  const firstName = (name?: string | null) =>
    name?.split(" ")[0] ?? t("dashboard.greeting.fallback_name", "there");

  // Deliberately NOT an early `if (isLoading) return <Loader expanded />`
  // (this page's own previous behavior) — the hero/shortcuts/promo sections
  // below have no dependency on `orders` at all, so blocking them behind
  // this one query meant every fresh visit (no cached orders yet — the
  // common case coming from MainLayout's mobile slide transition) painted a
  // blank loader for the whole page instead of the parts that were already
  // able to render. Only the two sections that actually need `orders`
  // (resume card, recent creations rail) render their own skeleton stand-in
  // below while isLoading, and swap to the real thing once it resolves.
  const sorted = [...(orders ?? [])].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  const draftOrder = sorted.find((o) => o.status === "CREATING");
  const recent = sorted.filter((o) => o.id !== draftOrder?.id).slice(0, 6);

  const minPages =
    draftOrder?.product?.type === "BOOK"
      ? ((draftOrder.product.specs as { minPages?: number } | undefined)?.minPages ?? undefined)
      : undefined;
  const draftCount = draftOrder?.cost ?? 0;
  const draftPct =
    minPages && draftCount > 0 ? Math.min(100, Math.round((draftCount / minPages) * 100)) : null;

  const greeting = (
    <PageHeader
      title={t("dashboard.greeting.title", "Hello, {{name}} 👋", { name: firstName(user?.name) })}
      subtitle={t("dashboard.greeting.subtitle", "Ready to create a new memory?")}
      showNotificationBell
    />
  );

  const promo = (
    <Link to="/shop/photo-books" className={styles.promo}>
      <div className={styles.promoIcon}>
        <Gift size={22} strokeWidth={2} />
      </div>
      <div className={styles.promoText}>
        <div className={styles.promoTitle}>
          {t("dashboard.promo.title", "-20% on your first photo book")}
        </div>
        <div className={styles.promoSub}>
          {t("dashboard.promo.subtitle", "Code HIKAYA20 · cash on delivery")}
        </div>
      </div>
      <ChevronRight size={20} />
    </Link>
  );

  const draftTitle = t("dashboard.resume.title", "Resume “{{title}}”", {
    title:
      draftOrder?.album?.title ??
      draftOrder?.product?.name ??
      t("dashboard.resume.fallback_title", "your draft"),
  });

  const draftMeta =
    draftPct !== null
      ? t("dashboard.resume.pages_progress", "{{count}}/{{max}} pages", {
          count: draftCount,
          max: minPages,
        })
      : t("dashboard.resume.in_progress", "In progress");

  // Same card-header + rail presentation as ProDashboardHome's own "Recent
  // projects" (title, scroll arrows, and a "See all" link together in one
  // header; arrows hidden on mobile via .carouselArrow's own media query
  // rather than a second copy of this block) — one shared rail instead of
  // the old desktop-only big-card / mobile-only plain-rail split.
  const recentCreations = isLoading ? (
    <div>
      <div className={styles.cardHeader}>
        <span className={styles.cardTitle}>{t("dashboard.section.your_creations", "Your creations")}</span>
      </div>
      <div className={styles.rail}>
        {[0, 1, 2].map((i) => (
          <div className={styles.mini} key={i}>
            {/* Same aspect-ratio/border/shadow as the real .miniCoverWrap
                (className), but borderRadius passed explicitly rather than
                left to that class — Skeleton's own .root already sets its
                own border-radius, and relying on two same-specificity
                classes to agree on which one wins for the same property is
                fragile (depends on CSS module bundling order). */}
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
  ) : recent.length > 0 && (
    <div>
      <div className={styles.cardHeader}>
        <span className={styles.cardTitle}>{t("dashboard.section.your_creations", "Your creations")}</span>
        <div className={styles.cardHeaderActions}>
          <button
            type="button"
            className={styles.carouselArrow}
            onClick={() => scrollRecents(-1)}
            aria-label={t("dashboard.section.scroll_left", "Scroll left")}
          >
            <ChevronLeft size={16} strokeWidth={2.5} />
          </button>
          <button
            type="button"
            className={styles.carouselArrow}
            onClick={() => scrollRecents(1)}
            aria-label={t("dashboard.section.scroll_right", "Scroll right")}
          >
            <ChevronRight size={16} strokeWidth={2.5} />
          </button>
          <Link to="/drafts" className={styles.cardHeaderLink}>
            {t("dashboard.section.see_all", "See all")}
          </Link>
        </div>
      </div>
      <div className={styles.rail} ref={recentsRef}>
        {recent.map((order) => {
          const title = order.album?.title || order.product?.name || t("orders.order", "Order");
          const isDraft = order.status === "CREATING";
          const statusKey = order.status.toLowerCase();
          const badgeClass = styles[`badge_${statusKey}` as keyof typeof styles];
          return (
            <OrderLink order={order} useContinue={isDraft} key={order.id} className={styles.mini}>
              <div className={styles.miniCoverWrap}>
                <OrderCoverThumb order={order} />
                <span className={`${styles.miniBadge} ${badgeClass ?? ""}`}>
                  {STATUS_LABELS[order.status] ?? order.status}
                </span>
              </div>
              <div className={styles.miniTitle}>{title}</div>
            </OrderLink>
          );
        })}
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <>
        {greeting}
        <div className={styles.dash}>
          <div className={styles.main}>
            <div className={styles.deskHero}>
              <div className={styles.heroText}>
                <div className={styles.deskHeroTitle}>
                  {t("dashboard.hero.title", "Create a photo book")}
                </div>
                <div className={styles.heroSub}>
                  {t(
                    "dashboard.hero.subtitle",
                    "Import your photos, choose a format, and our editor handles the layout.",
                  )}
                </div>
                <Link to="/print/book" className={styles.heroCta}>
                  <WandSparkles size={18} strokeWidth={2.5} /> {t("dashboard.hero.cta", "Start a book")}
                </Link>
              </div>
              <div className={styles.deskHeroIcon}>
                <BookImage size={46} strokeWidth={1.5} />
              </div>
            </div>

            <div className={styles.sectionHeader}>
              <p className={styles.sectionTitle}>
                {t("dashboard.section.create_today", "What do you want to create today?")}
              </p>
              <Link to="/shop" className={styles.sectionLink}>
                {t("dashboard.section.see_all", "See all")}
              </Link>
            </div>
            {/* Tablet width (1024-1395px, same tier PrintBook.module.css and
                PrintUnitEditorPage.module.css already use) reuses the
                mobile branch's own shortcut cards (image tile on top,
                title/price in normal flow underneath) instead of this
                section's wide-desktop-only .deskShort design — that one's
                fixed aspect-ratio bubble with the title overlaid on the
                image broke at tablet width (a wrapped two-line title no
                longer fit and got clipped by its own overflow:hidden). */}
            {isTabletWidth ? (
              <div className={styles.shortcuts}>
                {DASHBOARD_SHOP_CATEGORIES.map((category) => {
                  const { id, title, fromPrice, Icon, bg, image, tag } = category;
                  return (
                    <Link to={getShopCategoryHref(category)} key={id} className={styles.shortcut}>
                      <div
                        className={styles.shortcutCover}
                        style={image ? { backgroundImage: `url(${image})` } : { background: bg }}
                      >
                        {tag === "popular" && (
                          <span className={styles.shortcutTag}>
                            <Gift size={9} strokeWidth={2.5} /> {t("dashboard.section.popular", "Popular")}
                          </span>
                        )}
                        {!image && (
                          <div className={styles.shortcutIcon}>
                            <Icon size={18} strokeWidth={2} />
                          </div>
                        )}
                      </div>
                      <div className={styles.shortcutTitle}>{title}</div>
                      <div className={styles.shortcutPrice}>
                        {t("dashboard.section.from_price", "from")} <b>{fromPrice}</b>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className={styles.deskShorts}>
                {DASHBOARD_SHOP_CATEGORIES.map((category) => {
                  const { id, title, fromPrice, Icon, bg, image } = category;
                  return (
                    <Link to={getShopCategoryHref(category)} key={id} className={styles.deskShort}>
                      <div
                        className={styles.deskShortBubble}
                        style={image ? { backgroundImage: `url(${image})` } : { background: bg }}
                      >
                        {!image && <Icon size={44} strokeWidth={1.75} />}
                        <div className={styles.deskShortOverlay}>
                          <div className={styles.deskShortTitle}>{title}</div>
                          <div className={styles.deskShortPrice}>
                            {t("dashboard.section.from_price", "from")} <b>{fromPrice}</b>
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {recentCreations}
          </div>

          <div className={styles.aside}>
            {isLoading ? (
              <div className={styles.deskResume}>
                <Skeleton
                  className={styles.deskResumeCover}
                  height="auto"
                  borderRadius="var(--gb-radius-md)"
                  style={COVER_SKELETON_STYLE}
                />
                <Skeleton height={16} width="80%" />
                <Skeleton height={12} width="50%" style={{ marginTop: 6 }} />
                <button type="button" className={styles.deskResumeCta} disabled aria-hidden tabIndex={-1}>
                  <Play size={17} strokeWidth={2.6} /> {t("dashboard.resume.continue", "Continue editing")}
                </button>
              </div>
            ) : draftOrder && (
              <div className={styles.deskResume}>
                {/* The real rendered cover (same renderer as "Your creations"
                    below) instead of a flat coverPhotoId background-image —
                    a brand-new draft has no coverPhotoId yet, which used to
                    leave this as a big empty box dominating the sidebar. */}
                <div className={styles.deskResumeCover}>
                  <OrderCoverThumb order={draftOrder} />
                </div>
                <div className={styles.deskResumeTitle}>{draftTitle}</div>
                <div className={styles.resumeMeta}>{draftMeta}</div>
                {draftPct !== null && (
                  <div className={styles.bar}>
                    <div className={styles.barFill} style={{ width: `${draftPct}%` }} />
                  </div>
                )}
                <OrderLink order={draftOrder} useContinue className={styles.deskResumeCta}>
                  <Play size={17} strokeWidth={2.6} /> {t("dashboard.resume.continue", "Continue editing")}
                </OrderLink>
              </div>
            )}

            {promo}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {greeting}

      <div className={styles.content}>
        <div className={styles.hero}>
          <div className={styles.heroText}>
            <div className={styles.heroTitle}>{t("dashboard.hero.title", "Create a photo book")}</div>
            <div className={styles.heroSub}>
              {t(
                "dashboard.hero.subtitle",
                "Import your photos, choose a format, and our editor handles the layout.",
              )}
            </div>
            <Link to="/print/book" className={styles.heroCta}>
              <WandSparkles size={18} strokeWidth={2.5} /> {t("dashboard.hero.cta", "Start a book")}
            </Link>
          </div>
          <div className={styles.heroIcon}>
            <BookImage size={40} strokeWidth={1.5} />
          </div>
        </div>

        {isLoading ? (
          <div className={styles.resume}>
            {/* .resumeCover is a fixed 54×66 box, not an aspect-ratio one
                (unlike .deskResumeCover above) — Skeleton's own width/height
                props always win over the className's CSS as inline styles,
                so passing height="auto" here (copied from the aspect-ratio
                pattern) collapsed this to a full-width sliver instead of
                the real thumbnail's size. */}
            <Skeleton
              className={styles.resumeCover}
              width={54}
              height={66}
              borderRadius="var(--gb-radius-sm)"
              style={COVER_SKELETON_STYLE}
            />
            <div className={styles.resumeInfo}>
              <Skeleton height={15} width="75%" />
              <Skeleton height={12} width="45%" style={{ marginTop: 6 }} />
            </div>
          </div>
        ) : draftOrder && (
          <OrderLink order={draftOrder} useContinue className={styles.resume}>
            <CoverThumb coverPhotoId={draftOrder.album?.coverPhotoId} className={styles.resumeCover} />
            <div className={styles.resumeInfo}>
              <div className={styles.resumeTitle}>{draftTitle}</div>
              <div className={styles.resumeMeta}>{draftMeta}</div>
              {draftPct !== null && (
                <div className={styles.bar}>
                  <div className={styles.barFill} style={{ width: `${draftPct}%` }} />
                </div>
              )}
            </div>
            <div className={styles.resumeGo}>
              <Play size={16} strokeWidth={2.6} />
            </div>
          </OrderLink>
        )}

        <div className={styles.sectionHeader}>
          <p className={styles.sectionTitle}>
            {t("dashboard.section.create_today", "What do you want to create today?")}
          </p>
          <Link to="/shop" className={styles.sectionLink}>
            {t("dashboard.section.see_all", "See all")}
          </Link>
        </div>
        <div className={styles.shortcuts}>
          {DASHBOARD_SHOP_CATEGORIES.map((category) => {
            const { id, title, fromPrice, Icon, bg, image, tag } = category;
            return (
              <Link to={getShopCategoryHref(category)} key={id} className={styles.shortcut}>
                <div
                  className={styles.shortcutCover}
                  style={image ? { backgroundImage: `url(${image})` } : { background: bg }}
                >
                  {tag === "popular" && (
                    <span className={styles.shortcutTag}>
                      <Gift size={9} strokeWidth={2.5} /> {t("dashboard.section.popular", "Popular")}
                    </span>
                  )}
                  {!image && (
                    <div className={styles.shortcutIcon}>
                      <Icon size={18} strokeWidth={2} />
                    </div>
                  )}
                </div>
                <div className={styles.shortcutTitle}>{title}</div>
                <div className={styles.shortcutPrice}>
                  {t("dashboard.section.from_price", "from")} <b>{fromPrice}</b>
                </div>
              </Link>
            );
          })}
        </div>

        {promo}

        {recentCreations}
      </div>
    </>
  );
};
