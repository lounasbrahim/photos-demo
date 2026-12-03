ALTER TABLE "photos" ADD COLUMN "content_hash" text;--> statement-breakpoint
CREATE INDEX "photos_user_content_hash_idx" ON "photos" USING btree ("user_id","content_hash");
