ALTER TABLE "order_comments" ADD COLUMN "page_index" text;--> statement-breakpoint
CREATE INDEX "order_comments_page_index_idx" ON "order_comments" USING btree ("order_id","page_index");