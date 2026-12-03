ALTER TABLE "album_shares" ADD COLUMN IF NOT EXISTS "password_hash" text;--> statement-breakpoint
ALTER TABLE "book_shares" ADD COLUMN IF NOT EXISTS "password_hash" text;--> statement-breakpoint
ALTER TABLE "order_shares" ADD COLUMN IF NOT EXISTS "password_hash" text;
