import { db, eq, and } from "@photos/db";
import { photoSources } from "@photos/db/schema";
import { nanoid } from "../lib/id";

export class SourcesRepo {
  async findById(id: string) {
    return db.query.photoSources.findFirst({
      where: eq(photoSources.id, id),
    });
  }

  async findByUserId(userId: string) {
    return db.query.photoSources.findMany({
      where: eq(photoSources.userId, userId),
    });
  }

  async create(data: {
    userId: string;
    providerId: string;
    name?: string;
    accessToken?: string;
    refreshToken?: string;
    tokenExpiresAt?: Date;
  }) {
    const [source] = await db
      .insert(photoSources)
      .values({ id: nanoid(), ...data })
      .returning();
    return source;
  }

  async updateTokens(
    id: string,
    data: {
      accessToken: string;
      refreshToken?: string;
      tokenExpiresAt?: Date;
    },
  ) {
    await db
      .update(photoSources)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(photoSources.id, id));
  }

  async updateSyncStatus(
    id: string,
    status: "idle" | "syncing" | "error",
  ) {
    const now = new Date();
    await db
      .update(photoSources)
      .set({
        syncStatus: status,
        ...(status === "syncing" && { lastSyncStartedAt: now }),
        ...(status === "idle" && { lastSyncFinishedAt: now }),
        updatedAt: now,
      })
      .where(eq(photoSources.id, id));
  }

  async softDelete(id: string) {
    await db
      .update(photoSources)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(photoSources.id, id));
  }
}
