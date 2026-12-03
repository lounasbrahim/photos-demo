// Same preset set + slider values as the book editor's own
// BookEditorFilterDialog (FILTER_LIST / PRESET_CUSTOM_VALUES) — duplicated
// rather than cross-imported since that component is deeply tied to the
// book's own xstate machine for applying a selection, but this data is
// plain and portable. photoFilters.module.css (the actual CSS filter
// values, keyed by class name) is imported as-is instead of copied.
export const FILTER_LIST = [
  { id: "none", label: "none", cssClass: "filterNone" },
  { id: "aden", label: "aden", cssClass: "filterAden" },
  { id: "maven", label: "maven", cssClass: "filterMaven" },
  { id: "lofi", label: "lofi", cssClass: "filterLofi" },
  { id: "walden", label: "walden", cssClass: "filterWalden" },
  { id: "stinson", label: "stinson", cssClass: "filterStinson" },
  { id: "vesper", label: "vesper", cssClass: "filterVesper" },
  { id: "xpro-ii", label: "xpro-ii", cssClass: "filterXproii" },
  { id: "reyes", label: "reyes", cssClass: "filterReyes" },
  { id: "willow", label: "willow", cssClass: "filterWillow" },
  { id: "inkwell", label: "inkwell", cssClass: "filterInkwell" },
] as const;

export type FilterId = (typeof FILTER_LIST)[number]["id"];

export const filterCssClass = (filterId: string | null): string => {
  const entry = FILTER_LIST.find((f) => f.id === filterId);
  return entry?.cssClass ?? "filterNone";
};

/** Default custom slider values (all neutral = "no effect") */
export const CUSTOM_DEFAULT = [
  { label: "contrast", value: 100, field: "contrast" },
  { label: "brightness", value: 100, field: "brightness" },
  { label: "saturation", value: 100, field: "saturate" },
  { label: "sepia", value: 0, field: "sepia" },
  { label: "gray_scale", value: 0, field: "gray" },
] as const;

export type CustomFilter = { label: string; value: number; field: string };

/** Per-preset custom slider values that match the book editor's own */
export const PRESET_CUSTOM_VALUES: Record<string, Partial<Record<string, number>>> = {
  aden: { contrast: 100, brightness: 115, saturate: 140, sepia: 20, gray: 0 },
  maven: { contrast: 105, brightness: 105, saturate: 175, sepia: 35, gray: 0 },
  lofi: { contrast: 150, brightness: 100, saturate: 110, sepia: 0, gray: 0 },
  walden: { contrast: 80, brightness: 125, saturate: 140, sepia: 35, gray: 0 },
  stinson: { contrast: 125, brightness: 110, saturate: 125, sepia: 35, gray: 0 },
  vesper: { contrast: 115, brightness: 120, saturate: 130, sepia: 35, gray: 0 },
  "xpro-ii": { contrast: 125, brightness: 175, saturate: 130, sepia: 45, gray: 0 },
  reyes: { contrast: 75, brightness: 125, saturate: 140, sepia: 75, gray: 0 },
  willow: { contrast: 85, brightness: 120, saturate: 5, sepia: 20, gray: 0 },
  inkwell: { contrast: 85, brightness: 125, saturate: 100, sepia: 0, gray: 100 },
};

export function buildCustomFromPreset(presetId: string): CustomFilter[] {
  const vals = PRESET_CUSTOM_VALUES[presetId];
  if (!vals) return CUSTOM_DEFAULT.map((d) => ({ ...d }));
  return CUSTOM_DEFAULT.map((d) => ({ ...d, value: vals[d.field] ?? d.value }));
}

/** Build a CSS filter string from custom slider values */
export function buildCustomFilterStyle(custom: CustomFilter[]): string {
  return custom
    .map(({ field, value }) => {
      switch (field) {
        case "contrast": return `contrast(${value}%)`;
        case "brightness": return `brightness(${value}%)`;
        case "saturate": return `saturate(${value}%)`;
        case "sepia": return `sepia(${value}%)`;
        case "gray": return `grayscale(${value}%)`;
        default: return "";
      }
    })
    .filter(Boolean)
    .join(" ");
}
