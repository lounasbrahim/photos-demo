import { pgTable, text, timestamp, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { printInfoItems } from "./print-info";
import { commentAuthorRoleEnum } from "./comments";

/**
 * Per-photo guest feedback for a shared PHOTO_PRINT order — the print-order
 * equivalent of photoFeedback.ts's own photoFavorites/photoComments, keyed
 * by printInfoItemId (the print *card*, e.g. "Print 3") rather than a bare
 * photoId: the same source photo can back more than one card in one order
 * (different crop/border/layout per card — printInfoItems.photoId is not
 * unique per order), so scoping by photoId alone would silently merge
 * feedback across two visually different cards that just happen to share a
 * photo. guestId is the same client-generated anonymous id apps/web's
 * guestId.ts already uses for shared albums — not a security boundary, just
 * enough to make the heart a per-browser toggle. Idempotency (no duplicate
 * favorite per guest+item) is enforced app-side, same as photoFavorites'
 * own convention.
 */
export const orderPhotoFavorites = pgTable(
  "order_photo_favorites",
  {
    id: text("id").primaryKey(),
    printInfoItemId: text("print_info_item_id")
      .notNull()
      .references(() => printInfoItems.id, { onDelete: "cascade" }),
    guestId: text("guest_id").notNull(),
    // Nullable — same "unverified, good enough for UX-level attribution"
    // trust model as photoFavorites' own guestName.
    guestName: text("guest_name"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    itemIdIdx: index("order_photo_favorites_item_id_idx").on(table.printInfoItemId),
    guestIdx: index("order_photo_favorites_guest_idx").on(table.printInfoItemId, table.guestId),
  }),
);

export const orderPhotoFavoritesRelations = relations(orderPhotoFavorites, ({ one }) => ({
  printInfoItem: one(printInfoItems, {
    fields: [orderPhotoFavorites.printInfoItemId],
    references: [printInfoItems.id],
  }),
}));

/**
 * One thread per print card — reuses commentAuthorRoleEnum ("pro" | "client")
 * like every other comment table in this schema, rather than defining a new
 * one.
 */
export const orderPhotoComments = pgTable(
  "order_photo_comments",
  {
    id: text("id").primaryKey(),
    printInfoItemId: text("print_info_item_id")
      .notNull()
      .references(() => printInfoItems.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    authorRole: commentAuthorRoleEnum("author_role").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    itemIdIdx: index("order_photo_comments_item_id_idx").on(table.printInfoItemId),
  }),
);

export const orderPhotoCommentsRelations = relations(orderPhotoComments, ({ one }) => ({
  printInfoItem: one(printInfoItems, {
    fields: [orderPhotoComments.printInfoItemId],
    references: [printInfoItems.id],
  }),
}));
