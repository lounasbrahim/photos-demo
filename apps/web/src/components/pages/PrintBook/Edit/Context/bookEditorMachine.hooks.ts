import { useEffect, useRef, useMemo } from "react";
import { useSelector } from "@xstate/react";

import { BookEditorMode } from "../types";
import type { BookEditorMachineState, BookEditorService } from "./bookEditor.machine";

export const matchLayoutMode = (
  state: BookEditorMachineState,
  parentMode: BookEditorMode,
) =>
  state.matches({ [parentMode]: "idle" }) ||
  state.matches({ [parentMode]: "transitionTo" });

export function useIsLayoutMode(service: BookEditorService, parentMode: BookEditorMode): boolean;
export function useIsLayoutMode(service: BookEditorService, parentMode: BookEditorMode[]): boolean[];
export function useIsLayoutMode(
  service: BookEditorService,
  parentMode: BookEditorMode | BookEditorMode[],
): boolean | boolean[] {
  const parentModes = Array.isArray(parentMode) ? parentMode : [parentMode];
  const matches = useSelector(service, (state) =>
    parentModes.map((m) => matchLayoutMode(state, m)),
  );
  return matches.length === 1 ? matches[0] : matches;
}

export const useLayoutMode = (service: BookEditorService) =>
  useSelector(service, (state) => {
    const topState = Object.keys(state.value)[0];
    const topStateValue = Object.values(state.value)[0];
    if (topState === BookEditorMode.EDIT || topStateValue !== "transitionFrom") {
      return topState;
    }
    return BookEditorMode.EDIT;
  });

export function useBookEditorAction(
  service: BookEditorService,
  actionType: string,
  callback: () => void,
) {
  const latestCallbackRef = useRef(callback);
  useEffect(() => { latestCallbackRef.current = callback; });
  useEffect(
    () =>
      service.subscribe((state) => {
        if (!state.changed) return;
        if (!state.actions.find((a) => a.type === actionType)) return;
        latestCallbackRef.current();
      }).unsubscribe,
    [service, actionType],
  );
}

export function useCurrentSpreadControls(service: BookEditorService) {
  const currentSpread = useSelector(service, (s) => s.context.currentSpread!);
  return useMemo(
    () => ({
      currentSpread,
      goToNextSpread: (totalSpreads: number) => {
        if (currentSpread !== null && currentSpread < totalSpreads - 1)
          service.send("GO_TO_NEXT_SPREAD");
      },
      goToPrevSpread: () => {
        if (currentSpread !== null && currentSpread > 0)
          service.send("GO_TO_PREV_SPREAD");
      },
      goToSpread: (spreadIndex: number, totalSpreads: number) => {
        const clamped = Math.min(Math.max(spreadIndex, 0), totalSpreads - 1);
        if (clamped !== currentSpread) service.send({ type: "GO_TO_SPREAD", spreadIndex: clamped });
      },
    }),
    [currentSpread, service],
  );
}

export function usePreviewViewMode(service: BookEditorService) {
  const previewViewMode = useSelector(service, (s) => s.context.previewViewMode);
  return useMemo(
    () => ({
      previewViewMode,
      setPreviewViewMode: (mode: "scroll" | "book") =>
        service.send("SET_PREVIEW_VIEW_MODE", { mode }),
    }),
    [previewViewMode, service],
  );
}
