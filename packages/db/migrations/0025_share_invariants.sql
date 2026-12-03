ALTER TABLE "book_shares" ADD COLUMN IF NOT EXISTS "uploaded_photo_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "order_shares" ADD COLUMN IF NOT EXISTS "uploaded_photo_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;

DELETE FROM "album_shares" a
USING "album_shares" newer
WHERE a."album_id" = newer."album_id"
  AND (a."created_at", a."id") < (newer."created_at", newer."id");
DELETE FROM "book_shares" a
USING "book_shares" newer
WHERE a."book_id" = newer."book_id"
  AND (a."created_at", a."id") < (newer."created_at", newer."id");
DELETE FROM "order_shares" a
USING "order_shares" newer
WHERE a."order_id" = newer."order_id"
  AND (a."created_at", a."id") < (newer."created_at", newer."id");

DROP INDEX IF EXISTS "book_shares_book_id_idx";
DROP INDEX IF EXISTS "order_shares_order_id_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "album_shares_album_id_unique" ON "album_shares" ("album_id");
CREATE UNIQUE INDEX IF NOT EXISTS "book_shares_book_id_unique" ON "book_shares" ("book_id");
CREATE UNIQUE INDEX IF NOT EXISTS "order_shares_order_id_unique" ON "order_shares" ("order_id");
