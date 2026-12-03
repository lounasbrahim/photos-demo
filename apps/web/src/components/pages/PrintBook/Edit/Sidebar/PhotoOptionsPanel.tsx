import { useTranslation } from "react-i18next";
import { Trash2, SquareDashed, X, RefreshCw, Crop } from "lucide-react";
import { FilterCirclesIcon } from "../Editor/FilterCirclesIcon";
import photoControlsStyles from "../PhotoControls/PhotoControlsDialog.module.css";

// Lucide has no single "dashed square with an X" icon — this composes one
// from SquareDashed (the empty-slot shape, matching the dashed border
// PrintBookPhoto.module.css/ThumbnailPageLayout.module.css already use for
// empty slots elsewhere) with a small X centred on top, rather than reusing
// Trash/Trash2 (already Remove's own icon just above this one in the same
// toolbar — too similar at a glance for two different actions).
const DeleteSlotIcon = () => (
  <span style={{ position: "relative", display: "inline-flex" }}>
    <SquareDashed size={22} />
    <X
      size={11}
      strokeWidth={3}
      style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
    />
  </span>
);

/**
 * Replaces the panel below the preview with Remove/Replace/Filter/Crop
 * actions for the tapped (already-filled) photo — inline, in the same
 * spot the Design panel normally sits, rather than as a separate sheet
 * stacked on top (that read as leaving the page instead of just editing
 * within it). Reuses PhotoControlsDialog's own button styling so it looks
 * the same as every other photo-options affordance in the app.
 *
 * Shared by CoverEditorScreen (front/back cover) and PageEditorScreen
 * (regular content pages) — EDIT_SLOT is reachable from EDIT_LAYOUT.idle
 * regardless of which PageIndex variant is being edited, so both screens
 * need the exact same panel.
 */
export const PhotoOptionsPanel = ({
  onRemove,
  onReplace,
  onFilter,
  onCrop,
  onDeleteSlot,
}: {
  onRemove: () => void;
  onReplace: () => void;
  onFilter: () => void;
  onCrop: () => void;
  // Desktop's own equivalent is EditorPageLayout.tsx's floating delete
  // button on a *selected* slot (removeSlotWithAutoLayout) — mobile never
  // has a "selected, not editing" state of its own to hang that off of, so
  // it lives here instead, alongside Remove (which only clears the photo,
  // keeping the slot and the rest of the layout intact — this actually
  // drops the slot itself, auto-picking a layout with one fewer slot).
  // Optional so any future caller of this same panel that doesn't have a
  // slot to delete (e.g. a hypothetical non-slot photo context) can just
  // omit it rather than needing a no-op.
  onDeleteSlot?: () => void;
}) => {
  const { t } = useTranslation("print");
  const items = [
    { icon: <Trash2 size={22} />, label: t("book_editor.photo_controls.remove_short", "Remove"), onClick: onRemove },
    { icon: <RefreshCw size={22} />, label: t("book_editor.photo_controls.replace_short", "Replace"), onClick: onReplace },
    { icon: <FilterCirclesIcon size={22} />, label: t("book_editor.photo_controls.filter_short", "Filter"), onClick: onFilter },
    { icon: <Crop size={22} />, label: t("book_editor.photo_controls.crop_short", "Crop"), onClick: onCrop },
    ...(onDeleteSlot
      ? [{ icon: <DeleteSlotIcon />, label: t("book_editor.photo_controls.delete_slot_short", "Delete slot"), onClick: onDeleteSlot }]
      : []),
  ];
  return (
    <div className={photoControlsStyles.toolbar}>
      {items.map((item) => (
        <button key={item.label} className={photoControlsStyles.toolbarBtn} onClick={item.onClick}>
          {item.icon}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
};
