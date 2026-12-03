import { useSelector } from "@xstate/react";
import { useMedia } from "react-use";
import type { BookEditorService } from "../Context/bookEditor.machine";
import { matchLayoutMode } from "../Context/bookEditorMachine.hooks";
import { BookEditorMode } from "../types";
import type { SlotInfo } from "../types";

type KeysWithSlotInfo = "awaitingPage" | "editSlot" | "dropInfo" | "cropPhoto";

const isSameSlot = (
  context: any,
  key: KeysWithSlotInfo,
  slotInfo: SlotInfo,
) =>
  context[key]?.pageIndex === slotInfo.pageIndex &&
  context[key]?.photoIndex === slotInfo.photoIndex;

/**
 * Exact port of v1's PageLayout.hooks.ts::useSlot.
 *
 * CRITICAL: uses state.matches("edit") — STRING form — which matches
 * edit.idle, edit.draggingPhoto, edit.droppingPhoto, edit.waitingForPhoto.
 * The object form { edit: "idle" } would disable droppables while dragging,
 * making photo drops impossible.
 */
export const useSlot = ({
  service,
  slotInfo,
}: {
  service: BookEditorService;
  slotInfo: SlotInfo;
}) => {
  const isMobile = useMedia("(max-width: 1023px)");

  return useSelector(service, (state) => ({
    // Mobile's full-screen EDIT_LAYOUT flows (CoverEditorScreen for a
    // cover, PageEditorScreen for a regular page — see BookSidebar.tsx)
    // skip the old EDIT_PAGE/EDIT_SLOT "tap to open" step entirely and go
    // straight into EDIT_LAYOUT for whichever page is being edited — a
    // filled photo there still needs PhotoControls' own tap target
    // (Replace/Filter/Remove/Crop) though, so it's granted here too,
    // scoped tightly to mobile + this exact page currently being edited
    // (never fires for desktop, or for any *other* page than the one
    // actually open in EDIT_LAYOUT). Used to be scoped to covers only,
    // back when content pages had their own separate EDIT_PAGE mode
    // (removed — content pages now enter EDIT_LAYOUT the same way covers
    // always have).
    isModeEditOrSlotEdit:
      state.matches("edit") ||
      state.matches("editSlot") ||
      (isMobile &&
        matchLayoutMode(state, BookEditorMode.EDIT_LAYOUT) &&
        state.context.editLayout?.pageIndex === slotInfo.pageIndex),

    isModeEditPage: state.matches("editPage"),

    isSlotBeingEdited:
      (state.matches("editSlot") &&
        isSameSlot(state.context, "editSlot", slotInfo)) ||
      (state.matches("cropPhoto") &&
        isSameSlot(state.context, "cropPhoto", slotInfo)),

    isDisappearing:
      isSameSlot(state.context, "editSlot", slotInfo) &&
      state.matches({ editSlot: "transitionFrom" }) &&
      (state.context as any).editSlot?.action === "removePhotoFromSlot",
  }));
};
