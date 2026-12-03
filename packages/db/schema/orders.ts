import {
  pgTable,
  pgEnum,
  text,
  timestamp,
  integer,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./auth";
import { albums } from "./albums";
import { products } from "./products";
import { clients } from "./clients";
import { printProviders } from "./providers";
import { orderShares } from "./shares";

// ─── Order Status ───────────────────────────────────────────────────────────

export const orderStatusEnum = pgEnum("order_status", [
  "CREATING",
  "CONFIRMED",
  "PROCESSING",
  "COPYING_FILES",
  "CROPPING",
  "GENERATING_PDF",
  "UPLOADING",
  "SUBMITTED",
  "PRINTING",
  "SHIPPED",
  "DELIVERED",
  "FAILED",
  "CANCELLED",
]);

// ─── Ship To Type ───────────────────────────────────────────────────────────

export type ShipToAddress = {
  firstname: string;
  lastname: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  postalCode: string;
  city: string;
  country: string;
};

export type StatusHistoryEntry = {
  status: string;
  timestamp: string;
  error?: string;
};

// ─── Orders ─────────────────────────────────────────────────────────────────

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    albumId: text("album_id").references(() => albums.id, {
      onDelete: "set null",
    }),
    productId: text("product_id").references(() => products.id),
    clientId: text("client_id").references(() => clients.id, {
      onDelete: "set null",
    }),
    /** Pro-facing label for client projects (books, prints, etc.) */
    title: text("title"),

    status: orderStatusEnum("status").default("CREATING").notNull(),
    statusHistory: jsonb("status_history")
      .$type<StatusHistoryEntry[]>()
      .default([]),

    shipTo: jsonb("ship_to").$type<ShipToAddress>(),

    quantity: integer("quantity").default(1).notNull(),
    cost: integer("cost").default(0),

    processingStartedAt: timestamp("processing_started_at"),
    processingCompletedAt: timestamp("processing_completed_at"),
    errorMessage: text("error_message"),
    retryCount: integer("retry_count").default(0),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("orders_user_id_idx").on(table.userId),
    statusIdx: index("orders_status_idx").on(table.status),
    userStatusIdx: index("orders_user_status_idx").on(
      table.userId,
      table.status,
    ),
    clientIdIdx: index("orders_client_id_idx").on(table.clientId),
  }),
);

// ─── Order Fulfillment ──────────────────────────────────────────────────────

export const orderFulfillment = pgTable(
  "order_fulfillment",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" })
      .unique(),
    providerId: text("provider_id")
      .notNull()
      .references(() => printProviders.id),
    providerOrderId: text("provider_order_id"),
    providerStatus: text("provider_status"),
    providerResponse: jsonb("provider_response"),
    callbackUrl: text("callback_url"),
    submittedAt: timestamp("submitted_at"),
    lastWebhookAt: timestamp("last_webhook_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    providerOrderIdx: index("fulfillment_provider_order_idx").on(
      table.providerId,
      table.providerOrderId,
    ),
  }),
);

// ─── Album Orders (join table) ──────────────────────────────────────────────

export const albumOrders = pgTable(
  "album_orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    albumId: text("album_id")
      .notNull()
      .references(() => albums.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    orderIdIdx: index("album_orders_order_idx").on(table.orderId),
  }),
);

// ─── Relations ──────────────────────────────────────────────────────────────

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, { fields: [orders.userId], references: [users.id] }),
  album: one(albums, { fields: [orders.albumId], references: [albums.id] }),
  product: one(products, {
    fields: [orders.productId],
    references: [products.id],
  }),
  client: one(clients, { fields: [orders.clientId], references: [clients.id] }),
  fulfillment: one(orderFulfillment),
  albumOrders: many(albumOrders),
  shares: many(orderShares),
}));

export const orderFulfillmentRelations = relations(
  orderFulfillment,
  ({ one }) => ({
    order: one(orders, {
      fields: [orderFulfillment.orderId],
      references: [orders.id],
    }),
    provider: one(printProviders, {
      fields: [orderFulfillment.providerId],
      references: [printProviders.id],
    }),
  }),
);

export const albumOrdersRelations = relations(albumOrders, ({ one }) => ({
  user: one(users, { fields: [albumOrders.userId], references: [users.id] }),
  album: one(albums, {
    fields: [albumOrders.albumId],
    references: [albums.id],
  }),
  order: one(orders, {
    fields: [albumOrders.orderId],
    references: [orders.id],
  }),
}));
