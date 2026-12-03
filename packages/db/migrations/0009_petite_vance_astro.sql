CREATE TYPE "public"."comment_author_role" AS ENUM('pro', 'client');--> statement-breakpoint
CREATE TYPE "public"."share_permission" AS ENUM('preview', 'edit', 'add_photos');--> statement-breakpoint
CREATE TABLE "order_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"author_name" text NOT NULL,
	"author_role" "comment_author_role" NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "book_shares" (
	"id" text PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"token" text NOT NULL,
	"permission" "share_permission" DEFAULT 'preview' NOT NULL,
	"expires_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "book_shares_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "order_shares" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"token" text NOT NULL,
	"permission" "share_permission" DEFAULT 'preview' NOT NULL,
	"expires_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "order_shares_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "photo_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"album_id" text NOT NULL,
	"photo_id" text NOT NULL,
	"author_name" text NOT NULL,
	"author_role" "comment_author_role" NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "photo_favorites" (
	"id" text PRIMARY KEY NOT NULL,
	"album_id" text NOT NULL,
	"photo_id" text NOT NULL,
	"guest_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "album_shares" ADD COLUMN "permission" "share_permission" DEFAULT 'add_photos' NOT NULL;--> statement-breakpoint
ALTER TABLE "album_shares" ADD COLUMN "can_remove" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "album_shares" ADD COLUMN "notify_on_change" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "curated_photo_ids" jsonb;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "content_hash" text;--> statement-breakpoint
ALTER TABLE "order_comments" ADD CONSTRAINT "order_comments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_shares" ADD CONSTRAINT "book_shares_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_shares" ADD CONSTRAINT "order_shares_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_comments" ADD CONSTRAINT "photo_comments_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_comments" ADD CONSTRAINT "photo_comments_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_favorites" ADD CONSTRAINT "photo_favorites_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_favorites" ADD CONSTRAINT "photo_favorites_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_comments_order_id_idx" ON "order_comments" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "book_shares_book_id_idx" ON "book_shares" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "order_shares_order_id_idx" ON "order_shares" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "photo_comments_photo_id_idx" ON "photo_comments" USING btree ("photo_id");--> statement-breakpoint
CREATE INDEX "photo_comments_album_id_idx" ON "photo_comments" USING btree ("album_id");--> statement-breakpoint
CREATE INDEX "photo_favorites_photo_id_idx" ON "photo_favorites" USING btree ("photo_id");--> statement-breakpoint
CREATE INDEX "photo_favorites_guest_idx" ON "photo_favorites" USING btree ("photo_id","guest_id");--> statement-breakpoint
CREATE INDEX "photos_user_content_hash_idx" ON "photos" USING btree ("user_id","content_hash");