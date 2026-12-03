import { pgTable, pgEnum, text, timestamp, integer, real, jsonb, index, boolean } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./auth";
import { orders } from "./orders";
import { photos } from "./photos";

// Same two options as the book editor's own bookPaperFinishEnum (books.ts)
// — kept as a separate enum rather than shared, since a print order's
// finish lives on printInfos (this table), not orders itself: printInfos
// is only ever lazily created on first item save (see upsertMany below),
// so setPaperFinish creates it early instead, the same way a book's own
// paperFinish already lives on its own always-exists-immediately row.
export const printPaperFinishEnum = pgEnum("print_paper_finish", [
  "matte",
  "glossy",
]);

// ─── Print Infos (non-book photo print orders) ─────────────────────────────

export type CropInfo = {
  top: number;
  left: number;
  width: number;
  height: number;
  rotation?: number;
  /** Horizontal mirror — see PrintUnit.utils.ts's PrintCropInfo (the
   * client-side equivalent). Stored as-is in this jsonb column, no
   * migration needed for the extra field. */
  flipped?: boolean;
  /** react-easy-crop's own zoom factor at save time — see
   * PrintUnit.utils.ts's PrintCropInfo for why this needs to round-trip
   * through here too, not just live client-side. */
  zoom?: number;
};

export const printInfos = pgTable("print_infos", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" })
    .unique(),
  /** Chosen right after the format, before the editor (see
   * PrintUnitProductPicker's own "finish" step) — one value for the whole
   * order's batch of prints, same "one choice, not per-page/per-print"
   * shape as books.paperFinish. */
  paperFinish: printPaperFinishEnum("paper_finish").default("glossy").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const printInfoItems = pgTable(
  "print_info_items",
  {
    id: text("id").primaryKey(),
    printInfoId: text("print_info_id")
      .notNull()
      .references(() => printInfos.id, { onDelete: "cascade" }),
    photoId: text("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    position: integer("position").default(0),
    cropInfo: jsonb("crop_info").$type<CropInfo>(),
    /** Number of physical copies to print of this item — the per-print
     * quantity stepper in PrintUnitEditorPage, not to be confused with
     * orders.quantity (a whole-order multiplier set once at confirm time,
     * now always 1 for photo prints since this is what actually drives
     * unit count — see OrdersService.getUnitCount). */
    quantity: integer("quantity").default(1).notNull(),
    /** Verso (back side) caption text — Recto-Verso format only, null for
     * every other format. Not yet rendered into the print PDF itself
     * (process-order.job.ts), just captured here for now. */
    captionText: text("caption_text"),
    /** "photo" (full-bleed, default) | "photo_border" (white margin, see
     * borderWidthMm) | "photo_color_border" (colour accent border, see
     * layoutColor) | "text" (no photo — a text-only card, see layoutText/
     * layoutTextVariant). Mirrors the book editor's own per-page layout
     * concept, just for a single print instead of a whole page. */
    layoutType: text("layout_type").default("photo").notNull(),
    /** "block" (paragraph) | "lines" (a few short centred lines) —
     * layoutType "text" only. */
    layoutTextVariant: text("layout_text_variant"),
    /** Text-only card's own content — layoutType "text" only. Separate
     * from captionText (Recto-Verso's back side): this is a front-of-print
     * card in its own right, not the back of a photo. */
    layoutText: text("layout_text"),
    /** Hex colour — the TEXT's own colour, for layoutType "text" or a
     * polaroid's caption ("polaroid"/"polaroid_border"). Separate from
     * layoutBorderColor below so changing one never changes the other,
     * even though both used to be this one shared field. Null for every
     * other layout. */
    layoutColor: text("layout_color"),
    /** Hex colour — the accent border ("photo_color_border"/
     * "photo_half_color_border") only. Null for every other layout. */
    layoutBorderColor: text("layout_border_color"),
    /** Font id (see COVER_FONTS in bookCommons/fonts.ts, reused as-is) —
     * layoutType "text" only, null falls back to the default font. */
    layoutTextFont: text("layout_text_font"),
    /** "sm" | "md" | "lg" (see TEXT_SIZES in bookCommons/fonts.ts) —
     * layoutType "text" only, null falls back to "md". */
    layoutTextSize: text("layout_text_size"),
    /** layoutType "text" only. */
    layoutTextBold: boolean("layout_text_bold").default(false).notNull(),
    /** layoutType "text" only. */
    layoutTextItalic: boolean("layout_text_italic").default(false).notNull(),
    /** Border/mat width, mm — meaningful for the bordered and
     * polaroid_border layout types, 0 otherwise. `real`, not `integer` —
     * PrintUnitSidebar's own BORDER_WIDTH_PRESETS are 2.5/5/7.5mm (the
     * 2.5mm "Fine" preset is the auto-applied default the moment a
     * bordered layout is picked), so an integer column rejected every
     * save that used the default or "Épaisse" preset. */
    borderWidthMm: real("border_width_mm").default(0).notNull(),
    /** Preset filter id (see FILTER_LIST in PrintUnitFilterDialog — same
     * preset set as the book editor's own BookEditorFilterDialog), or null
     * for no filter. */
    filter: text("filter"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    printInfoIdx: index("print_info_items_info_idx").on(table.printInfoId),
  }),
);

// ─── Relations ──────────────────────────────────────────────────────────────

export const printInfosRelations = relations(printInfos, ({ one, many }) => ({
  user: one(users, { fields: [printInfos.userId], references: [users.id] }),
  order: one(orders, { fields: [printInfos.orderId], references: [orders.id] }),
  items: many(printInfoItems),
}));

export const printInfoItemsRelations = relations(printInfoItems, ({ one }) => ({
  printInfo: one(printInfos, {
    fields: [printInfoItems.printInfoId],
    references: [printInfos.id],
  }),
  photo: one(photos, {
    fields: [printInfoItems.photoId],
    references: [photos.id],
  }),
}));
