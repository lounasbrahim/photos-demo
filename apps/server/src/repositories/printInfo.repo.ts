import { db, eq, asc, inArray } from "@photos/db";
import { printInfos, printInfoItems } from "@photos/db/schema";
import type { CropInfo } from "@photos/db/schema";
import { nanoid } from "../lib/id";

export type PrintInfoItem = {
  photoId: string;
  position?: number;
  cropInfo?: CropInfo | null;
  quantity?: number;
  captionText?: string | null;
  layoutType?: string;
  layoutTextVariant?: string | null;
  layoutText?: string | null;
  layoutColor?: string | null;
  layoutBorderColor?: string | null;
  layoutTextFont?: string | null;
  layoutTextSize?: string | null;
  layoutTextBold?: boolean;
  layoutTextItalic?: boolean;
  borderWidthMm?: number;
  filter?: string | null;
};

export class PrintInfoRepo {
  async findByOrderId(orderId: string) {
    return db.query.printInfos.findFirst({
      where: eq(printInfos.orderId, orderId),
      with: {
        items: {
          with: { photo: true },
          orderBy: [asc(printInfoItems.position)],
        },
      },
    });
  }

  /** Sets the whole order's paper finish (matte/glossy) — same find-or-
   * create header row as upsertMany below, since this can run before any
   * print item has ever been saved (PrintUnitProductPicker's own "finish"
   * step, right after the format, well before Select). */
  async setPaperFinish(orderId: string, userId: string, paperFinish: "matte" | "glossy") {
    const existing = await db.query.printInfos.findFirst({
      where: eq(printInfos.orderId, orderId),
    });
    if (!existing) {
      const [created] = await db
        .insert(printInfos)
        .values({ id: nanoid(), orderId, userId, paperFinish })
        .returning();
      return created;
    }
    const [updated] = await db
      .update(printInfos)
      .set({ paperFinish, updatedAt: new Date() })
      .where(eq(printInfos.id, existing.id))
      .returning();
    return updated;
  }

  /** Replace all items for an order (used by Select + Check steps) —
   * stable per photoId rather than a blind delete+reinsert: a row whose
   * photoId is still present keeps its own id, only rows for photos that
   * actually left the order get deleted (and only new photoIds get a
   * fresh id). Full delete+reinsert used to run unconditionally on every
   * single save, silently cascade-deleting orderPhotoFavorites (onDelete:
   * "cascade" on printInfoItemId — see orderPhotoFeedback.ts) for every
   * print card on the order each time, including ones nothing about this
   * save even touched — a guest's like routinely vanished by the very next
   * save anyone made. Safe to key this off photoId (not a synthetic diff
   * key) for the same reason PrintCommentsView.tsx's own pageIndex=photoId
   * scheme and OrdersService.applyAddPhotosLock both already rely on: the
   * owner's own editor UI dedupes curatedPhotoIds via a Set, so one
   * photoId never legitimately backs two cards in the same order. */
  async upsertMany(data: {
    orderId: string;
    userId: string;
    items: PrintInfoItem[];
  }) {
    // Find or create the header row
    let printInfo = await db.query.printInfos.findFirst({
      where: eq(printInfos.orderId, data.orderId),
    });

    if (!printInfo) {
      const [created] = await db
        .insert(printInfos)
        .values({ id: nanoid(), orderId: data.orderId, userId: data.userId })
        .returning();
      printInfo = created;
    }

    const existingItems = await db.query.printInfoItems.findMany({
      where: eq(printInfoItems.printInfoId, printInfo.id),
    });
    const existingByPhotoId = new Map(existingItems.map((item) => [item.photoId, item]));
    const incomingPhotoIds = new Set(data.items.map((item) => item.photoId));

    const removedIds = existingItems
      .filter((item) => !incomingPhotoIds.has(item.photoId))
      .map((item) => item.id);
    if (removedIds.length > 0) {
      await db.delete(printInfoItems).where(inArray(printInfoItems.id, removedIds));
    }

    // Drizzle's defaultNow() only fires on insert — without this explicit
    // touch, printInfos.updatedAt stays frozen at the header row's own
    // creation time forever, which is what SharedPrintPage's own
    // remote-update polling (see getSharedPrint) diffs against to notice a
    // draft changed elsewhere.
    await db
      .update(printInfos)
      .set({ updatedAt: new Date() })
      .where(eq(printInfos.id, printInfo.id));

    const toInsert: (typeof printInfoItems.$inferInsert)[] = [];
    for (const [i, item] of data.items.entries()) {
      const shared = {
        photoId: item.photoId,
        position: item.position ?? i,
        quantity: item.quantity ?? 1,
        captionText: item.captionText ?? null,
        layoutType: item.layoutType ?? "photo",
        layoutTextVariant: item.layoutTextVariant ?? null,
        layoutText: item.layoutText ?? null,
        layoutColor: item.layoutColor ?? null,
        layoutBorderColor: item.layoutBorderColor ?? null,
        layoutTextFont: item.layoutTextFont ?? null,
        layoutTextSize: item.layoutTextSize ?? null,
        layoutTextBold: item.layoutTextBold ?? false,
        layoutTextItalic: item.layoutTextItalic ?? false,
        borderWidthMm: item.borderWidthMm ?? 0,
        filter: item.filter ?? null,
        // Explicitly nulled (not omitted) on both branches — unlike the
        // insert-only version this replaces, update() leaves a column
        // untouched when it's simply missing from `.set()`, so omitting
        // this for a cleared crop would silently keep the *old* crop
        // instead of clearing it.
        cropInfo: item.cropInfo ?? null,
      };
      const existing = existingByPhotoId.get(item.photoId);
      if (existing) {
        await db.update(printInfoItems).set(shared).where(eq(printInfoItems.id, existing.id));
      } else {
        toInsert.push({ id: nanoid(), printInfoId: printInfo.id, ...shared });
      }
    }
    if (toInsert.length > 0) {
      await db.insert(printInfoItems).values(toInsert);
    }

    return this.findByOrderId(data.orderId);
  }

  /** Copies the print selection (photos + crops) onto a different, already-created order. */
  async duplicateForOrder(originalOrderId: string, newOrderId: string, userId: string) {
    const original = await this.findByOrderId(originalOrderId);
    if (!original || original.items.length === 0) return null;

    return this.upsertMany({
      orderId: newOrderId,
      userId,
      items: original.items.map((item) => ({
        photoId: item.photoId,
        position: item.position ?? undefined,
        cropInfo: item.cropInfo ?? undefined,
        quantity: item.quantity,
        captionText: item.captionText,
        layoutType: item.layoutType,
        layoutTextVariant: item.layoutTextVariant,
        layoutText: item.layoutText,
        layoutColor: item.layoutColor,
        layoutBorderColor: item.layoutBorderColor,
        layoutTextFont: item.layoutTextFont,
        layoutTextSize: item.layoutTextSize,
        layoutTextBold: item.layoutTextBold,
        layoutTextItalic: item.layoutTextItalic,
        borderWidthMm: item.borderWidthMm,
        filter: item.filter,
      })),
    });
  }
}
