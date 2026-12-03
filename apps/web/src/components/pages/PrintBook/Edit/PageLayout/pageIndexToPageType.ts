import type { PageIndex } from "../types";

export const pageIndexToPageType = (pageIndex: PageIndex): "front" | "back" | "pages" => {
  if (pageIndex === "frontCover") return "front";
  if (pageIndex === "backCover") return "back";
  return "pages";
};
