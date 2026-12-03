import { pgTable, text, timestamp, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { albums } from "./albums";
import { photos } from "./photos";
import { commentAuthorRoleEnum } from "./comments";

/**
 * A guest's "favorite" pick on one photo of a shared album, for online
 * proofing. There's no account system for guests, so `guestId` is a
 * client-generated anonymous id (see apps/web's guestId.ts) rather than a
 * real user id — good enough to make the heart a per-browser toggle, not a
 * security boundary. Idempotency (no duplicate favorite per guest+photo) is
 * enforced app-side, same style as albumPhotos' own non-enforced "unique"
 * index (see AlbumsRepo.hasPhoto).
 */
export const photoFavorites = pgTable(
  "photo_favorites",
  {
    id: text("id").primaryKey(),
    albumId: text("album_id")
      .notNull()
      .references(() => albums.id, { onDelete: "cascade" }),
    photoId: text("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    guestId: text("guest_id").notNull(),
    // Nullable — older rows predate this column, and a guest who dismisses
    // the name prompt (or has JS storage disabled) still favorites
    // anonymously rather than being blocked. Same "unverified, client-
    // controlled, good enough for a UX-level attribution" trust model as
    // guestId itself; see apps/web's guestName.ts.
    guestName: text("guest_name"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    photoIdIdx: index("photo_favorites_photo_id_idx").on(table.photoId),
    guestIdx: index("photo_favorites_guest_idx").on(table.photoId, table.guestId),
  }),
);

export const photoFavoritesRelations = relations(photoFavorites, ({ one }) => ({
  album: one(albums, { fields: [photoFavorites.albumId], references: [albums.id] }),
  photo: one(photos, { fields: [photoFavorites.photoId], references: [photos.id] }),
}));

/**
 * One thread per photo — unlike orderComments (one thread per order/
 * project), a shared album isn't necessarily backed by any order, so this
 * keys directly off albumId/photoId instead. Reuses orderComments'
 * `commentAuthorRoleEnum` ("pro" | "client") rather than defining a new one.
 */
export const photoComments = pgTable(
  "photo_comments",
  {
    id: text("id").primaryKey(),
    albumId: text("album_id")
      .notNull()
      .references(() => albums.id, { onDelete: "cascade" }),
    photoId: text("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    authorRole: commentAuthorRoleEnum("author_role").notNull(),
    content: text("content").notNull(),
    // Same client-generated anonymous id as photoFavorites.guestId above —
    // null for the pro's own authenticated comments and for rows predating
    // this column. Lets the shared album page paint "did I comment on this
    // photo" the same way it already paints "did I favorite this photo".
    guestId: text("guest_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    photoIdIdx: index("photo_comments_photo_id_idx").on(table.photoId),
    albumIdIdx: index("photo_comments_album_id_idx").on(table.albumId),
  }),
);

export const photoCommentsRelations = relations(photoComments, ({ one }) => ({
  album: one(albums, { fields: [photoComments.albumId], references: [albums.id] }),
  photo: one(photos, { fields: [photoComments.photoId], references: [photos.id] }),
}));
