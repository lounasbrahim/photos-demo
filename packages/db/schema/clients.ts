import { pgTable, text, timestamp, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./auth";

// ─── Pro Clients ─────────────────────────────────────────────────────────────
//
// Clients managed by pro photographers/studios (wedding books, unit photos, etc.)

export const clients = pgTable(
  "clients",
  {
    id: text("id").primaryKey(),
    proUserId: text("pro_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    proUserIdIdx: index("clients_pro_user_id_idx").on(table.proUserId),
  }),
);

export const clientsRelations = relations(clients, ({ one }) => ({
  proUser: one(users, { fields: [clients.proUserId], references: [users.id] }),
}));
