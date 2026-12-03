import { pgTable, pgEnum, text, timestamp, uniqueIndex, boolean, jsonb } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { books } from "./books";
import { orders } from "./orders";

export const sharePermissionEnum = pgEnum("share_permission", [
  "preview",
  "edit",
  "add_photos",
]);

/**
 * `preview` = view only. `add_photos` = guest may add/remove/reposition
 * photos within existing pages, but not restructure the book (reorder/add/
 * delete pages, change layout, paper finish). `edit` = full editor access.
 */
export type SharePermission = (typeof sharePermissionEnum.enumValues)[number];

// ─── Book Shares ────────────────────────────────────────────────────────────

export const bookShares = pgTable(
  "book_shares",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    permission: sharePermissionEnum("permission").default("preview").notNull(),
    // Whether the guest can leave comments on the book/its pages at all —
    // independent of permission (a plain preview-only link can still be
    // useful for gathering feedback), same "own toggle, not folded into the
    // permission tier" pattern as albums.ts's own canComment. Defaults to
    // true so existing links keep today's always-on behavior.
    canComment: boolean("can_comment").default(true).notNull(),
    // Null = no password gate (today's default behavior). Set = a
    // better-auth scrypt hash ("salt:hexkey", same primitive as user login,
    // see hashPassword/verifyPassword in better-auth/crypto) the guest must
    // accompany the token on guest operations. Verification is briefly
    // cached and rate-limited server-side so a rendered gallery does not
    // repeat the memory-hard check for every thumbnail request.
    passwordHash: text("password_hash"),
    uploadedPhotoIds: jsonb("uploaded_photo_ids").$type<string[]>().default([]).notNull(),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    bookIdUnique: uniqueIndex("book_shares_book_id_unique").on(table.bookId),
  }),
);

// ─── Order Shares (unit print drafts) ───────────────────────────────────────

export const orderShares = pgTable(
  "order_shares",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    permission: sharePermissionEnum("permission").default("preview").notNull(),
    // Whether the guest can like/comment on individual print cards — same
    // "own toggle, not folded into the permission tier" pattern as
    // bookShares/albumShares' own canComment. Defaults to true so existing
    // links keep today's always-on behavior.
    canComment: boolean("can_comment").default(true).notNull(),
    // Same password-gate column as bookShares' own passwordHash above —
    // null means no password required, kept in sync with that field's own
    // doc comment.
    passwordHash: text("password_hash"),
    uploadedPhotoIds: jsonb("uploaded_photo_ids").$type<string[]>().default([]).notNull(),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    orderIdUnique: uniqueIndex("order_shares_order_id_unique").on(table.orderId),
  }),
);

// ─── Relations ──────────────────────────────────────────────────────────────

export const bookSharesRelations = relations(bookShares, ({ one }) => ({
  book: one(books, {
    fields: [bookShares.bookId],
    references: [books.id],
  }),
}));

export const orderSharesRelations = relations(orderShares, ({ one }) => ({
  order: one(orders, {
    fields: [orderShares.orderId],
    references: [orders.id],
  }),
}));
