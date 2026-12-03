CREATE TYPE "public"."share_permission" AS ENUM('preview');--> statement-breakpoint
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
ALTER TABLE "book_shares" ADD CONSTRAINT "book_shares_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_shares" ADD CONSTRAINT "order_shares_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_shares_book_id_idx" ON "book_shares" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "order_shares_order_id_idx" ON "order_shares" USING btree ("order_id");
