import { ReactNode } from "react";
import { classNames } from "@hubside/ui";
import { NotificationBell } from "../NotificationBell/NotificationBell";
import styles from "./PageHeader.module.css";

interface PageHeaderProps {
  /** Usually a translated string, but accepts any node so a loading state
   * can pass a Skeleton in its place. */
  title: ReactNode;
  /** Usually a translated string, but accepts any node so a loading state
   * can pass a Skeleton in its place (e.g. AlbumsPage's item count). */
  subtitle?: ReactNode;
  showNotificationBell?: boolean;
  /** Extra top spacing on desktop (pro pages, etc.) */
  spacedDesktop?: boolean;
  /** Extra class for page-specific overrides (e.g. tighter padding). */
  className?: string;
  children?: ReactNode; // Extra actions between title and bell
}

export const PageHeader = ({
  title,
  subtitle,
  showNotificationBell = false,
  spacedDesktop = false,
  className,
  children,
}: PageHeaderProps) => {
  return (
    <div
      className={classNames(
        styles.header,
        spacedDesktop && styles.header_spacedDesktop,
        className,
      )}
    >
      <div className={styles.headerText}>
        <h1 className={styles.title}>{title}</h1>
        {subtitle && <p className={styles.sub}>{subtitle}</p>}
      </div>
      <div className={styles.actions}>
        {children}
        {showNotificationBell && <NotificationBell />}
      </div>
    </div>
  );
};
