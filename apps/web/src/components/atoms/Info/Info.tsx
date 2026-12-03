import React, { FunctionComponent, ReactNode } from "react";

import styles from "./Info.module.css";

type InfoProps = {
  className?: string;
  children: ReactNode;
};

export const Info: FunctionComponent<InfoProps> = ({
  children,
  className = "",
}) => (
  <div className={className + " " + styles.info} data-testid="info">
    {children}
  </div>
);
