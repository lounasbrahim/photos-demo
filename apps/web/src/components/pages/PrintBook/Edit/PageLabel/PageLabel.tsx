import { classNames } from "@hubside/ui";
import type { FC } from "react";
import styles from "./PageLabel.module.css";

type Props = {
  className?: string;
  label: string;
  labelShort: string;
  children?: React.ReactNode;
  /** Stable DOM id — lets other UI (e.g. the low-resolution warning banner) scroll straight to this page. */
  id?: string;
};

export const PageLabel: FC<Props> = ({ children, className, label, labelShort, id }) => (
  <div id={id} role="region" className={classNames(styles.pageLabel, className)} aria-label={label}>
    {children}
    <div className={classNames("ds-text-s", styles.label)} aria-hidden>
      {labelShort}
    </div>
  </div>
);
