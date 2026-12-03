// Editor modes — identical to v1
export enum BookEditorMode {
  EDIT = "edit",
  SORT = "sort",
  EDIT_PAGE = "editPage",
  EDIT_LAYOUT = "editLayout",
  EDIT_SLOT = "editSlot",
  CROP_PHOTO = "cropPhoto",
  PREVIEW = "preview",
  ADD_FILTER = "addFilter",
}

export type PageIndex = number | "frontCover" | "backCover";
export type PageLocation = "left" | "right" | "front" | "back";

export type SlotInfo = {
  pageIndex: PageIndex;
  photoIndex: number;
};

export type TextSlotInfo = {
  pageIndex: PageIndex;
  textIndex: number;
};

export type DraggedPhotoData = {
  photoId: string;
};
