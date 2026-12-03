DO $$ BEGIN
  CREATE TYPE "public"."order_guest_event_type" AS ENUM (
    'opened_link', 'add_photo', 'remove_photo', 'reorder', 'edit_crop',
    'edit_filter', 'edit_layout', 'add_page', 'delete_page',
    'change_paper_finish', 'change_product', 'edit_page', 'clear_all_pages'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "order_favorites" (
  "id" text PRIMARY KEY NOT NULL,
  "order_id" text NOT NULL,
  "page_index" text NOT NULL,
  "guest_id" text NOT NULL,
  "guest_name" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "order_favorites_order_id_orders_id_fk"
    FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id")
    ON DELETE cascade ON UPDATE no action
);

CREATE INDEX IF NOT EXISTS "order_favorites_order_id_idx"
  ON "order_favorites" USING btree ("order_id");
CREATE INDEX IF NOT EXISTS "order_favorites_page_index_idx"
  ON "order_favorites" USING btree ("order_id", "page_index");
CREATE UNIQUE INDEX IF NOT EXISTS "order_favorites_unique_guest_page"
  ON "order_favorites" USING btree ("order_id", "page_index", "guest_id");

CREATE TABLE IF NOT EXISTS "order_guest_events" (
  "id" text PRIMARY KEY NOT NULL,
  "order_id" text NOT NULL,
  "type" "order_guest_event_type" NOT NULL,
  "guest_id" text NOT NULL,
  "guest_name" text,
  "photo_id" text,
  "page_index" text,
  "permission" "share_permission",
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "order_guest_events_order_id_orders_id_fk"
    FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id")
    ON DELETE cascade ON UPDATE no action
);

CREATE INDEX IF NOT EXISTS "order_guest_events_order_id_idx"
  ON "order_guest_events" USING btree ("order_id");
CREATE INDEX IF NOT EXISTS "order_guest_events_opened_link_idx"
  ON "order_guest_events" USING btree ("order_id", "guest_id", "type");
