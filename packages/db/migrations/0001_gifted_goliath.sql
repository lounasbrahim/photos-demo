ALTER TABLE "books" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "books_client_id_idx" ON "books" USING btree ("client_id");