import { pgTable, text, timestamp, index, unique } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { orders } from "./orders";

/**
 * Generic per-order-position guest "like" — the BOOK-order counterpart of
 * orderPhotoFeedback.ts's own orderPhotoFavorites, which is keyed by
 * printInfoItemId (a PHOTO_PRINT-only concept, one row per print *card*):
 * a book page has no such stable per-position id on the wire to key against
 * the same way (BooksService.assertPhotosOnlyDiff's own doc comment), so
 * this instead mirrors orderComments.ts's own generic orderId+pageIndex
 * shape — pageIndex holds a BookCommentsView `Target.key` ("frontCover"/
 * "backCover"/"cover"/"spread-N"), the exact same addressing its own Likes
 * tab's comment thread already uses, rather than inventing a second scheme.
 * Print keeps using orderPhotoFavorites untouched; this table is BOOK-only
 * for now, even though nothing about its shape is print-specific.
 *
 * guestId is the same client-generated anonymous id apps/web's guestId.ts
 * already uses everywhere else a guest "likes" something — not a security
 * boundary, just enough to make the heart a per-browser/per-pro toggle
 * (BooksService.toggleFavoriteAsPro reuses this same table for the pro's
 * own likes, guestId holding their own userId there, same as print's own
 * toggleFavoriteAsPro does against orderPhotoFavorites). One row per guest
 * per page — the unique index below is what a toggle actually checks
 * against (insert to like, delete to unlike), not just an optimization.
 */
export const orderFavorites = pgTable(
  "order_favorites",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    pageIndex: text("page_index").notNull(),
    guestId: text("guest_id").notNull(),
    // Nullable — same "unverified, good enough for UX-level attribution"
    // trust model as orderPhotoFavorites.guestName.
    guestName: text("guest_name"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    orderIdIdx: index("order_favorites_order_id_idx").on(table.orderId),
    pageIndexIdx: index("order_favorites_page_index_idx").on(table.orderId, table.pageIndex),
    uniqueGuestPerPage: unique("order_favorites_unique_guest_page").on(
      table.orderId,
      table.pageIndex,
      table.guestId,
    ),
  }),
);

export const orderFavoritesRelations = relations(orderFavorites, ({ one }) => ({
  order: one(orders, {
    fields: [orderFavorites.orderId],
    references: [orders.id],
  }),
}));
