import type { Services } from "../services/index";
import type { StorageService } from "../storage/storage";
import { createOrderWorker } from "./process-order.job";
import { createCleanupWorker } from "./cleanup.job";
import { createPreviewWorker } from "./preview.job";

export function startWorkers(services: Services, storage: StorageService) {
  const orderWorker = createOrderWorker(services, storage);
  const cleanupWorker = createCleanupWorker(storage);
  const previewWorker = createPreviewWorker(storage);

  orderWorker.on("completed", (job) => {
    console.log(`[order-worker] Job ${job.id} completed for order ${job.data.orderId}`);
  });

  orderWorker.on("failed", (job, err) => {
    console.error(
      `[order-worker] Job ${job?.id} failed for order ${job?.data.orderId}:`,
      err.message,
    );
  });

  cleanupWorker.on("completed", (job) => {
    console.log(`[cleanup-worker] Cleaned up photo ${job.data.photoId}`);
  });

  cleanupWorker.on("failed", (job, err) => {
    console.error(
      `[cleanup-worker] Failed for photo ${job?.data.photoId}:`,
      err.message,
    );
  });

  previewWorker.on("completed", (job) => {
    console.log(`[preview-worker] Previews generated for photo ${job.data.photoId}`);
  });

  previewWorker.on("failed", (job, err) => {
    console.error(
      `[preview-worker] Failed for photo ${job?.data.photoId}:`,
      err.message,
    );
  });

  console.log("[workers] Order processing worker started");
  console.log("[workers] Cleanup worker started");
  console.log("[workers] Preview worker started");

  return { orderWorker, cleanupWorker, previewWorker };
}
