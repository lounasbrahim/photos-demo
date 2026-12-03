import * as React from "react";
import { useState, useEffect, useMemo, useCallback } from "react";
import { SortableContext, arrayMove } from "@dnd-kit/sortable";
import { useDndMonitor, DragOverlay } from "@dnd-kit/core";
import type { UniqueIdentifier } from "@dnd-kit/core";
import { useSelector } from "@xstate/react";
import { useTranslation } from "react-i18next";
import { useBookContext, useBookEditorContext, useBookData } from "../Context";
import { SpreadsList, Spread } from "./Spreads";
import { BookLayoutContext } from "./BookLayout.context";
import { BookEditorMode } from "../types";
import { useIsLayoutMode } from "../Context/bookEditorMachine.hooks";
import { useInternalState } from "./useInternalState";
import { bookSortState } from "./bookSortState";
import styles from "./BookLayout.module.css";

const calculateSpreads = (
  pagesLength: number,
  before: number,
  after: number,
): UniqueIdentifier[] => {
  const total = pagesLength + before + after;
  return Array.from({ length: Math.ceil(total / 2) }, (_, i) => `${i}`);
};

function useSet() {
  const [items, setItems] = React.useState<Set<string>>(new Set());
  return React.useMemo(
    () => ({
      add:    (v: string) => setItems((s) => new Set([...s, v])),
      delete: (v: string) => setItems((s) => { const n = new Set(s); n.delete(v); return n; }),
      has:    (v: string) => items.has(v),
      get size() { return items.size; },
    }),
    [items],
  );
}

export const BookLayout = React.memo(() => {
  const { product } = useBookContext() as any;
  const { book } = useBookData();
  const { service } = useBookEditorContext();
  const lowQualitySlots = useSet();

  const [isResetting, setIsResetting] = useState(false);
  const offsetBefore = product.offsets?.before ?? 0;
  const offsetAfter  = product.offsets?.after  ?? 0;
  const totalPages   = book.pages.length + offsetBefore + offsetAfter;

  const recalculate = useCallback(
    () => calculateSpreads(book.pages.length, offsetBefore, offsetAfter),
    [book.pages.length, offsetBefore, offsetAfter],
  );

  const [spreads, setSpreads] = useState<UniqueIdentifier[]>(recalculate);

  useEffect(() => {
    setIsResetting(true);
    setSpreads(recalculate());
    setTimeout(() => setIsResetting(false), 50);
  }, [book, recalculate]);

  // ── Keep bookSortState in sync so PrintBookView header can read it ─────────
  useEffect(() => {
    bookSortState.spreads      = spreads;
    bookSortState.offsetBefore = offsetBefore;
    bookSortState.offsetAfter  = offsetAfter;
    bookSortState.totalPages   = totalPages;
  }, [spreads, offsetBefore, offsetAfter, totalPages]);

  // ── Sort mode ─────────────────────────────────────────────────────────────
  const isModeSortIdle = useSelector(service, (s) => s.matches({ sort: "idle" }));
  const { isInternal: isInternalSort, exitInternal: exitSort } = useInternalState(isModeSortIdle);

  // Expose exitSort so the header can trigger the animation
  useEffect(() => { bookSortState.exitSort = exitSort; }, [exitSort]);

  const [draggedSpreadId, setDraggedSpreadId] = useState<UniqueIdentifier | null>(null);

  useDndMonitor({
    onDragStart(event) {
      if (event.active?.data?.current?.type === "spread") {
        setDraggedSpreadId(event.active.id);
      }
    },
    onDragEnd(event) {
      setDraggedSpreadId(null);
      if (event.active?.data?.current?.type !== "spread") return;
      if (!event.over || event.active.id === event.over.id) return;

      setSpreads((items) => {
        const oldIndex = items.indexOf(event.active.id);
        const newIndex = items.indexOf(event.over!.id);
        if (oldIndex === -1 || newIndex === -1) return items;
        return arrayMove(items, oldIndex, newIndex);
      });
    },
  });

  // ── Preview mode ──────────────────────────────────────────────────────────
  const isModePreviewIdle = useSelector(service, (s) =>
    s.matches({ [BookEditorMode.PREVIEW]: "idle" }),
  );
  const { isInternal: isInternalPreview, exitInternal: exitPreview } =
    useInternalState(isModePreviewIdle);

  // Expose exitPreview so the header can trigger the animation
  useEffect(() => { bookSortState.exitPreview = exitPreview; }, [exitPreview]);

  // ── Context ───────────────────────────────────────────────────────────────
  const context = useMemo(
    () => ({
      spreads,
      isResetting,
      isInternal: isInternalSort || isInternalPreview,
      lowQualitySlots,
    }),
    [isInternalPreview, isInternalSort, isResetting, lowQualitySlots, spreads],
  );

  return (
    <>
      <SortableContext items={spreads}>
        <BookLayoutContext.Provider value={context}>
          <SpreadsList />
        </BookLayoutContext.Provider>
      </SortableContext>

      {/* Sort mode drag overlay */}
      <DragOverlay>
        {draggedSpreadId != null && isInternalSort ? (
          <div style={{ position: "relative" }}>
            <Spread
              spreadIndex={Number(draggedSpreadId)}
              offsetBefore={offsetBefore}
              offsetAfter={offsetAfter}
              totalPages={totalPages}
              pages={book.pages}
              disableSharedLayout
            />
          </div>
        ) : null}
      </DragOverlay>
    </>
  );
});
BookLayout.displayName = "BookLayout";
