import { createContext, useContext } from "react";
import type { UniqueIdentifier } from "@dnd-kit/core";

// A simple Set-like structure using useState
type SetLike = {
  add: (v: string) => void;
  delete: (v: string) => void;
  has: (v: string) => boolean;
  readonly size: number;
};

type BookLayoutContextType = {
  spreads: UniqueIdentifier[];
  isResetting: boolean;
  isInternal: boolean;
  lowQualitySlots: SetLike;
};

export const BookLayoutContext = createContext<BookLayoutContextType>({} as BookLayoutContextType);
export const useBookLayoutContext = () => useContext(BookLayoutContext);
