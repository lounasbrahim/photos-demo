import type { ReactNode, CSSProperties } from "react";
import { classNames } from "@hubside/ui";
import styles from "./SidebarTabs.module.css";

export type SidebarTabItem = {
  id: string;
  label: string;
  icon: ReactNode;
};

type Props = {
  tabs: SidebarTabItem[];
  activeTab: string;
  onChange: (id: string) => void;
  variant?: "primary" | "segmented";
  className?: string;
  /** Forwarded straight to the root div, alongside className — for the
   * rare override that needs to win regardless of CSS-module bundle order
   * (equal-specificity classes from two different .module.css files
   * resolve by whichever one happens to bundle later, not by which one a
   * caller "meant" to take priority; an inline style always wins). */
  style?: CSSProperties;
};

export const SidebarTabs = ({ tabs, activeTab, onChange, variant = "primary", className, style }: Props) => {
  if (variant === "segmented") {
    return (
      <div className={classNames(styles.tabsSegmented, className)} style={style} role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === activeTab}
            className={classNames(styles.tabSegmented, tab.id === activeTab && styles.tabSegmentedActive)}
            onClick={() => onChange(tab.id)}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={styles.tabs} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === activeTab}
          className={classNames(styles.tab, tab.id === activeTab && styles.tabActive)}
          onClick={() => onChange(tab.id)}
        >
          {tab.icon}
          {tab.label}
        </button>
      ))}
    </div>
  );
};
