CREATE TYPE "account_status" AS ENUM ('active', 'suspended', 'banned');

ALTER TABLE "users" ADD COLUMN "account_status" "account_status" DEFAULT 'active' NOT NULL;
ALTER TABLE "users" ADD COLUMN "status_reason" text;
ALTER TABLE "users" ADD COLUMN "status_changed_at" timestamp;
ALTER TABLE "users" ADD COLUMN "status_changed_by" text;
ALTER TABLE "users" ADD COLUMN "admin_notes" text;
ALTER TABLE "users" ADD COLUMN "shares_frozen" boolean DEFAULT false NOT NULL;

CREATE TABLE "admin_audit_log" (
  "id" text PRIMARY KEY NOT NULL,
  "actor_id" text,
  "action" text NOT NULL,
  "target_type" text NOT NULL,
  "target_id" text,
  "metadata" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);

ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
