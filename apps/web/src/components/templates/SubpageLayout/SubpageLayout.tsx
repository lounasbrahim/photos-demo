import * as React from "react";
import { FC, useState } from "react";
import { Link, Outlet } from "react-router-dom";
import { classNames } from "@hubside/ui";
import { ArrowLeft } from "lucide-react";
import { SectionLoader, WebviewHeaderShadow } from "@/components/atoms";
import { useScroll } from "@/components/hooks";

import styles from "./SubpageLayout.module.css";

type Props = {
  loading?: boolean;
  appearance?:
    | "subpage"     // For pages with a title and max width
    | "fullscreen"; // For fullscreen pages
  /** Custom header content (overrides backTo) */
  header?: React.ReactNode;
  subtitle?: React.ReactNode;
  title?: string;
  transparentHeader?: boolean;
  className?: string;
  forceIsNotTop?: boolean;
  isWebviewHeader?: boolean;
  /** Convenience prop: renders a back arrow link to this path */
  backTo?: string;
};

const TOP_TOLERANCE = 5;

export const SubpageLayout: FC<Props> = ({
  loading = false,
  appearance = "subpage",
  header,
  title,
  subtitle,
  transparentHeader = false,
  className,
  forceIsNotTop = false,
  isWebviewHeader = false,
  backTo,
}) => {
  const [isTop, setIsTop] = useState(true);

  // Render a default back-button header when `backTo` is provided and no custom `header` given
  const resolvedHeader = header ?? (backTo ? (
    <Link to={backTo} className={styles.backBtn} aria-label="Go back">
      <ArrowLeft />
    </Link>
  ) : undefined);

  useScroll(
    () => {
      setIsTop(window.scrollY < TOP_TOLERANCE);
    },
    { condition: !transparentHeader },
  );

  return (
    <div
      className={classNames(styles[`appearance-${appearance}`], {
        [styles.withTitle]: Boolean(title),
        [styles.isNotTop]: !isTop || forceIsNotTop,
        [styles.transparentHeader]: transparentHeader,
      })}
    >
      {resolvedHeader && (
        <header className={styles.header}>
          <div className={styles.headerContainer}>
            {resolvedHeader}
            {title && (
              <div className={styles.titleContainer}>
                <h1 className={styles.title}>
                  {title}
                </h1>
                {subtitle && (
                  <div className={styles.subtitle}>
                    {subtitle}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>
      )}
      {isWebviewHeader && (
        <WebviewHeaderShadow className={styles.webviewHeaderShadow} />
      )}
      <main
        className={classNames(
          styles.main,
          { [styles.loading]: loading },
          className,
        )}
      >
        {/* .loading (className above) already centers this, same role as
            SectionLoader's own `expanded` prop elsewhere — no need for it
            here too. */}
        {loading ? <SectionLoader /> : <Outlet />}
      </main>
    </div>
  );
};
