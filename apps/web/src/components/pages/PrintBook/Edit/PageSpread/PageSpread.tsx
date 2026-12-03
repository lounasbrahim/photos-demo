import * as React from "react";
import { classNames } from "@hubside/ui";
import styles from "./PageSpread.module.css";

type Props = React.ComponentPropsWithoutRef<"div"> & { className?: string };

export const DoublePageSpread = React.forwardRef<HTMLDivElement, Props>(
  ({ children, className, ...props }, ref) => (
    <div className={classNames(styles.double, className)} ref={ref} {...props}>
      {children}
    </div>
  ),
);
DoublePageSpread.displayName = "DoublePageSpread";

export const SinglePageSpread = React.forwardRef<HTMLDivElement, Props>(
  ({ children, className, ...props }, ref) => (
    <div className={classNames(styles.single, className)} ref={ref} {...props}>
      {children}
    </div>
  ),
);
SinglePageSpread.displayName = "SinglePageSpread";
