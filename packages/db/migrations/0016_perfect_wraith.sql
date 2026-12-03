ALTER TABLE "print_info_items" ADD COLUMN "layout_text_font" text;--> statement-breakpoint
ALTER TABLE "print_info_items" ADD COLUMN "layout_text_size" text;--> statement-breakpoint
ALTER TABLE "print_info_items" ADD COLUMN "layout_text_bold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "print_info_items" ADD COLUMN "layout_text_italic" boolean DEFAULT false NOT NULL;