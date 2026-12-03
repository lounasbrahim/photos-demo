import { classNames } from "@hubside/ui";

import styles from "./DotSplitter.module.css";

type Props = {
  className?: string;
  asComma?: boolean;
};

export const DotSplitter = ({ className, asComma = false }: Props) => (
  <>
    {asComma && (
      <span className={styles.hiddenComma} style={{ fontSize: "1px" }}>
        ,
      </span>
    )}
    <span className={classNames(styles.splitter, className)} aria-hidden="true">
      •
    </span>
  </>
);
