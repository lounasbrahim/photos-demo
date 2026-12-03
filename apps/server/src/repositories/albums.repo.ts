import { db, eq, ne, and, asc, desc, sql, inArray } from "@photos/db";
import { albums, albumPhotos, albumShares, photoFavorites, photoComments } from "@photos/db/schema";
import type { SharePermission, CommentAuthorRole } from "@photos/db/schema";
import { nanoid } from "../lib/id";

export class AlbumsRepo {
  async findById(id: string) {
    return db.query.albums.findFirst({ where: eq(albums.id, id) });
  }

  async findByUserId(userId: string) {
    return db.query.albums.findMany({
      where: eq(albums.userId, userId),
      orderBy: [asc(albums.createdAt)],
      with: {
        shares: true,
        // Just enough for a small 2x2 mosaic thumbnail (see
        // AlbumsService.getByUserId/AlbumCoverMosaic on the client) — not
        // the full album (that's findWithPhotos, for the album's own page),
        // so this stays cheap for a list of many albums at once.
        albumPhotos: {
          orderBy: [asc(albumPhotos.position)],
          limit: 4,
          with: { photo: true },
        },
      },
    });
  }

  /** Just the titles (not full rows) — cheap existence check for
   * AlbumsService's own uniqueness enforcement on create/rename (see
   * makeUniqueTitle). excludeAlbumId lets a rename check against every
   * *other* album without flagging the album's own current title as a
   * collision against itself. */
  async findTitlesByUserId(userId: string, excludeAlbumId?: string): Promise<string[]> {
    const rows = await db
      .select({ title: albums.title })
      .from(albums)
      .where(
        excludeAlbumId
          ? and(eq(albums.userId, userId), ne(albums.id, excludeAlbumId))
          : eq(albums.userId, userId),
      );
    return rows.map((row) => row.title);
  }

  async findWithPhotos(id: string) {
    return db.query.albums.findFirst({
      where: eq(albums.id, id),
      with: {
        albumPhotos: {
          orderBy: [asc(albumPhotos.position)],
          with: { photo: true },
        },
        shares: true,
      },
    });
  }

  async create(data: { userId: string; title: string }) {
    const [album] = await db
      .insert(albums)
      .values({ id: nanoid(), ...data })
      .returning();
    return album;
  }

  async update(id: string, data: { title?: string; coverPhotoId?: string | null }) {
    const [album] = await db
      .update(albums)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(albums.id, id))
      .returning();
    return album;
  }

  async delete(id: string) {
    await db.delete(albums).where(eq(albums.id, id));
  }

  // ─── Album Photos ──────────────────────────────────────────────────────

  async addPhoto(albumId: string, photoId: string, position: number) {
    await db.insert(albumPhotos).values({
      id: nanoid(),
      albumId,
      photoId,
      position,
    });
  }

  /** Rewrites every listed photo's `position` to its index in `photoIds` —
   * powers AlbumPage's own "sort by date" (the only reorder feature this
   * album ever gets today, no drag-to-reorder). Callers pass ids in
   * ascending-position order (oldest-shown-first), the same convention
   * `position` already has everywhere else in this table — AlbumPage's own
   * display then reverses that for "most recent first", same as it already
   * does for the untouched add-order. A transaction keeps the whole set
   * atomic — a partial write here would leave photos out of order, not
   * just stale. */
  async reorderPhotos(albumId: string, photoIds: string[]) {
    await db.transaction(async (tx) => {
      // Sequential, not Promise.all — same convention as every other
      // db.transaction in this codebase (BooksRepo's own updatePage/
      // updateAllPages), one statement per await on the shared tx client
      // rather than firing them concurrently over it.
      for (const [index, photoId] of photoIds.entries()) {
        await tx
          .update(albumPhotos)
          .set({ position: index })
          .where(and(eq(albumPhotos.albumId, albumId), eq(albumPhotos.photoId, photoId)));
      }
    });
  }

  async removePhoto(albumId: string, photoId: string) {
    await db
      .delete(albumPhotos)
      .where(
        and(
          eq(albumPhotos.albumId, albumId),
          eq(albumPhotos.photoId, photoId),
        ),
      );
  }

  async findAlbumIdsByPhotoId(photoId: string): Promise<string[]> {
    const rows = await db
      .select({ albumId: albumPhotos.albumId })
      .from(albumPhotos)
      .where(eq(albumPhotos.photoId, photoId));
    return rows.map((row) => row.albumId);
  }

  /** Is this photo already in this album — album_photos has no real unique
   * constraint at the DB level (despite the index's name), so callers that
   * add a photo need to check this themselves to stay idempotent. */
  async hasPhoto(albumId: string, photoId: string): Promise<boolean> {
    const rows = await db
      .select({ id: albumPhotos.id })
      .from(albumPhotos)
      .where(and(eq(albumPhotos.albumId, albumId), eq(albumPhotos.photoId, photoId)))
      .limit(1);
    return rows.length > 0;
  }

  async getPhotoCount(albumId: string): Promise<number> {
    const result = await db
      .select()
      .from(albumPhotos)
      .where(eq(albumPhotos.albumId, albumId));
    return result.length;
  }

  /** Batch version of getPhotoCount — one grouped query for every album
   * instead of N round trips, same pattern as OrdersRepo.countByClientIds.
   * Powers ProProjectsPage's "View album" photo-count badge (ProService.
   * listProjects), which needs this for every card in the list at once. */
  async getPhotoCountsByAlbumIds(albumIds: string[]): Promise<Map<string, number>> {
    if (albumIds.length === 0) return new Map();
    const rows = await db
      .select({ albumId: albumPhotos.albumId, count: sql<number>`count(*)::int` })
      .from(albumPhotos)
      .where(inArray(albumPhotos.albumId, albumIds))
      .groupBy(albumPhotos.albumId);
    return new Map(rows.map((row) => [row.albumId, row.count]));
  }

  // ─── Album Shares ─────────────────────────────────────────────────────

  async findShareByAlbumId(albumId: string) {
    return db.query.albumShares.findFirst({
      where: eq(albumShares.albumId, albumId),
      orderBy: [asc(albumShares.createdAt)],
    });
  }

  async createShare(
    albumId: string,
    permission: SharePermission = "add_photos",
    canRemove = false,
    expiresAt?: Date,
    notifyOnChange = false,
    canComment = true,
    passwordHash?: string | null,
  ) {
    const token = nanoid(32);
    const id = nanoid();
    const [share] = await db
      .insert(albumShares)
      .values({ id, albumId, token, permission, canRemove, expiresAt, notifyOnChange, canComment, passwordHash })
      .onConflictDoUpdate({
        target: albumShares.albumId,
        set: { id, token, permission, canRemove, expiresAt, notifyOnChange, canComment, passwordHash, createdAt: new Date() },
      })
      .returning();
    return share;
  }

  async updateShare(
    id: string,
    data: Partial<{
      permission: SharePermission;
      canRemove: boolean;
      expiresAt: Date | null;
      notifyOnChange: boolean;
      canComment: boolean;
      passwordHash: string | null;
    }>,
  ) {
    const [share] = await db
      .update(albumShares)
      .set(data)
      .where(eq(albumShares.id, id))
      .returning();
    return share;
  }

  async deleteSharesByAlbumId(albumId: string) {
    await db.delete(albumShares).where(eq(albumShares.albumId, albumId));
  }

  async findShareByToken(token: string) {
    return db.query.albumShares.findFirst({
      where: eq(albumShares.token, token),
      with: {
        album: {
          with: {
            albumPhotos: {
              orderBy: [asc(albumPhotos.position)],
              with: { photo: true },
            },
          },
        },
      },
    });
  }

  async deleteShare(id: string) {
    await db.delete(albumShares).where(eq(albumShares.id, id));
  }

  // ─── Photo Favorites ───────────────────────────────────────────────────

  async isPhotoFavorited(photoId: string, guestId: string): Promise<boolean> {
    const rows = await db
      .select({ id: photoFavorites.id })
      .from(photoFavorites)
      .where(and(eq(photoFavorites.photoId, photoId), eq(photoFavorites.guestId, guestId)))
      .limit(1);
    return rows.length > 0;
  }

  async addFavorite(albumId: string, photoId: string, guestId: string, guestName?: string) {
    await db.insert(photoFavorites).values({ id: nanoid(), albumId, photoId, guestId, guestName });
  }

  async removeFavorite(photoId: string, guestId: string) {
    await db
      .delete(photoFavorites)
      .where(and(eq(photoFavorites.photoId, photoId), eq(photoFavorites.guestId, guestId)));
  }

  /** Who favorited one photo, newest first — powers the pro's "who liked
   * this" list (PhotoLikersPanel). guestName is nullable (rows predating
   * the column, or a guest who dismissed the name prompt) — the UI falls
   * back to a generic "Guest" label for those. */
  async getPhotoLikers(photoId: string) {
    return db
      .select({
        guestId: photoFavorites.guestId,
        guestName: photoFavorites.guestName,
        createdAt: photoFavorites.createdAt,
      })
      .from(photoFavorites)
      .where(eq(photoFavorites.photoId, photoId))
      .orderBy(desc(photoFavorites.createdAt));
  }

  async getFavoritedPhotoIdsByGuest(albumId: string, guestId: string): Promise<string[]> {
    const rows = await db
      .select({ photoId: photoFavorites.photoId })
      .from(photoFavorites)
      .where(and(eq(photoFavorites.albumId, albumId), eq(photoFavorites.guestId, guestId)));
    return rows.map((row) => row.photoId);
  }

  /** This guest's own commented photo ids for one album — same shape as
   * getFavoritedPhotoIdsByGuest above, lets the shared album page paint "did
   * I comment on this photo" the same way it already paints "did I favorite
   * this photo" (see PhotoFeedbackBadges' own isCommentedByMe). */
  async getCommentedPhotoIdsByGuest(albumId: string, guestId: string): Promise<string[]> {
    const rows = await db
      .selectDistinct({ photoId: photoComments.photoId })
      .from(photoComments)
      .where(and(eq(photoComments.albumId, albumId), eq(photoComments.guestId, guestId)));
    return rows.map((row) => row.photoId);
  }

  /** Per-photo favorite + comment counts for one album, in two grouped
   * queries — powers the pro's thumbnail badges (AlbumsService.getWithPhotos
   * merges this into each albumPhotos entry rather than the pro fetching
   * per-photo). */
  async getFeedbackCountsByAlbumId(
    albumId: string,
  ): Promise<Record<string, { favoriteCount: number; commentCount: number }>> {
    const [favoriteRows, commentRows] = await Promise.all([
      db
        .select({ photoId: photoFavorites.photoId, count: sql<number>`count(*)::int` })
        .from(photoFavorites)
        .where(eq(photoFavorites.albumId, albumId))
        .groupBy(photoFavorites.photoId),
      db
        .select({ photoId: photoComments.photoId, count: sql<number>`count(*)::int` })
        .from(photoComments)
        .where(eq(photoComments.albumId, albumId))
        .groupBy(photoComments.photoId),
    ]);

    const counts: Record<string, { favoriteCount: number; commentCount: number }> = {};
    for (const row of favoriteRows) {
      counts[row.photoId] = { favoriteCount: row.count, commentCount: 0 };
    }
    for (const row of commentRows) {
      const existing = counts[row.photoId];
      if (existing) existing.commentCount = row.count;
      else counts[row.photoId] = { favoriteCount: 0, commentCount: row.count };
    }
    return counts;
  }

  // ─── Photo Comments ────────────────────────────────────────────────────

  async findCommentsByPhotoId(photoId: string) {
    return db.query.photoComments.findMany({
      where: eq(photoComments.photoId, photoId),
      orderBy: [asc(photoComments.createdAt)],
    });
  }

  async createPhotoComment(data: {
    albumId: string;
    photoId: string;
    authorName: string;
    authorRole: CommentAuthorRole;
    content: string;
    // Null for the pro's own authenticated comments — only ever set for a
    // guest-authored one (see createSharedPhotoComment), so
    // getCommentedPhotoIdsByGuest can find it back.
    guestId?: string | null;
  }) {
    const [comment] = await db
      .insert(photoComments)
      .values({ id: nanoid(), ...data })
      .returning();
    return comment;
  }
}
