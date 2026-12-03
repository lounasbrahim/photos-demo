import { pgTable, text, timestamp, integer } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./auth";

export const userCredits = pgTable("user_credits", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })
    .unique(),
  printCredits: integer("print_credits").default(0).notNull(),
  bookCredits: integer("book_credits").default(0).notNull(),
  initialPrintCredits: integer("initial_print_credits").default(0).notNull(),
  initialBookCredits: integer("initial_book_credits").default(0).notNull(),
  lastRenewalAt: timestamp("last_renewal_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const userCreditsRelations = relations(userCredits, ({ one }) => ({
  user: one(users, { fields: [userCredits.userId], references: [users.id] }),
}));
