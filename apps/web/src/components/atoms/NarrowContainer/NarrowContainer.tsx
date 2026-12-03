import * as React from "react";
import { FC, BaseHTMLAttributes } from "react";
import { classNames } from "@hubside/ui";

import styles from "./NarrowContainer.module.css";

type NarrowContainerProps = {
  render?: React.ElementType;
  withPadding?: boolean;
};

export const NarrowContainer: FC<
  NarrowContainerProps & BaseHTMLAttributes<HTMLElement>
> = ({ children, render: Tag = "div", className = "", withPadding, ...rest }) => {
  return (
    <Tag
      className={classNames(
        styles.narrowContainer,
        withPadding && styles.withPadding,
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
};
