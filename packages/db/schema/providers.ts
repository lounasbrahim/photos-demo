import { pgTable, text, timestamp, boolean, jsonb, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { products } from "./products";

// ─── Print Providers ────────────────────────────────────────────────────────

export type ProviderConfig = {
  apiUrl?: string;
  apiKey?: string;
  apiSecret?: string;
  callbackUrl?: string;
  [key: string]: unknown;
};

export const printProviders = pgTable("print_providers", {
  id: text("id").primaryKey(), // "self", "prodigi", etc.
  name: text("name").notNull(),
  type: text("type").notNull(), // "api", "manual", "self"
  active: boolean("active").default(true).notNull(),
  config: jsonb("config").$type<ProviderConfig>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ─── Provider Products (which products available from which provider) ────────

export const providerProducts = pgTable(
  "provider_products",
  {
    id: text("id").primaryKey(),
    providerId: text("provider_id")
      .notNull()
      .references(() => printProviders.id),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    providerSku: text("provider_sku"),
    providerConfig: jsonb("provider_config"),
    active: boolean("active").default(true).notNull(),
  },
  (table) => ({
    providerProductIdx: index("provider_products_idx").on(
      table.providerId,
      table.productId,
    ),
  }),
);

// ─── Relations ──────────────────────────────────────────────────────────────

export const printProvidersRelations = relations(printProviders, ({ many }) => ({
  providerProducts: many(providerProducts),
}));

export const providerProductsRelations = relations(
  providerProducts,
  ({ one }) => ({
    provider: one(printProviders, {
      fields: [providerProducts.providerId],
      references: [printProviders.id],
    }),
    product: one(products, {
      fields: [providerProducts.productId],
      references: [products.id],
    }),
  }),
);
