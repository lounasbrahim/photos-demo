import sharp from "sharp";
import { createHash } from "node:crypto";
import type { PhotosRepo } from "../repositories/photos.repo";
import type { AlbumsRepo } from "../repositories/albums.repo";
import type { OrdersRepo } from "../repositories/orders.repo";
import type { StorageService } from "../storage/storage";
import { storagePaths } from "../storage/paths";
import { createCleanupQueue } from "../jobs/queue";

const PREVIEW_SIZES = [
  { name: "thumb", width: 300 },
  { name: "medium", width: 800 },
  { name: "large", width: 1600 },
];

export class PhotosService {
  constructor(
    private photosRepo: PhotosRepo,
    private storage: StorageService,
    private albumsRepo: AlbumsRepo,
    private ordersRepo: OrdersRepo,
  ) {}

  async getByUserId(userId: string, limit?: number, offset?: number) {
    return this.photosRepo.findByUserId(userId, limit, offset);
  }

  async getById(userId: string, id: string) {
    const photo = await this.photosRepo.findById(id);
    if (!photo || photo.userId !== userId) {
      throw new Error("Photo not found");
    }
    return photo;
  }

  async createUploadUrl(userId: string, filename: string, mimeType: string) {
    const photo = await this.photosRepo.create({
      userId,
      filename,
      mimeType,
      storagePath: "pending",
    });

    const path = storagePaths.photo.original(userId, photo.id);
    const uploadUrl = await this.storage.getSignedUploadUrl(path, mimeType, 600);

    return { photoId: photo.id, uploadUrl };
  }

  async confirmUpload(userId: string, photoId: string) {
    const pendingPhoto = await this.getById(userId, photoId);
    if (pendingPhoto.storagePath !== "pending") {
      throw new Error("Upload has already been confirmed");
    }
    const path = storagePaths.photo.original(userId, photoId);

    // Download the uploaded file — throws naturally if not yet present,
    // so we skip the redundant HeadObject existence check.
    const data = await this.storage.download(path);

    // Content hash is the authoritative "is this actually the same photo"
    // signal — filename+size alone can coincidentally match between two
    // genuinely different files (e.g. screenshots), which is unsafe to
    // dedupe on. This upload flow creates a "pending" placeholder row
    // before the bytes are known (see createUploadUrl), so if this exact
    // file turns out to already exist for this user, clean up the
    // placeholder (row + storage object) and hand back the real, existing
    // photo instead of leaving a duplicate behind.
    const contentHash = createHash("sha256").update(data).digest("hex");
    const existing = await this.photosRepo.findByContentHash(userId, contentHash);
    if (existing && existing.id !== photoId) {
      await this.storage.delete(path);
      await this.photosRepo.delete(photoId);
      return { photo: existing, duplicate: true as const };
    }

    const metadata = await sharp(data).metadata();

    // Generate all preview sizes in parallel (was sequential — 3× speedup)
    const previewNames = await this.generatePreviews(userId, photoId, data);

    await this.photosRepo.updateMetadata(photoId, {
      width: metadata.width,
      height: metadata.height,
      filesize: data.byteLength,
      storagePath: path,
      contentHash,
    });
    await this.photosRepo.updatePreviews(photoId, previewNames);

    const photo = await this.photosRepo.findById(photoId);
    return { photo, duplicate: false as const };
  }

  async upload(
    userId: string,
    file: {
      data: Buffer;
      filename: string;
      mimeType: string;
      width?: number;
      height?: number;
    },
  ) {
    // Content hash is the only reliable "is this actually the same file"
    // signal — filename+size can coincidentally match between two genuinely
    // different photos (e.g. screenshots). If we already have this exact
    // file for this user, don't create a duplicate row/storage object —
    // just hand back the existing photo.
    const contentHash = createHash("sha256").update(file.data).digest("hex");
    const existing = await this.photosRepo.findByContentHash(userId, contentHash);
    if (existing) {
      return { photo: existing, duplicate: true as const };
    }

    const photo = await this.photosRepo.create({
      userId,
      filename: file.filename,
      mimeType: file.mimeType,
      width: file.width,
      height: file.height,
      filesize: file.data.byteLength,
      contentHash,
    });

    const path = storagePaths.photo.original(userId, photo.id);
    await this.storage.upload(path, file.data, file.mimeType);

    const previewNames = await this.generatePreviews(userId, photo.id, file.data);
    await this.photosRepo.updatePreviews(photo.id, previewNames);

    return { photo, duplicate: false as const };
  }

  async getSignedUrl(userId: string, photoId: string, size?: string): Promise<string | null> {
    const photo = await this.photosRepo.findById(photoId);
    if (!photo || photo.userId !== userId) {
      throw new Error("Photo not found");
    }

    if (photo.storagePath === "pending") {
      return null;
    }

    if (size && !photo.previews?.includes(size)) {
      // If requested size is not available, we could fall back to original
      // but usually the frontend expects the specific size or null.
      return null;
    }

    const path = size
      ? storagePaths.photo.preview(userId, photoId, size)
      : storagePaths.photo.original(userId, photoId);

    return this.storage.getSignedUrl(path, 3600);
  }

  async getSignedUrlsForOwner(
    ownerUserId: string,
    photoIds: string[],
    size: string = "medium",
  ): Promise<Record<string, string>> {
    const urls: Record<string, string> = {};
    const uniqueIds = [...new Set(photoIds)];
    await Promise.all(
      uniqueIds.map(async (photoId) => {
        const photo = await this.photosRepo.findById(photoId);
        if (!photo || photo.userId !== ownerUserId || photo.storagePath === "pending") {
          return;
        }
        const path = size
          ? storagePaths.photo.preview(ownerUserId, photoId, size)
          : storagePaths.photo.original(ownerUserId, photoId);
        urls[photoId] = await this.storage.getSignedUrl(path, 3600);
      }),
    );
    return urls;
  }

  async delete(userId: string, photoId: string) {
    await this.getById(userId, photoId);
    const path = storagePaths.photo.original(userId, photoId);
    const albumIds = await this.albumsRepo.findAlbumIdsByPhotoId(photoId);

    await this.photosRepo.addToCleanupQueue(userId, photoId, path);
    const cleanupQueue = createCleanupQueue();
    await cleanupQueue.add("cleanup", { userId, photoId, storagePath: path });

    await this.photosRepo.delete(photoId);

    for (const albumId of albumIds) {
      const remaining = await this.albumsRepo.getPhotoCount(albumId);
      if (remaining === 0) {
        await this.ordersRepo.deleteDraftsByAlbumId(albumId);
      }
    }
  }

  private async generatePreviews(
    userId: string,
    photoId: string,
    data: Buffer,
  ): Promise<string[]> {
    // Process all sizes in parallel instead of sequentially — ~3× faster
    await Promise.all(
      PREVIEW_SIZES.map(async (size) => {
        const resized = await sharp(data)
          .resize(size.width, undefined, { withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer();

        const path = storagePaths.photo.preview(userId, photoId, size.name);
        await this.storage.upload(path, resized, "image/jpeg");
      }),
    );

    return PREVIEW_SIZES.map((s) => s.name);
  }
}
