import { classNames } from "@hubside/ui";

import styles from "./WebviewHeaderShadow.module.css";

type Props = {
  className?: string;
};

export const WebviewHeaderShadow = ({ className }: Props) => (
  <div className={classNames(styles.shadow, className)} />
);
