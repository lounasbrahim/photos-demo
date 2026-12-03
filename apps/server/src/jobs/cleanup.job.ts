import { Worker } from "bullmq";
import { CLEANUP_QUEUE_NAME, getRedis, type CleanupJobData } from "./queue";
import type { StorageService } from "../storage/storage";
import { storagePaths } from "../storage/paths";
import { db, eq } from "@photos/db";
import { photoCleanupQueue } from "@photos/db/schema";

const PREVIEW_SIZES = ["thumb", "medium", "large"];

export function createCleanupWorker(storage: StorageService) {
  return new Worker<CleanupJobData>(
    CLEANUP_QUEUE_NAME,
    async (job) => {
      const { userId, photoId, storagePath } = job.data;

      // Delete original
      await storage.delete(storagePath);

      // Delete all preview sizes
      for (const size of PREVIEW_SIZES) {
        const previewPath = storagePaths.photo.preview(userId, photoId, size);
        try {
          await storage.delete(previewPath);
        } catch {
          // Preview may not exist, that's ok
        }
      }

      // Remove from cleanup queue table
      await db
        .delete(photoCleanupQueue)
        .where(eq(photoCleanupQueue.photoId, photoId));
    },
    {
      connection: getRedis(),
      concurrency: 5,
    },
  );
}
