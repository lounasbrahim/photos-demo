import "dotenv/config";
import { db, schema, eq, inArray } from "@photos/db";
import { S3Storage } from "../storage/s3.storage";
import { storagePaths } from "../storage/paths";
import { env } from "../lib/env";

/**
 * Finds `photos` rows with no corresponding file in storage (the DB record
 * exists, but the original upload was never written, or storage was reset
 * without the DB being cleaned up alongside it) and, optionally, removes
 * them.
 *
 * Dry run by default — just reports what it finds. Pass --delete --yes to
 * actually remove orphaned rows (both flags required, as a deliberate
 * double-confirmation before doing anything destructive).
 *
 * Usage:
 *   tsx src/scripts/cleanup-orphaned-photos.ts
 *   tsx src/scripts/cleanup-orphaned-photos.ts --user=someone@example.com
 *   tsx src/scripts/cleanup-orphaned-photos.ts --delete --yes
 */

type PhotoRow = { id: string; userId: string; filename: string | null };

const CONCURRENCY = 20;
const DELETE_BATCH_SIZE = 500;

async function checkExists(
  storage: S3Storage,
  photo: PhotoRow,
): Promise<PhotoRow | null> {
  const path = storagePaths.photo.original(photo.userId, photo.id);
  const exists = await storage.exists(path);
  return exists ? null : photo;
}

async function main() {
  const args = process.argv.slice(2);
  const shouldDelete = args.includes("--delete");
  const confirmed = args.includes("--yes");
  const userFilter = args
    .find((a) => a.startsWith("--user="))
    ?.slice("--user=".length);

  const storage = new S3Storage({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKey: env.S3_ACCESS_KEY,
    secretKey: env.S3_SECRET_KEY,
  });

  const allUsers = await db.query.users.findMany({
    columns: { id: true, email: true },
  });
  const emailByUserId = new Map(allUsers.map((u) => [u.id, u.email]));

  const targetUserId = userFilter
    ? allUsers.find((u) => u.email === userFilter)?.id
    : undefined;
  if (userFilter && !targetUserId) {
    console.error(`No user found with email "${userFilter}".`);
    process.exit(1);
  }

  const allPhotos = await db.query.photos.findMany({
    columns: { id: true, userId: true, filename: true },
    ...(targetUserId
      ? { where: eq(schema.photos.userId, targetUserId) }
      : {}),
  });

  console.log(`Checking ${allPhotos.length} photo(s) against storage...`);

  const orphaned: PhotoRow[] = [];
  for (let i = 0; i < allPhotos.length; i += CONCURRENCY) {
    const batch = allPhotos.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map((photo) => checkExists(storage, photo)),
    );
    for (const r of results) if (r) orphaned.push(r);
    process.stdout.write(
      `\r  checked ${Math.min(i + CONCURRENCY, allPhotos.length)}/${allPhotos.length} — ${orphaned.length} orphaned so far`,
    );
  }
  console.log();

  if (orphaned.length === 0) {
    console.log("\nNo orphaned photos found. Nothing to do.");
    process.exit(0);
  }

  const byUser = new Map<string, PhotoRow[]>();
  for (const p of orphaned) {
    const list = byUser.get(p.userId) ?? [];
    list.push(p);
    byUser.set(p.userId, list);
  }

  console.log(
    `\nFound ${orphaned.length} orphaned photo record(s) (DB row exists, no file in storage):\n`,
  );
  for (const [userId, list] of byUser) {
    console.log(`  ${emailByUserId.get(userId) ?? userId}: ${list.length}`);
  }

  // Cross-reference book pages so the report (and, in --delete mode, the
  // cleanup) covers pages that reference an orphaned photo — those already
  // render blank in the editor today, since there's nothing to fetch.
  const orphanedIds = new Set(orphaned.map((p) => p.id));
  const allPages = await db.query.bookPages.findMany({
    columns: { id: true, bookId: true, photos: true },
  });
  const affectedPages = allPages.filter((page) =>
    (page.photos ?? []).some(
      (slot) => slot?.photoId && orphanedIds.has(slot.photoId),
    ),
  );

  if (affectedPages.length > 0) {
    console.log(
      `\n${affectedPages.length} book page(s) reference an orphaned photo (already rendering blank).`,
    );
  }

  if (!shouldDelete) {
    console.log(
      "\nDry run only — no changes made. Re-run with --delete --yes to remove these records.",
    );
    process.exit(0);
  }

  if (!confirmed) {
    console.log(
      "\nRefusing to delete without --yes (safety confirmation). Re-run with --delete --yes.",
    );
    process.exit(1);
  }

  console.log(
    `\nClearing orphaned references from ${affectedPages.length} book page(s)...`,
  );
  // Null out just the affected slot(s), keeping the array's length/index
  // intact — page.photos is positional (index N = layout slot N), so
  // filtering an entry out would shift every later slot's photo into the
  // wrong position instead of just leaving it empty.
  for (const page of affectedPages) {
    const cleaned = (page.photos ?? []).map((slot) =>
      slot?.photoId && orphanedIds.has(slot.photoId) ? null : slot,
    );
    await db
      .update(schema.bookPages)
      .set({ photos: cleaned as typeof page.photos })
      .where(eq(schema.bookPages.id, page.id));
  }

  console.log(`Deleting ${orphaned.length} orphaned photo record(s)...`);
  // album_photos / print_info_items cascade-delete and albums.cover_photo_id
  // is set null automatically — see the FK definitions in packages/db/schema.
  const ids = orphaned.map((p) => p.id);
  for (let i = 0; i < ids.length; i += DELETE_BATCH_SIZE) {
    await db
      .delete(schema.photos)
      .where(inArray(schema.photos.id, ids.slice(i, i + DELETE_BATCH_SIZE)));
  }

  console.log("Done.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
