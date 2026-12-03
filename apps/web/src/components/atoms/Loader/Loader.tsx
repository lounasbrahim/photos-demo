import * as React from "react";
import { useState, useEffect } from "react";
import { classNames } from "@hubside/ui";

import styles from "./Loader.module.css";

type Props = {
  className?: string;
  expanded?: boolean;
  /** Skips the 250ms debounce below — for a loader shown right where the
   * user just tapped (e.g. confirming a click was registered), the debounce
   * reads as an unresponsive tap rather than "avoided a flash". */
  immediate?: boolean;
};

export const Loader = ({ className, expanded, immediate }: Props) => {
  const [isVisible, setIsVisible] = useState(!!immediate);

  // Do not show the loader immediately.
  // Research shows users perceive an app as faster
  // when no loader appears for operations under 250ms.
  // Skipped entirely when `immediate` (see its own doc comment above).
  useEffect(() => {
    if (immediate) return;
    const timeout = setTimeout(() => {
      setIsVisible(true);
    }, 250);

    return () => {
      clearTimeout(timeout);
    };
  }, [immediate]);

  return (
    <div
      className={classNames(
        styles.root,
        expanded && styles.expanded,
        isVisible && styles.visible,
        className,
      )}
      role="progressbar"
      aria-busy="true"
      aria-live="polite"
    >
      <span className={styles.progress} />
    </div>
  );
};
