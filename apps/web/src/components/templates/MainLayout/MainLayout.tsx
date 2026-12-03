import { Suspense, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, useOutlet, useNavigate, useLocation } from "react-router-dom";
import { classNames } from "@hubside/ui";
import { Plus, ChevronsLeft } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useMedia, useLocalStorage } from "react-use";
import { SectionLoader, WebviewHeaderShadow } from "@/components/atoms";
import { NavBar, customerNavs, proNavs } from "@/components/organisms/NavBar";
import { CreateClientProductModal } from "@/components/molecules";
import { useWebview } from "@/components/hooks";
import { useAuthentication } from "@/components/providers";
import hikayaLogo from "@/assets/hikaya-logo.png";

import styles from "./MainLayout.module.css";

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Index of the nav section a pathname belongs to (matches the longest `to`
 * prefix, so nested routes like /pro/projects/123 still resolve to
 * "projects"), or -1 if it isn't under any top-level nav section. */
function getNavIndex(pathname: string, navs: { to: string }[]): number {
  let bestIndex = -1;
  let bestLength = -1;
  navs.forEach((nav, i) => {
    if (pathname.startsWith(nav.to) && nav.to.length > bestLength) {
      bestIndex = i;
      bestLength = nav.to.length;
    }
  });
  return bestIndex;
}

// Same slide-by-direction pattern as BookSidebar's designPanelSlideVariants
// (used for the "Choose a cover" flow and its sub-panels) — ported here so
// switching between top-level nav sections on mobile (Home/Projects/...)
// feels the same as the rest of the app, instead of the plain fade/8px
// nudge desktop still uses.
const pageSlideVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction > 0 ? "100%" : "-100%" }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction > 0 ? "-100%" : "100%" }),
};
const PAGE_SLIDE_TRANSITION = { duration: 0.25, ease: "easeInOut" as const };
// Route pages are lazy() now (see App.tsx) — a not-yet-loaded chunk suspends
// while its route renders. This has to be caught *inside* MainLayout, right
// where {outletElement} is rendered below, rather than by App.tsx's own
// top-level Suspense: catching it up there would unmount all of MainLayout
// (nav, sidebar, and critically the AnimatePresence/SlidePage machinery
// above) every time a route's chunk was still in flight, tearing down an
// in-progress slide transition instead of just showing a brief loader in
// its place — exactly the stuck/stacked-page failure SlidePage's own
// failsafe above was written for, just from a new trigger.
const RoutePageFallback = () => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1, minHeight: "50vh" }}>
    <SectionLoader immediate />
  </div>
);
// Comfortably past PAGE_SLIDE_TRANSITION's 250ms — this only ever fires if
// the animation genuinely never completed, not as a normal-path timer race.
const SLIDE_STUCK_FAILSAFE_MS = 600;

/**
 * Wraps each mobile page's slide-in motion.div with a failsafe against
 * framer-motion's AnimatePresence losing track of a transition under rapid/
 * overlapping navigation (double-tapping a nav item, swiping through
 * screens quickly — exactly the kind of impatient tapping a real user does
 * on a slow connection). NavBar.tsx's own upload/nav-items crossfade hit
 * this same class of bug before (see its own comment on why it dropped
 * `mode="wait"` — "framer-motion's own sequencing wedging"). Confirmed live
 * via Chrome DevTools, two distinct failure shapes from the same root cause:
 *
 * 1. The incoming page mounts with real content, but its motion.div gets
 *    stuck at `opacity:0, transform:translateX(~100%)` forever — the screen
 *    goes/stays blank even though the route change and data load both
 *    succeeded.
 * 2. An intermediate page from a rapid A→B→C navigation never gets told to
 *    exit at all: it sits fully opaque, `transform:none`, `pointer-events:
 *    auto`, stacked exactly on top of the real current page — an invisible
 *    (behind the real page) but still fully interactive duplicate that
 *    never unmounts.
 *
 * Neither is a data/timing issue this app's own code causes — both are
 * framer-motion failing to carry a transition to completion under rapid
 * input. This component doesn't fix that sequencing; it guarantees the
 * page can never stay invisible (case 1) or stick around as a dead
 * interactive layer (case 2) because of it.
 */
const SlidePage = ({
  children,
  direction,
  path,
  noNavPadding,
}: {
  children: ReactNode;
  direction: number;
  path: string;
  /** True for a page that hides the bottom nav despite still using the
   * mobile slide transition (AlbumPage's own isAlbumDetail — unlike
   * isPrintFlow, which skips the slide transition entirely, see
   * useMobileSlide above) — drops .mobilePage's own hardcoded 90px reserved
   * for the nav, which would otherwise leave a dead gap under content that
   * no longer has a nav to clear. */
  noNavPadding?: boolean;
}) => {
  const elRef = useRef<HTMLDivElement>(null);
  const failsafeRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    failsafeRef.current = setTimeout(() => {
      const el = elRef.current;
      if (!el) return;
      if (window.location.pathname !== path) {
        // Neither the current route nor properly mid-exit after a full
        // transition window — orphaned (case 2 above). Hide it and stop it
        // intercepting clicks instead of leaving a dead interactive page
        // behind; React will actually unmount it whenever AnimatePresence
        // next reconciles.
        el.style.display = "none";
        el.style.pointerEvents = "none";
        return;
      }
      if (getComputedStyle(el).opacity !== "1") {
        // Stuck invisible (case 1 above).
        el.style.opacity = "1";
        el.style.transform = "none";
      }
    }, SLIDE_STUCK_FAILSAFE_MS);
    return () => clearTimeout(failsafeRef.current);
  }, [path]);

  return (
    <motion.div
      ref={elRef}
      custom={direction}
      variants={pageSlideVariants}
      initial="enter"
      animate="center"
      exit="exit"
      transition={PAGE_SLIDE_TRANSITION}
      className={classNames(styles.mobilePage, noNavPadding && styles.mobilePage_noNav)}
      onAnimationComplete={() => clearTimeout(failsafeRef.current)}
    >
      {children}
    </motion.div>
  );
};

export const MainLayout = () => {
  const { t } = useTranslation("pro");
  const isWebview = useWebview();
  const { user, isPro, isSuspended } = useAuthentication();
  const navigate = useNavigate();
  const location = useLocation();
  // A live `<Outlet/>` always reflects the CURRENT route, even inside the
  // exiting page's motion.div that AnimatePresence is still holding onto
  // mid-animation — so the "old" page would instantly start showing the
  // new page's content (or briefly render neither while both wrappers
  // raced to the same live route), which read as a blank flash. Capturing
  // the matched element once via useOutlet() instead freezes it as a plain
  // value, so the exiting wrapper keeps showing what it had.
  const outletElement = useOutlet();
  const [showCreateProject, setShowCreateProject] = useState(false);
  // Matches the breakpoint MainLayout.module.css already swaps sidebar/bottom
  // nav at (see .bottomNavContainer's `@media (min-width: 1024px)`), so this
  // and the nav's own visibility agree on what "mobile" means — also the
  // same 1023px cutoff the rest of the app (print book editor, most
  // modals) uses, so the shell and page content switch to desktop mode
  // together instead of leaving a 768–1023px gap where the sidebar shows
  // but page content still renders its mobile layout.
  const isMobile = useMedia("(max-width: 1023px)");
  // Desktop-only sidebar collapse, remembered across visits. Default via
  // destructuring (not the hook's own default arg) and toggled by passing
  // the negated value we already have, not the functional-updater form —
  // same react-use useLocalStorage stale-closure workaround as AlbumPage's
  // identical isCompactView toggle (see its own comment for the full
  // explanation).
  const [isSidebarCollapsed = false, setIsSidebarCollapsed] = useLocalStorage<boolean>(
    "sidebar-collapsed",
    false,
  );

  const isPrintFlow = location.pathname.includes("/print/");
  // AlbumPage is the same kind of full-screen, self-contained page as the
  // print flow's own editors (own header/actions — Share/Sort/Upload/⋮ —
  // and its own mobile sheets), not one of the nav's sections in the way
  // the plain /albums list page is — so the bottom nav hides here too, same
  // as isPrintFlow below. Scoped to exactly one path segment after
  // "/albums/" (the detail page itself), not its own edit/photos or
  // edit/cover sub-routes, which still show the nav today.
  const isAlbumDetail = /^\/albums\/[^/]+\/?$/.test(location.pathname);
  // The print book editor is its own full-screen, self-contained flow (own
  // header/toolbars, own Sort/Delete transitions, bottom nav hidden) — it
  // isn't one of the nav sections this slide is meant to connect, so it
  // keeps the plain fade instead.
  const useMobileSlide = isMobile && !isPrintFlow;

  const handleNewCreation = () => {
    if (isPro) {
      setShowCreateProject(true);
      return;
    }
    navigate("/shop");
  };

  // Direction for the mobile slide transition below: forward (1) when the
  // new path sits later in the nav order than the previous one, backward
  // (-1) otherwise. Computed during render (not an effect) so the very
  // transition this tick plays already has the right direction — same
  // render-phase-update approach as DeletePagesOverlay's isRendered.
  const navs = isPro ? proNavs : customerNavs;
  const prevPathRef = useRef(location.pathname);
  const directionRef = useRef(1);
  if (prevPathRef.current !== location.pathname) {
    const prevIndex = getNavIndex(prevPathRef.current, navs);
    const currIndex = getNavIndex(location.pathname, navs);
    directionRef.current =
      prevIndex >= 0 && currIndex >= 0 && currIndex !== prevIndex
        ? (currIndex > prevIndex ? 1 : -1)
        : 1;
    prevPathRef.current = location.pathname;
  }

  return (
    <div className={classNames(styles.shell, isSidebarCollapsed && styles.shell_collapsed)}>
      {isWebview && <WebviewHeaderShadow />}

      {/* Desktop sidebar */}
      {!isWebview && (
        <>
          {/* Sibling of <aside>, not a child of it — .sidebar has its own
              overflow-y:auto (for the nav/promo content scrolling inside
              it), and setting overflow-y alone forces overflow-x to auto
              too (CSS spec, not a bug), which was silently clipping this
              button's right half wherever it stuck out past the sidebar's
              own edge. Positioned off .shell instead (see .module.css),
              tracking --sidebar-width so it still follows the border
              through the collapse/expand transition. */}
          <button
            type="button"
            className={classNames(styles.sideCollapseBtn, styles.tooltipTrigger)}
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            aria-pressed={isSidebarCollapsed}
            aria-label={
              isSidebarCollapsed
                ? t("sidebar.expand", "Expand sidebar")
                : t("sidebar.collapse", "Collapse sidebar")
            }
            data-tooltip={
              isSidebarCollapsed
                ? t("sidebar.expand", "Expand sidebar")
                : t("sidebar.collapse", "Collapse sidebar")
            }
          >
            {/* One icon, rotated via CSS (see .shell_collapsed
                .sideCollapseBtnIcon) rather than swapping between two —
                swapping components can't transition smoothly across the
                mount/unmount, a rotation on the same element can. */}
            <span className={styles.sideCollapseBtnIcon}>
              <ChevronsLeft size={16} />
            </span>
          </button>

          <aside
            className={classNames(styles.sidebar, isSidebarCollapsed && styles.sidebar_collapsed)}
          >
            <Link to="/" className={styles.sideLogoText}>
              <img src={hikayaLogo} alt="Hikaya" className={styles.sideLogoImg} />
              {/* Always mounted now, faded/shrunk via CSS instead of a hard
                  conditional unmount — the old {!collapsed && <span/>}
                  removed this instantly, before .sidebar's own width had
                  finished easing, so the box spent the first half of every
                  transition visibly too wide for content that had already
                  vanished (or, expanding, too narrow for text that had
                  already popped back to full size). See .sideLogoName's own
                  comment for the fade/stagger timing. */}
              <span className={styles.sideLogoName}>Hikaya</span>
            </Link>

            <button
              onClick={handleNewCreation}
              className={classNames(styles.sideCta, isSidebarCollapsed && styles.tooltipTriggerRight)}
              aria-label={isPro ? t("new_project", "New project") : "New Creation"}
              data-tooltip={
                isSidebarCollapsed
                  ? isPro
                    ? t("new_project", "New project")
                    : "New Creation"
                  : undefined
              }
            >
              <Plus size={18} strokeWidth={2.5} />
              <span className={styles.sideCtaLabel}>
                {isPro ? t("new_project", "New project") : "New Creation"}
              </span>
            </button>

            <NavBar variant="sidebar" collapsed={isSidebarCollapsed} />

            <div className={styles.sideSpacer} />

            {/* Icon-only rail has no room for this, and it's promotional
                rather than functional — gone entirely when collapsed, but
                via a real exit animation (AnimatePresence) instead of an
                instant unmount, so its neighbors don't jump the moment it's
                gone. */}
            <AnimatePresence initial={false}>
              {!isSidebarCollapsed && (
                <motion.div
                  key="sidePromo"
                  className={styles.sidePromo}
                  initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                  animate={{ opacity: 1, height: "auto", marginBottom: 16 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                  transition={{ duration: 0.2, ease: "easeInOut" }}
                >
                  <strong className={styles.sidePromoTitle}>Memory Box</strong>
                  <p className={styles.sidePromoText}>
                    Your photos delivered free all year!
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {user && (
              <Link
                to="/account"
                className={classNames(styles.sideUser, isSidebarCollapsed && styles.tooltipTriggerRight)}
                aria-label={user.name ?? user.email ?? undefined}
                data-tooltip={isSidebarCollapsed ? (user.name ?? user.email ?? undefined) : undefined}
              >
                <div className={styles.avatar}>{getInitials(user.name)}</div>
                {/* Always mounted, same fade/shrink treatment as the other
                    labels — see .sideUserInfo in .module.css. */}
                <div className={styles.sideUserInfo}>
                  <p className={styles.sideUserName}>{user.name ?? "—"}</p>
                  <p className={styles.sideUserEmail}>{user.email}</p>
                </div>
              </Link>
            )}
          </aside>
        </>
      )}

      {/* Main content */}
      <main
        className={classNames(
          styles.main,
          isPrintFlow && styles.main_print,
          useMobileSlide && styles.main_mobileSlide,
        )}
      >
        {isSuspended ? (
          <div className={styles.suspendedBanner} role="status">
            Your account is suspended. You can view your library, but you cannot
            upload, order, or edit until it is restored.
          </div>
        ) : null}
        {useMobileSlide ? (
          // No `mode="wait"` here — the exiting and entering pages need to
          // be mounted and animating at the same time (each absolutely
          // positioned via .mobilePage, see the CSS) so one slides out
          // while the other slides in, instead of leaving a visible gap
          // between the old page fully leaving and the new one mounting.
          <AnimatePresence initial={false} custom={directionRef.current}>
            <SlidePage
              key={location.pathname}
              direction={directionRef.current}
              path={location.pathname}
              noNavPadding={isAlbumDetail}
            >
              <Suspense fallback={<RoutePageFallback />}>{outletElement}</Suspense>
            </SlidePage>
          </AnimatePresence>
        ) : (
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            style={{ flex: 1, display: "flex", flexDirection: "column" }}
          >
            <Suspense fallback={<RoutePageFallback />}>{outletElement}</Suspense>
          </motion.div>
        )}
      </main>

      {/* Mobile bottom nav */}
      {!isWebview && !isPrintFlow && !isAlbumDetail && (
        <div className={styles.bottomNavContainer}>
          <NavBar variant="bottom" />
        </div>
      )}

      {showCreateProject && (
        <CreateClientProductModal onClose={() => setShowCreateProject(false)} />
      )}
    </div>
  );
};
