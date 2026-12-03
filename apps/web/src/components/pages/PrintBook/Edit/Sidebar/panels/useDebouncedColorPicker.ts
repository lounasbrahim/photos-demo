import { useState } from "react";
import { useDebounce } from "react-use";

/**
 * Backs a colour picker `<input type="color">` whose onChange fires
 * continuously while dragging. Commits `onCommit` 500ms after the last
 * change instead of on every tick, to avoid flooding book state/server
 * updates and the resulting visible jank.
 *
 * Preset swatches should go through `selectPreset` so they cancel any
 * pending debounced custom-colour commit.
 */
export const useDebouncedColorPicker = (
  activeColor: string | null,
  onCommit: (color: string) => void,
  delay = 500,
) => {
  const [pendingColor, setPendingColor] = useState<string | null>(null);

  const [, cancel] = useDebounce(
    () => {
      if (pendingColor !== null) onCommit(pendingColor);
    },
    delay,
    [pendingColor],
  );

  const selectPreset = (color: string) => {
    cancel();
    setPendingColor(null);
    onCommit(color);
  };

  return {
    color: pendingColor ?? activeColor,
    setPendingColor,
    selectPreset,
  };
};
