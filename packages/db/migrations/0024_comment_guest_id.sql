ALTER TABLE "order_comments" ADD COLUMN IF NOT EXISTS "guest_id" text;--> statement-breakpoint
ALTER TABLE "photo_comments" ADD COLUMN IF NOT EXISTS "guest_id" text;
