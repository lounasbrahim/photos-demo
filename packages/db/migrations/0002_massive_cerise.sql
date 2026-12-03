ALTER TABLE "books" DROP CONSTRAINT "books_client_id_clients_id_fk";
--> statement-breakpoint
DROP INDEX "books_client_id_idx";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_client_id_idx" ON "orders" USING btree ("client_id");--> statement-breakpoint
ALTER TABLE "books" DROP COLUMN "client_id";