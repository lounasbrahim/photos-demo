import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./auth";

// ─── Photo Sources ──────────────────────────────────────────────────────────

export const photoSources = pgTable(
  "photo_sources",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(), // "google_photos", "upload"
    name: text("name"),

    // OAuth tokens (encrypted at rest in production)
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    tokenExpiresAt: timestamp("token_expires_at"),

    // Sync state
    lastSyncStartedAt: timestamp("last_sync_started_at"),
    lastSyncFinishedAt: timestamp("last_sync_finished_at"),
    syncStatus: text("sync_status"), // "idle", "syncing", "error"

    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userProviderIdx: index("sources_user_provider_idx").on(
      table.userId,
      table.providerId,
    ),
  }),
);

// ─── Photos ─────────────────────────────────────────────────────────────────

export const photos = pgTable(
  "photos",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceId: text("source_id").references(() => photoSources.id, {
      onDelete: "set null",
    }),

    // Metadata
    filename: text("filename"),
    mimeType: text("mime_type"),
    width: integer("width"),
    height: integer("height"),
    filesize: integer("filesize"),
    creationTime: timestamp("creation_time"),
    // SHA-256 of the file bytes — the authoritative signal for "this is
    // actually the same photo". Filename+size alone isn't safe (e.g. two
    // different screenshots can share both). Null for photos uploaded
    // before this column existed; those are never dedup-matched against
    // anything since we can't know if they're really the same file.
    contentHash: text("content_hash"),

    // Provider reference
    providerPhotoId: text("provider_photo_id"),
    providerUrl: text("provider_url"),

    // Storage
    storagePath: text("storage_path"),
    previews: jsonb("previews").$type<string[]>().default([]),

    // State
    removedFromSource: boolean("removed_from_source").default(false),
    lastDownloadTime: timestamp("last_download_time"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("photos_user_id_idx").on(table.userId),
    sourceIdIdx: index("photos_source_id_idx").on(table.sourceId),
    userCreationIdx: index("photos_user_creation_idx").on(
      table.userId,
      table.creationTime,
    ),
    userContentHashIdx: index("photos_user_content_hash_idx").on(
      table.userId,
      table.contentHash,
    ),
  }),
);

// ─── Photo Cleanup Queue ────────────────────────────────────────────────────

export const photoCleanupQueue = pgTable("photo_cleanup_queue", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  photoId: text("photo_id").notNull(),
  storagePath: text("storage_path").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ─── Relations ──────────────────────────────────────────────────────────────

export const photoSourcesRelations = relations(photoSources, ({ one, many }) => ({
  user: one(users, { fields: [photoSources.userId], references: [users.id] }),
  photos: many(photos),
}));

export const photosRelations = relations(photos, ({ one }) => ({
  user: one(users, { fields: [photos.userId], references: [users.id] }),
  source: one(photoSources, {
    fields: [photos.sourceId],
    references: [photoSources.id],
  }),
}));
