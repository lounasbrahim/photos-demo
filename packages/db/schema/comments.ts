import { pgTable, pgEnum, text, timestamp, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { orders } from "./orders";

export const commentAuthorRoleEnum = pgEnum("comment_author_role", [
  "pro",
  "client",
]);

export type CommentAuthorRole = (typeof commentAuthorRoleEnum.enumValues)[number];

/**
 * One thread per order/project, optionally scoped to a single book page. A
 * client comments from the shared link (book share or order share,
 * whichever the product type uses); the pro replies from their own
 * authenticated session. Both write into this single table keyed by
 * orderId, so the pro sees one unified thread regardless of which share
 * mechanism the client came through.
 *
 * `pageIndex` stores the book editor's own PageIndex (a page number, or
 * "frontCover"/"backCover" — see apps/web's PrintBook/Edit/types.ts) as
 * text, since it's a mixed number|string union. Null for products with no
 * page concept (e.g. prints) and for older rows predating per-page
 * comments, which stay visible as general/whole-project comments.
 */
export const orderComments = pgTable(
  "order_comments",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    pageIndex: text("page_index"),
    authorName: text("author_name").notNull(),
    authorRole: commentAuthorRoleEnum("author_role").notNull(),
    content: text("content").notNull(),
    // Client-generated anonymous id (see apps/web's guestId.ts), same trust
    // model as photoFavorites.guestId/photoComments.guestId — null for the
    // pro's own authenticated comments and for rows predating this column.
    // Lets the shared print page paint "did I comment on this print" the
    // same way it already paints "did I favorite this print".
    guestId: text("guest_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    orderIdIdx: index("order_comments_order_id_idx").on(table.orderId),
    pageIndexIdx: index("order_comments_page_index_idx").on(table.orderId, table.pageIndex),
  }),
);

export const orderCommentsRelations = relations(orderComments, ({ one }) => ({
  order: one(orders, {
    fields: [orderComments.orderId],
    references: [orders.id],
  }),
}));
