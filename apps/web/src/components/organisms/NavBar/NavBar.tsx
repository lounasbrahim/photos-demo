import { forwardRef, useMemo } from "react";
import type { HTMLAttributes } from "react";
import { classNames } from "@hubside/ui";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookImage,
  Briefcase,
  Check,
  House,
  Loader2,
  Package,
  Pencil,
  TriangleAlert,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useAuthentication, useUploadContext } from "@/components/providers";

import styles from "./NavBar.module.css";

type Props = HTMLAttributes<HTMLElement> & {
  variant?: "bottom" | "sidebar";
  /** "sidebar" variant only — hides each item's label, centers the icon,
   * and adds a title tooltip in its place so the item is still identifiable
   * on hover. Ignored for "bottom" (mobile's pill nav is never collapsed). */
  collapsed?: boolean;
};

type NavItem = {
  id: string;
  label: string;
  to: string;
  end?: boolean;
  Icon: LucideIcon;
};

export const customerNavs: NavItem[] = [
  { id: "home",    label: "nav.home",       to: "/home",  end: true, Icon: House },
  { id: "albums",  label: "nav.albums",  to: "/albums",          Icon: BookImage },
  { id: "drafts",  label: "nav.drafts",     to: "/drafts",   Icon: Pencil },
  { id: "orders",  label: "nav.orders",     to: "/orders",          end: true, Icon: Package },
  { id: "account", label: "nav.account", to: "/account", end: true, Icon: User },
];

export const proNavs: NavItem[] = [
  { id: "home",    label: "nav.home",       to: "/home",  end: true, Icon: House },
  { id: "projects", label: "nav.pro_projects", to: "/pro/projects", Icon: Briefcase },
  { id: "clients", label: "nav.pro_clients", to: "/pro/clients",    Icon: Users },
  { id: "orders",  label: "nav.orders",     to: "/orders",          end: true, Icon: Package },
  { id: "account", label: "nav.account", to: "/account", end: true, Icon: User },
];

// Same 250ms easeInOut convention used for the "Choose a cover" full-screen
// slide (BookSidebar.tsx) — keeps the nav's own animated bits consistent
// with the rest of the app.
const NAV_INDICATOR_TRANSITION = { duration: 0.25, ease: "easeInOut" as const };

export const NavBar = forwardRef<HTMLElement, Props>(
  ({ variant = "bottom", collapsed = false, className, "aria-label": ariaLabel, ...props }, ref) => {
    const { t } = useTranslation("common");
    const { isPro } = useAuthentication();
    const navs = useMemo(() => (isPro ? proNavs : customerNavs), [isPro]);
    // Mobile has no room for both the bottom nav and a separate top banner
    // (UploadProgressBanner, desktop's equivalent) without one covering the
    // other — so on this variant, an in-flight upload takes over the pill
    // itself instead, same UploadContext every other upload UI reads.
    const { total, finished, successes } = useUploadContext();
    const isUploading = variant === "bottom" && total > 0;

    if (variant === "sidebar") {
      return (
        <nav
          ref={ref}
          className={classNames(styles.sideNav, collapsed && styles.sideNav_collapsed, className)}
          aria-label={ariaLabel ?? t("nav.label", "Navigation")}
          {...props}
        >
          {navs.map(({ to, id, label, end, Icon }) => (
            <NavLink
              key={id}
              to={to}
              end={end}
              className={({ isActive }) =>
                classNames(
                  styles.sideItem,
                  isActive && styles.sideItem_active,
                  collapsed && styles.tooltipTrigger,
                )
              }
              // Same custom dark-bubble tooltip as the sidebar's own
              // collapse button (MainLayout.module.css) — collapsed is the
              // one state where the icon alone has to carry the item's
              // meaning, so hovering still needs to surface it somehow.
              data-tooltip={collapsed ? t(label, label) : undefined}
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.div
                      layoutId="sidebar-nav-highlight"
                      className={styles.sideItemHighlight}
                      transition={NAV_INDICATOR_TRANSITION}
                    />
                  )}
                  <Icon size={20} strokeWidth={2} className={styles.sideItemContent} />
                  {/* Always mounted, faded/shrunk via CSS instead of a hard
                      conditional unmount — see .sideItemLabel's own comment
                      (same reasoning as MainLayout's sidebar labels: text
                      popping in/out instantly while the sidebar's own width
                      is still easing is what read as "squashed"). */}
                  <span className={classNames(styles.sideItemContent, styles.sideItemLabel)}>
                    {t(label, label)}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      );
    }

    const isDone = isUploading && finished === total;
    const hasFailures = isDone && successes < total;

    return (
      <nav
        ref={ref}
        className={classNames(
          styles.pill,
          isUploading && styles.pill_uploading,
          isDone && (hasFailures ? styles.pill_error : styles.pill_success),
          className,
        )}
        aria-label={ariaLabel ?? t("nav.label", "Navigation")}
        role={isUploading ? "status" : undefined}
        {...props}
      >
        {/* Same pill element throughout an upload — only its inner content
            crossfades — keeps a stable node for `ref`/layout instead of
            swapping between two different <nav> subtrees. Plain crossfade
            (not mode="wait"): that mode holds the incoming child back until
            the outgoing one's exit animation is confirmed complete, which
            got stuck outright here — isUploading flipping the *pill's own*
            className already proved the state change itself lands fine, so
            this was framer-motion's own sequencing wedging, not stale data. */}
        <AnimatePresence initial={false}>
          {isUploading ? (
            <motion.div
              key="uploading"
              className={styles.uploadRow}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <span className={styles.uploadIcon} aria-hidden>
                {!isDone ? (
                  <Loader2 size={18} className={styles.uploadSpinner} />
                ) : hasFailures ? (
                  <TriangleAlert size={18} />
                ) : (
                  <Check size={18} strokeWidth={3} />
                )}
              </span>
              <span className={styles.uploadText}>
                {!isDone
                  ? t("nav.uploading", "{{count}} photo{{suffix}} uploading…", {
                      count: total,
                      suffix: total > 1 ? "s" : "",
                    })
                  : hasFailures
                    ? t("nav.upload_failed", "{{count}} of {{total}} failed", {
                        count: total - successes,
                        total,
                      })
                    : t("nav.upload_done", "Photos added")}
              </span>
            </motion.div>
          ) : (
            <motion.div
              key="nav-items"
              className={styles.navItemsRow}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              {navs.map(({ to, id, label, end, Icon }) => (
                <NavLink
                  key={id}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    classNames(styles.navItem, isActive && styles.navItem_active)
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.div
                          layoutId="bottom-nav-highlight"
                          className={styles.navItemHighlight}
                          transition={NAV_INDICATOR_TRANSITION}
                        />
                      )}
                      <span className={styles.navIco}>
                        <Icon size={20} strokeWidth={2} className={styles.navIcon} />
                      </span>
                      <span className={styles.navLbl}>{t(label, label)}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </nav>
    );
  },
);
