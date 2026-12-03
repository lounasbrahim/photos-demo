import sharp from "sharp";
import { Worker } from "bullmq";
import { PREVIEW_QUEUE_NAME, getRedis, type PreviewJobData } from "./queue";
import type { StorageService } from "../storage/storage";
import { storagePaths } from "../storage/paths";
import { PhotosRepo } from "../repositories/photos.repo";

const PREVIEW_SIZES = [
  { name: "thumb", width: 300 },
  { name: "medium", width: 800 },
  { name: "large", width: 1600 },
];

export function createPreviewWorker(storage: StorageService) {
  const photosRepo = new PhotosRepo();

  return new Worker<PreviewJobData>(
    PREVIEW_QUEUE_NAME,
    async (job) => {
      const { userId, photoId } = job.data;

      const originalPath = storagePaths.photo.original(userId, photoId);
      const data = await storage.download(originalPath);
      const metadata = await sharp(data).metadata();

      const names: string[] = [];

      for (const size of PREVIEW_SIZES) {
        const resized = await sharp(data)
          .resize(size.width, undefined, { withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer();

        const path = storagePaths.photo.preview(userId, photoId, size.name);
        await storage.upload(path, resized, "image/jpeg");
        names.push(size.name);
      }

      await photosRepo.updateMetadata(photoId, {
        width: metadata.width,
        height: metadata.height,
        filesize: data.byteLength,
      });
      await photosRepo.updatePreviews(photoId, names);
    },
    {
      connection: getRedis(),
      concurrency: 5,
    },
  );
}
