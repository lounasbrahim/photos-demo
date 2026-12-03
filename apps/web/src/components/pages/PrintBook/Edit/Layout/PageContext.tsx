import { createContext, useContext, useMemo } from "react";
import type { FC, PropsWithChildren } from "react";
import type { GenericBookPage } from "@/locales/lib/bookCommons";
import type { PageIndex, PageLocation } from "../types";

type BookPageContextType = {
  page: GenericBookPage;
  pageIndex: PageIndex;
  location?: PageLocation;
};

const BookPageContext = createContext<BookPageContextType>({} as BookPageContextType);

type Props = PropsWithChildren<BookPageContextType>;

export const BookPageContextProvider: FC<Props> = ({ page, pageIndex, location, children }) => {
  // Legacy layout id remaps — memoized on `page` alone so a legacy-id page
  // (which would otherwise spread into a brand-new object every render,
  // defeating the value memo below) keeps a stable reference across renders
  // where the underlying page itself hasn't changed.
  const normalizedPage = useMemo(
    () =>
      page.layout.id === "onePhoto"
        ? { ...page, layout: { id: "1photo3" } }
        : page.layout.id === "coverOnePhotoWithTitle"
        ? { ...page, layout: { id: "cover1photo1text1" } }
        : page,
    [page],
  );

  const loc: PageLocation =
    location ??
    (pageIndex === "frontCover" ? "front"
    : pageIndex === "backCover" ? "back"
    : "left");

  const value = useMemo(
    () => ({ page: normalizedPage, pageIndex, location: loc }),
    [normalizedPage, pageIndex, loc],
  );

  return <BookPageContext.Provider value={value}>{children}</BookPageContext.Provider>;
};

export const useBookPageContext = () => useContext(BookPageContext);
