import { db, eq, and, asc, desc, inArray } from "@photos/db";
import { photos, photoCleanupQueue } from "@photos/db/schema";
import { nanoid } from "../lib/id";

export class PhotosRepo {
  async findById(id: string) {
    return db.query.photos.findFirst({ where: eq(photos.id, id) });
  }

  async findByUserId(userId: string, limit = 100, offset = 0) {
    return db.query.photos.findMany({
      where: eq(photos.userId, userId),
      orderBy: [desc(photos.creationTime), desc(photos.createdAt)],
      limit,
      offset,
    });
  }

  async findByIds(ids: string[]) {
    if (ids.length === 0) return [];
    return db.query.photos.findMany({
      where: inArray(photos.id, ids),
    });
  }

  /** The authoritative "is this literally the same file" lookup, for
   * upload-time duplicate detection — matches on content hash, not
   * filename/size (two different files can share those). */
  async findByContentHash(userId: string, contentHash: string) {
    return db.query.photos.findFirst({
      where: and(eq(photos.userId, userId), eq(photos.contentHash, contentHash)),
    });
  }

  async create(data: {
    userId: string;
    sourceId?: string;
    filename?: string;
    mimeType?: string;
    width?: number;
    height?: number;
    filesize?: number;
    storagePath?: string;
    contentHash?: string;
  }) {
    const [photo] = await db
      .insert(photos)
      .values({ id: nanoid(), ...data })
      .returning();
    return photo;
  }

  async updateMetadata(
    id: string,
    data: {
      width?: number;
      height?: number;
      filesize?: number;
      storagePath?: string;
      contentHash?: string;
    },
  ) {
    await db
      .update(photos)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(photos.id, id));
  }

  async updatePreviews(id: string, previews: string[]) {
    await db
      .update(photos)
      .set({ previews, updatedAt: new Date() })
      .where(eq(photos.id, id));
  }

  async delete(id: string) {
    await db.delete(photos).where(eq(photos.id, id));
  }

  async addToCleanupQueue(userId: string, photoId: string, storagePath: string) {
    await db.insert(photoCleanupQueue).values({
      id: nanoid(),
      userId,
      photoId,
      storagePath,
    });
  }
}
