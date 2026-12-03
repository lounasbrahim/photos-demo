import {
  pgTable,
  pgEnum,
  text,
  timestamp,
  integer,
  jsonb,
  boolean,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./auth";
import { orders } from "./orders";
import { products } from "./products";
import { bookShares } from "./shares";

// ─── Book Page Types ────────────────────────────────────────────────────────

export type BookPagePhoto = {
  photoId: string;
  cropInfo?: {
    top: number;
    left: number;
    width: number;
    height: number;
    rotation?: number;
    flipped?: boolean;
  };
  /** CSS class name (e.g. "filterAden") or a raw CSS filter string from custom sliders. */
  filter?: string;
} | null;

export const bookPageTypeEnum = pgEnum("book_page_type", [
  "FRONT_COVER",
  "CONTENT",
  "BACK_COVER",
]);

// ─── Paper Finish ───────────────────────────────────────────────────────────

export const bookPaperFinishEnum = pgEnum("book_paper_finish", [
  "matte",
  "glossy",
]);

// ─── Books ──────────────────────────────────────────────────────────────────

export const books = pgTable(
  "books",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" })
      .unique(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    paperFinish: bookPaperFinishEnum("paper_finish").default("glossy").notNull(),
    // True once the user has explicitly gone through the paper finish picker
    // at least once (even if they kept the default) — lets the editor prompt
    // them before checkout instead of silently shipping an unconfirmed
    // default finish.
    paperFinishConfirmed: boolean("paper_finish_confirmed").default(false).notNull(),
    // The photo pool picked via the sidebar's "Choose your photos" modal —
    // null means "explicitly unrestricted" (skip was chosen, sidebar shows
    // the owner's whole recent library), [] means "nothing picked yet".
    // Persisted server-side (not just localStorage) so a share link opened
    // in a different browser sees the same pool the owner curated, instead
    // of either nothing or the owner's entire library.
    curatedPhotoIds: jsonb("curated_photo_ids").$type<string[] | null>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("books_user_id_idx").on(table.userId),
    orderIdIdx: index("books_order_id_idx").on(table.orderId),
  }),
);

// ─── Book Pages ─────────────────────────────────────────────────────────────

export const bookPages = pgTable(
  "book_pages",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    pageType: bookPageTypeEnum("page_type").notNull(),
    pageIndex: integer("page_index").notNull(),

    layoutId: text("layout_id").notNull(),

    photos: jsonb("photos").$type<BookPagePhoto[]>().default([]),
    texts: jsonb("texts").$type<string[]>().default([]),
    colors: jsonb("colors").$type<string[]>().default([]),
    backgrounds: jsonb("backgrounds").$type<string[]>().default([]),
    coverTemplateId: text("cover_template_id"),
    backgroundTexture: text("background_texture"),
    fontFamily: text("font_family"),
    fontSize: text("font_size"),
    textColor: text("text_color"),
    fontWeight: text("font_weight"),
    fontStyle: text("font_style"),
    textShadow: text("text_shadow"),
    textOverlayColor: text("text_overlay_color"),
    textOverlayPadding: text("text_overlay_padding"),
    textOverlayOpacity: text("text_overlay_opacity"),
    textOverlayWidth: text("text_overlay_width"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    bookIdIdx: index("book_pages_book_id_idx").on(table.bookId),
    bookPageIdx: index("book_pages_book_page_idx").on(
      table.bookId,
      table.pageIndex,
    ),
  }),
);

// ─── Relations ──────────────────────────────────────────────────────────────

export const booksRelations = relations(books, ({ one, many }) => ({
  user: one(users, { fields: [books.userId], references: [users.id] }),
  order: one(orders, { fields: [books.orderId], references: [orders.id] }),
  product: one(products, {
    fields: [books.productId],
    references: [products.id],
  }),
  pages: many(bookPages),
  shares: many(bookShares),
}));

export const bookPagesRelations = relations(bookPages, ({ one }) => ({
  book: one(books, { fields: [bookPages.bookId], references: [books.id] }),
}));
