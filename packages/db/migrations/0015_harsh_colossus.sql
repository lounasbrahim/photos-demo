ALTER TABLE "print_info_items" ADD COLUMN "layout_type" text DEFAULT 'photo' NOT NULL;--> statement-breakpoint
ALTER TABLE "print_info_items" ADD COLUMN "layout_text_variant" text;--> statement-breakpoint
ALTER TABLE "print_info_items" ADD COLUMN "layout_text" text;--> statement-breakpoint
ALTER TABLE "print_info_items" ADD COLUMN "layout_color" text;--> statement-breakpoint
ALTER TABLE "print_info_items" ADD COLUMN "border_width_mm" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "print_info_items" ADD COLUMN "filter" text;