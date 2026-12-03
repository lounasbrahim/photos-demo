-- Every share link created before permission enforcement existed was, in
-- practice, a full-edit link (the "preview" column value was never actually
-- read/enforced anywhere). Without this backfill, turning on enforcement
-- would silently downgrade every already-shared book to view-only.
-- Split into its own migration file (after 0007) because Postgres won't let
-- a newly added enum value be used within the same transaction that added it.
UPDATE "book_shares" SET "permission" = 'edit' WHERE "permission" = 'preview';
