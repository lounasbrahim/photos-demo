CREATE TABLE "order_photo_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"print_info_item_id" text NOT NULL,
	"author_name" text NOT NULL,
	"author_role" "comment_author_role" NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_photo_favorites" (
	"id" text PRIMARY KEY NOT NULL,
	"print_info_item_id" text NOT NULL,
	"guest_id" text NOT NULL,
	"guest_name" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_photo_comments" ADD CONSTRAINT "order_photo_comments_print_info_item_id_print_info_items_id_fk" FOREIGN KEY ("print_info_item_id") REFERENCES "public"."print_info_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_photo_favorites" ADD CONSTRAINT "order_photo_favorites_print_info_item_id_print_info_items_id_fk" FOREIGN KEY ("print_info_item_id") REFERENCES "public"."print_info_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_photo_comments_item_id_idx" ON "order_photo_comments" USING btree ("print_info_item_id");--> statement-breakpoint
CREATE INDEX "order_photo_favorites_item_id_idx" ON "order_photo_favorites" USING btree ("print_info_item_id");--> statement-breakpoint
CREATE INDEX "order_photo_favorites_guest_idx" ON "order_photo_favorites" USING btree ("print_info_item_id","guest_id");