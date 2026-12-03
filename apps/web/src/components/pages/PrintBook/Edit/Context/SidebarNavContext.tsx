import { createContext, useContext, useMemo } from "react";
import type { FC, ReactNode } from "react";
import { useInterpret } from "@xstate/react";

import { createSidebarNavMachine } from "./sidebarNav.machine";
import type { EditTab, SidebarNavService } from "./sidebarNav.machine";
import { useBookEditorContext } from "./BookEditorContext";

type SidebarNavContextType = {
  service: SidebarNavService;
};

const SidebarNavContext = createContext<SidebarNavContextType>(
  {} as SidebarNavContextType,
);

type Props = {
  children: ReactNode;
  // Mirrors BookContext's own canEditStructure check (share-permission tier)
  // — an "add_photos"-tier guest never sees Layout/Background at all, so
  // starting there and correcting via an effect would flash the wrong tab
  // on first render.
  initialActiveTab?: EditTab;
};

export const SidebarNavContextProvider: FC<Props> = ({
  children,
  initialActiveTab = "layout",
}) => {
  const { service: bookEditorService } = useBookEditorContext();

  // useInterpret only reads the machine on mount, but it still warns if the
  // reference changes across renders — memoize so it's actually stable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const machine = useMemo(() => createSidebarNavMachine(initialActiveTab), []);
  const service = useInterpret(machine, {
    actions: {
      notifyBookEditorCoverFlowClosed: () =>
        bookEditorService.send("CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION"),
    },
  });

  // Same reasoning as BookEditorContext.tsx's own contextValue memo — an
  // unmemoized `{ service }` here would re-render every useSidebarNavContext()
  // consumer (PrintBookText.tsx — one instance per text slot — among others)
  // whenever this provider re-renders for any unrelated reason (e.g. its
  // parent, BookEditorContextProvider, re-rendering because it still reads
  // useBookData() internally).
  const contextValue = useMemo<SidebarNavContextType>(() => ({ service }), [service]);

  return (
    <SidebarNavContext.Provider value={contextValue}>
      {children}
    </SidebarNavContext.Provider>
  );
};

export const useSidebarNavContext = () => useContext(SidebarNavContext);
