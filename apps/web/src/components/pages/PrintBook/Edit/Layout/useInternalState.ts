import { useState, useEffect, useRef, useCallback } from "react";

/**
 * Exact port of v1's useInternalState hook.
 *
 * Manages a three-phase state tied to a boolean source:
 *   "before" → initial (isInternal = false)
 *   "now"    → source became true (isInternal = true)
 *   "after"  → exitInternal() called (isInternal = false, callback fires)
 *
 * Used so that sort/preview layout features (drag handles, slide controls)
 * are only active after the entry transition animation completes.
 */
type InternalState = "before" | "now" | "after";

export const useInternalState = (sourceState: boolean) => {
  const [state, setState] = useState<InternalState>("before");
  const callbackRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (sourceState) setState("now");
  }, [sourceState]);

  useEffect(() => {
    if (state === "after") callbackRef.current();
  }, [state]);

  const exitInternal = useCallback((callback: () => void) => {
    callbackRef.current = callback;
    setState("after");
  }, []);

  return {
    isInternal: state === "now",
    isExitingInternal: state === "after",
    exitInternal,
  };
};
