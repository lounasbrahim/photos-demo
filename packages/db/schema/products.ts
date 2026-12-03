import { pgTable, text, timestamp, integer, boolean, jsonb } from "drizzle-orm/pg-core";

// ─── Product Specs Types ────────────────────────────────────────────────────

export type ProductCatalogMeta = {
  shortName: string;
  sizeLabel: string;
  priceDA: number;
  binding: string;
  /** CSS aspect-ratio value for format preview thumbnail */
  aspectRatio: string;
  badge?: string;
  /** Physical print dimensions in mm — PHOTO_PRINT products only, used to
   * derive the crop aspect ratio and the minimum photo resolution required
   * for a sharp print. Book products don't set these (page size lives in
   * specs.front/back/pages instead). */
  widthMm?: number;
  heightMm?: number;
};

export type ProductSpecs = {
  spine?: { width: number; height: number };
  catalog?: ProductCatalogMeta;
  front?: {
    width: number;
    height: number;
    possibleLayouts: string[];
    defaultLayout: string;
  };
  back?: {
    width: number;
    height: number;
    possibleLayouts: string[];
    defaultLayout: string;
  };
  pages?: {
    width: number;
    height: number;
    possibleLayouts: string[];
    defaultLayout: string;
  };
  minPages: number;
  maxPages?: number;
  margins?: { top: number; right: number; bottom: number; left: number };
  offsets?: { before: number; after: number };
};

export type LayoutDescription = {
  photos?: Array<{
    top: number;
    left: number;
    width: number;
    height: number;
    mask?: string;
  }>;
  texts?: Array<{
    topCenter: number;
    left: number;
    width: number;
    maxLines: number;
    fontStyle: string;
  }>;
};

export type FontStyle = {
  cqw: number;
  mm: number;
  lineHeight: number;
  weight: number;
};

export type ProductTemplate = {
  frontCover: string;
  backCover: string;
  pages: string[];
};

// ─── Products Table ─────────────────────────────────────────────────────────

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  type: text("type").notNull(), // "BOOK", "PHOTO_PRINT"
  name: text("name").notNull(),
  description: text("description"),

  specs: jsonb("specs").$type<ProductSpecs>().notNull(),
  layouts: jsonb("layouts").$type<Record<string, LayoutDescription>>().notNull(),
  fontStyles: jsonb("font_styles").$type<Record<string, FontStyle>>().notNull(),
  template: jsonb("template").$type<ProductTemplate>().notNull(),

  baseCost: integer("base_cost").default(1).notNull(),
  active: boolean("active").default(true).notNull(),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
