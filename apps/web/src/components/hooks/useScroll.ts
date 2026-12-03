import { useEffect } from "react";

const defaultOptions = { node: document, condition: true };

export const useScroll = (
  callback: () => void,
  {
    node = defaultOptions.node,
    condition = defaultOptions.condition,
  }: {
    node?: HTMLElement | Document;
    condition?: boolean;
  } = defaultOptions,
) => {
  useEffect(() => {
    if (!condition) return;

    let ticking = false;

    const listener = () => {
      if (!ticking) {
        window.requestAnimationFrame(function () {
          callback();
          ticking = false;
        });
        ticking = true;
      }
    };

    node.addEventListener("scroll", listener, { capture: false, passive: true });

    return () => {
      node.removeEventListener("scroll", listener);
    };
  }, [callback, condition, node]);
};
