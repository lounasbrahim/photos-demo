CREATE TABLE IF NOT EXISTS "auth_events" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "session_id" text,
  "type" text NOT NULL,
  "ip_address" text,
  "user_agent" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "auth_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action
);

CREATE INDEX IF NOT EXISTS "auth_events_user_id_idx" ON "auth_events" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "auth_events_created_at_idx" ON "auth_events" USING btree ("created_at");
