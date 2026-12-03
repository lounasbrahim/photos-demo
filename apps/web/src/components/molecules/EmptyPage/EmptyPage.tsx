import { type ReactNode, type ComponentType, type SVGProps } from "react";
import { classNames } from "@hubside/ui";
import { NarrowContainer, Illustrations } from "@/components/atoms";

import styles from "./EmptyPage.module.css";

type Props = {
  title: string;
  children?: ReactNode;
  className?: string;
  illustration?: ComponentType<SVGProps<SVGSVGElement>>;
};

export const EmptyPage = ({ title, children, className, illustration: Illustration = Illustrations.PhotosEmpty }: Props) => (
  <NarrowContainer className={classNames(styles.emptyPage, className)}>
    <Illustration className={styles.illustration} />
    <h2 className={styles.title}>{title}</h2>
    {children}
  </NarrowContainer>
);
