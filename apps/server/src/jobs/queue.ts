import { Queue } from "bullmq";
import { Redis } from "ioredis";

let redis: Redis | null = null;

export function getRedis(): Redis {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
  }
  return redis;
}

export const ORDER_QUEUE_NAME = "order-processing";
export const PREVIEW_QUEUE_NAME = "generate-previews";
export const CLEANUP_QUEUE_NAME = "cleanup-photos";

export function createOrderQueue() {
  return new Queue(ORDER_QUEUE_NAME, { connection: getRedis() });
}

export function createPreviewQueue() {
  return new Queue(PREVIEW_QUEUE_NAME, { connection: getRedis() });
}

export function createCleanupQueue() {
  return new Queue(CLEANUP_QUEUE_NAME, { connection: getRedis() });
}

// ─── Job Data Types ─────────────────────────────────────────────────────────

export type OrderJobData = {
  orderId: string;
  userId: string;
};

export type PreviewJobData = {
  userId: string;
  photoId: string;
};

export type CleanupJobData = {
  userId: string;
  photoId: string;
  storagePath: string;
};
