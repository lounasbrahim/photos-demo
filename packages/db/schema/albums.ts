import { pgTable, text, timestamp, integer, index, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./auth";
import { photos } from "./photos";
import { sharePermissionEnum } from "./shares";

// ─── Albums ─────────────────────────────────────────────────────────────────

export const albums = pgTable(
  "albums",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    coverPhotoId: text("cover_photo_id").references(() => photos.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("albums_user_id_idx").on(table.userId),
  }),
);

// ─── Album Photos (many-to-many) ───────────────────────────────────────────

export const albumPhotos = pgTable(
  "album_photos",
  {
    id: text("id").primaryKey(),
    albumId: text("album_id")
      .notNull()
      .references(() => albums.id, { onDelete: "cascade" }),
    photoId: text("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    position: integer("position").default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    albumIdIdx: index("album_photos_album_idx").on(table.albumId),
    photoIdIdx: index("album_photos_photo_idx").on(table.photoId),
    uniqueAlbumPhoto: index("album_photos_unique").on(
      table.albumId,
      table.photoId,
    ),
  }),
);

// ─── Album Shares ───────────────────────────────────────────────────────────

export const albumShares = pgTable("album_shares", {
  id: text("id").primaryKey(),
  albumId: text("album_id")
    .notNull()
    .references(() => albums.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  // Reuses the same enum as book/order shares for schema consistency, but
  // albums only ever use "preview" or "add_photos" — there's no "edit" tier
  // concept for a plain photo gallery. Whether a guest can add photos is
  // still gated by this tier; whether they can *remove* photos is a wholly
  // separate, independent toggle (canRemove below) — not every combination
  // maps onto a single linear tier the way books/orders do.
  permission: sharePermissionEnum("permission").default("add_photos").notNull(),
  canRemove: boolean("can_remove").default(false).notNull(),
  // Whether the guest can pick favorites/leave comments on individual
  // photos at all — independent of permission/canRemove (proofing-style
  // feedback makes sense even on a plain preview-only link), so this is
  // its own toggle rather than folded into the permission tier. Defaults
  // to true so existing links keep today's always-on behavior.
  canComment: boolean("can_comment").default(true).notNull(),
  // Same password-gate column as bookShares/orderShares' own passwordHash
  // (packages/db/schema/shares.ts) — null means no password required.
  passwordHash: text("password_hash"),
  expiresAt: timestamp("expires_at"),
  // Whether the pro gets notified (email + in-app) each time the client
  // adds/removes a photo through this link — a preference stored here,
  // independent of permission/canRemove; actually dispatching those
  // notifications is not implemented yet, only the stored preference.
  notifyOnChange: boolean("notify_on_change").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  albumIdUnique: uniqueIndex("album_shares_album_id_unique").on(table.albumId),
}));

// ─── Relations ──────────────────────────────────────────────────────────────

export const albumsRelations = relations(albums, ({ one, many }) => ({
  user: one(users, { fields: [albums.userId], references: [users.id] }),
  coverPhoto: one(photos, {
    fields: [albums.coverPhotoId],
    references: [photos.id],
  }),
  albumPhotos: many(albumPhotos),
  shares: many(albumShares),
}));

export const albumPhotosRelations = relations(albumPhotos, ({ one }) => ({
  album: one(albums, { fields: [albumPhotos.albumId], references: [albums.id] }),
  photo: one(photos, { fields: [albumPhotos.photoId], references: [photos.id] }),
}));

export const albumSharesRelations = relations(albumShares, ({ one }) => ({
  album: one(albums, {
    fields: [albumShares.albumId],
    references: [albums.id],
  }),
}));
