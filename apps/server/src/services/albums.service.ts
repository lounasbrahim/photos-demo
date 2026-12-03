import type { AlbumsRepo } from "../repositories/albums.repo";
import type { OrdersRepo } from "../repositories/orders.repo";
import type { UsersRepo } from "../repositories/users.repo";
import type { PhotosService } from "./photos.service";
import type { SharePermission } from "@photos/db/schema";
import { TRPCError } from "@trpc/server";
import { hashPassword } from "better-auth/crypto";
import { assertSharePassword } from "./share-password";
import { makeUniqueTitle } from "../lib/uniqueTitle";

/**
 * `preview` < `add_photos` — mirrors books.service.ts's SHARE_PERMISSION_RANK.
 * Albums have no "edit" concept (nothing to restructure), so that tier is
 * never assigned here, but the rank table still needs an entry for it since
 * `SharePermission` is the same shared enum books/orders use.
 */
const SHARE_PERMISSION_RANK: Record<SharePermission, number> = {
  preview: 0,
  add_photos: 1,
  edit: 2,
};

export class AlbumsService {
  constructor(
    private albumsRepo: AlbumsRepo,
    private ordersRepo: OrdersRepo,
    private photosService: PhotosService,
    private usersRepo: UsersRepo,
  ) {}

  async getByUserId(userId: string) {
    const albums = await this.albumsRepo.findByUserId(userId);
    const now = new Date();
    // "Shared" only reflects a currently *active* link — a share that's
    // expired shouldn't still read as shared, same as getShare/getSharedAlbum
    // already treat an expired share as gone rather than valid.
    return albums.map(({ shares, albumPhotos, ...album }) => ({
      ...album,
      isShared: shares.some((share) => !share.expiresAt || share.expiresAt > now),
      // Just the ids — client resolves each to a signed thumb URL itself
      // (same as coverPhotoId), for a small fanned photo-stack preview
      // instead of a single flat cover image.
      previewPhotoIds: albumPhotos.map((ap) => ap.photoId),
    }));
  }

  async getById(userId: string, albumId: string) {
    const album = await this.albumsRepo.findById(albumId);
    if (!album || album.userId !== userId) {
      throw new Error("Album not found");
    }
    return album;
  }

  /** No ownership check — callers (ProService.listProjects) already scope
   * albumIds to the pro's own projects before this ever runs. */
  async getPhotoCountsByAlbumIds(albumIds: string[]) {
    return this.albumsRepo.getPhotoCountsByAlbumIds(albumIds);
  }

  /** Feedback counts (favorites/comments) come along "for free" with the
   * album — AlbumPage's grid and AlbumPhotoViewerPage both already call
   * this for the photo list itself, so merging counts in here saves them a
   * second per-photo round trip just for the badges. */
  async getWithPhotos(userId: string, albumId: string) {
    const album = await this.albumsRepo.findWithPhotos(albumId);
    if (!album || album.userId !== userId) {
      throw new Error("Album not found");
    }
    const feedbackCounts = await this.albumsRepo.getFeedbackCountsByAlbumId(albumId);
    return {
      ...album,
      albumPhotos: album.albumPhotos.map((ap) => ({
        ...ap,
        feedback: feedbackCounts[ap.photoId] ?? { favoriteCount: 0, commentCount: 0 },
      })),
    };
  }

  /** Pro reading one photo's comment thread (read-only for now — see
   * PhotoCommentsPanel's `canReply` prop) — lazy-loaded only once the pro
   * actually opens the panel, unlike the badge counts above which are
   * cheap enough to always include. */
  async getPhotoComments(userId: string, albumId: string, photoId: string) {
    await this.getById(userId, albumId); // Ensure ownership
    return this.albumsRepo.findCommentsByPhotoId(photoId);
  }

  /** Appends " 2", " 3", ... (makeUniqueTitle) if `title` collides with one
   * of this user's other album names — two albums named the same thing is
   * confusing to tell apart in the list, in a share link's browser tab
   * title, etc. Scoped per-user, not global: a different photographer
   * having their own "Wedding" album isn't a collision. */
  async create(userId: string, title: string) {
    const existingTitles = await this.albumsRepo.findTitlesByUserId(userId);
    return this.albumsRepo.create({ userId, title: makeUniqueTitle(title, existingTitles) });
  }

  async update(userId: string, albumId: string, data: { title?: string; coverPhotoId?: string | null }) {
    await this.getById(userId, albumId); // Ensure ownership
    if (data.title !== undefined) {
      // Excludes this album's own current title from the collision check —
      // otherwise saving a rename back to the same name it already has
      // (or a no-op re-save) would get needlessly suffixed against itself.
      const existingTitles = await this.albumsRepo.findTitlesByUserId(userId, albumId);
      data = { ...data, title: makeUniqueTitle(data.title, existingTitles) };
    }
    return this.albumsRepo.update(albumId, data);
  }

  async delete(userId: string, albumId: string, isPro: boolean) {
    await this.getById(userId, albumId);
    // A pro's client project owns its album 1:1 (see ProService.
    // createProjectForClient) — deleting the album out from under a live
    // project would silently orphan it, so a pro must delete the project
    // instead (which cascades into deleteWithPhotos below). Customers have
    // no "project" concept, so this restriction doesn't apply to them.
    if (isPro) {
      const linkedOrder = await this.ordersRepo.findByAlbumId(albumId);
      if (linkedOrder) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This album is linked to a client project. Delete the project instead to remove its album.",
        });
      }
    }
    await this.ordersRepo.deleteDraftsByAlbumId(albumId);
    await this.albumsRepo.delete(albumId);
  }

  /**
   * Full destructive delete used when a pro's client project is deleted —
   * unlike the customer-facing delete() above ("remove this album, keep my
   * photos"), a project's album is dedicated to that project alone, so its
   * photos are actually deleted too instead of just unlinked.
   */
  async deleteWithPhotos(userId: string, albumId: string) {
    const album = await this.getWithPhotos(userId, albumId);
    for (const albumPhoto of album.albumPhotos) {
      await this.photosService.delete(userId, albumPhoto.photoId);
    }
    await this.ordersRepo.deleteDraftsByAlbumId(albumId);
    await this.albumsRepo.delete(albumId);
  }

  async addPhoto(userId: string, albumId: string, photoId: string) {
    const album = await this.getById(userId, albumId);
    // Idempotent — album_photos has no real unique constraint at the DB
    // level, so every caller (pro adding manually, PhotoSelectionModal's
    // backfill, a guest's upload, ...) relies on this check instead of the
    // DB to avoid silently duplicating the same photo in the same album.
    // The `alreadyInAlbum` flag lets each caller surface that as a message
    // ("this photo has already been added") instead of a silent no-op.
    if (await this.albumsRepo.hasPhoto(albumId, photoId)) return { alreadyInAlbum: true };
    const count = await this.albumsRepo.getPhotoCount(albumId);
    await this.albumsRepo.addPhoto(albumId, photoId, count);

    // If no cover is set, use this first photo
    if (!album.coverPhotoId) {
      await this.albumsRepo.update(albumId, { coverPhotoId: photoId });
    }
    return { alreadyInAlbum: false };
  }

  /** Ownership-checked wrapper around AlbumsRepo.reorderPhotos — see its own
   * doc comment for the position/display-order convention. `photoIds` must
   * cover every photo currently in the album; a partial list would silently
   * leave the missing ones' positions untouched, colliding with whatever
   * new positions this call assigns to the rest. */
  async reorderPhotos(userId: string, albumId: string, photoIds: string[]) {
    await this.getById(userId, albumId);
    await this.albumsRepo.reorderPhotos(albumId, photoIds);
  }

  async removePhoto(userId: string, albumId: string, photoId: string) {
    await this.getById(userId, albumId);
    await this.albumsRepo.removePhoto(albumId, photoId);

    const remaining = await this.albumsRepo.getPhotoCount(albumId);
    if (remaining === 0) {
      await this.ordersRepo.deleteDraftsByAlbumId(albumId);
    }
  }

  // ─── Sharing ────────────────────────────────────────────────────────

  async getShare(userId: string, albumId: string) {
    await this.getById(userId, albumId);
    const share = await this.albumsRepo.findShareByAlbumId(albumId);
    if (share?.expiresAt && share.expiresAt < new Date()) {
      return null;
    }
    // findShareByAlbumId (Drizzle's findFirst) returns undefined when no
    // share row exists yet — React Query rejects undefined query data
    // outright ("Query data cannot be undefined"), which otherwise surfaces
    // as a console error on every fresh AlbumSharePage visit for an album
    // that's never been shared before.
    return share ?? null;
  }

  async createShare(
    userId: string,
    albumId: string,
    permission: SharePermission = "add_photos",
    canRemove = false,
    expiresAt?: Date,
    notifyOnChange = false,
    canComment = true,
    password?: string | null,
  ) {
    await this.getById(userId, albumId);
    // Only one active link per album — same "renew replaces" semantics as
    // books.service.ts's createShare, so a stale earlier link can't keep
    // working (or keep being the one `getShare` returns) once "Generate new
    // link" is clicked.
    const existingShare = await this.albumsRepo.findShareByAlbumId(albumId);
    const existingPasswordHash =
      !existingShare?.expiresAt || existingShare.expiresAt >= new Date()
        ? existingShare?.passwordHash ?? null
        : null;
    const passwordHash =
      password === undefined
        ? existingPasswordHash
        : password
          ? await hashPassword(password)
          : null;
    return this.albumsRepo.createShare(albumId, permission, canRemove, expiresAt, notifyOnChange, canComment, passwordHash);
  }

  /**
   * Flips add/remove capability (or expiration/notify/comment options) on
   * the *existing* link in place — unlike createShare's "renew" semantics,
   * this keeps the same token so a link the client already has doesn't
   * break when the pro just wants to change what it allows.
   */
  async updateShare(
    userId: string,
    albumId: string,
    data: {
      permission?: SharePermission;
      canRemove?: boolean;
      expiresAt?: Date | null;
      notifyOnChange?: boolean;
      canComment?: boolean;
      // undefined = leave the stored password untouched; null = clear it
      // (remove password protection); a non-empty string = set/replace it.
      password?: string | null;
    },
  ) {
    await this.getById(userId, albumId);
    const share = await this.albumsRepo.findShareByAlbumId(albumId);
    if (!share) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No active share link for this album",
      });
    }
    const { password, ...rest } = data;
    const passwordHash = password === undefined ? undefined : password ? await hashPassword(password) : null;
    return this.albumsRepo.updateShare(share.id, { ...rest, ...(passwordHash !== undefined && { passwordHash }) });
  }

  async revokeShare(userId: string, albumId: string) {
    await this.getById(userId, albumId);
    await this.albumsRepo.deleteSharesByAlbumId(albumId);
    return { success: true };
  }

  async getSharedAlbum(token: string, guestId?: string, password?: string) {
    const { share, userId } = await this.assertShareAlbum(token);
    await assertSharePassword(token, share.passwordHash, password);
    // photos.getSignedUrl is a protectedProcedure (scoped to the caller's
    // own library) — a guest has no session to call it with, so resolve
    // every URL here, server-side, using the album owner's userId from the
    // share instead. One batched call rather than one per photo.
    // "large" (not "thumb") — the justified-gallery layout renders rows up
    // to ~480-768px tall at full page width, so a 300px-wide thumb would be
    // upscaled past its real resolution and look blurry; 1600px covers it.
    const photoIds = share.album.albumPhotos.map((ap) => ap.photoId);
    const photoUrls = await this.photosService.getSignedUrlsForOwner(userId, photoIds, "large");
    // Only resolved when the guest's anonymous id is passed — lets the page
    // paint this guest's own heart states with the very first request
    // instead of a second round trip once guestId is minted client-side.
    const [favoritedPhotoIds, commentedPhotoIds] = await Promise.all([
      guestId ? this.albumsRepo.getFavoritedPhotoIdsByGuest(share.albumId, guestId) : ([] as string[]),
      guestId ? this.albumsRepo.getCommentedPhotoIdsByGuest(share.albumId, guestId) : ([] as string[]),
    ]);
    // Studio/photographer credit shown on the cover — same fallback order
    // as orders.ts's createComment ("who is this pro to a client"): the
    // studio name they set, or their own account name if they never set one.
    const owner = await this.usersRepo.findById(userId);
    const ownerName = owner?.proName || owner?.name || null;
    // Comment counts, plus the raw favorite count — the raw number isn't
    // shown as-is though (see PhotoFeedbackBadges): the client subtracts
    // this guest's own like from it before rendering anything, so nobody
    // can out someone as "the only one who liked this" and nobody ever
    // sees *who*, only how many others did — that stays pro-only, see
    // AlbumsService.getPhotoLikers.
    const feedbackCounts = await this.albumsRepo.getFeedbackCountsByAlbumId(share.albumId);
    const albumPhotos = share.album.albumPhotos.map((ap) => ({
      ...ap,
      commentCount: feedbackCounts[ap.photoId]?.commentCount ?? 0,
      favoriteCount: feedbackCounts[ap.photoId]?.favoriteCount ?? 0,
    }));
    return {
      ...share.album,
      albumPhotos,
      permission: share.permission,
      canRemove: share.canRemove,
      canComment: share.canComment,
      photoUrls,
      favoritedPhotoIds,
      commentedPhotoIds,
      ownerName,
    };
  }

  /**
   * Full-size URL for the single-photo viewer — getSharedAlbum only
   * resolves "thumb" for every photo (fine for the gallery grid, too small
   * once "maximized"), so this fetches one photo at "large" on demand
   * instead, mirroring AlbumPhotoViewerPage's own protectedProcedure call
   * for the pro's equivalent viewer.
   */
  async getSharedPhotoUrl(token: string, photoId: string, size = "large") {
    const { share, userId } = await this.assertShareAlbum(token);
    const belongsToAlbum = share.album.albumPhotos.some((ap) => ap.photoId === photoId);
    if (!belongsToAlbum) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Photo not found in this album",
      });
    }
    const url = await this.photosService.getSignedUrl(userId, photoId, size);
    return { url };
  }

  /**
   * Guest-scoped upload — mirrors books.service.ts's getSharedUploadUrl/
   * confirmSharedUpload. Resolves the target userId from the share (the
   * album owner, i.e. the pro) instead of an authenticated session, and
   * adds the photo straight to this album — unlike books, there's no
   * separate "curated pool" concept to stage it in first.
   */
  async getSharedUploadUrl(token: string, filename: string, mimeType: string) {
    const { userId } = await this.assertShareAlbum(token, "add_photos");
    return this.photosService.createUploadUrl(userId, filename, mimeType);
  }

  async confirmSharedUpload(token: string, photoId: string) {
    const { userId, share } = await this.assertShareAlbum(token, "add_photos");
    const result = await this.photosService.confirmUpload(userId, photoId);
    // addPhoto's own `alreadyInAlbum` flag (idempotent — see its comment)
    // lets the caller tell "this exact photo was already in the gallery"
    // apart from a normal successful add, e.g. to show a "this photo has
    // already been added" message instead of a plain success state.
    let alreadyInAlbum = false;
    if (result.photo) {
      ({ alreadyInAlbum } = await this.addPhoto(userId, share.albumId, result.photo.id));
    }
    return { ...result, alreadyInAlbum };
  }

  /**
   * Guest-scoped removal — canRemove is a wholly separate toggle from the
   * add/preview permission tier (see the schema comment), so this checks it
   * directly rather than going through assertShareAlbum's rank system.
   */
  async removeSharedPhoto(token: string, photoId: string) {
    const { userId, share } = await this.assertShareAlbum(token, "preview");
    if (!share.canRemove) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This share link doesn't allow removing photos",
      });
    }
    await this.removePhoto(userId, share.albumId, photoId);
    return { success: true };
  }

  /**
   * Favoriting/commenting work at every permission tier, including plain
   * "preview" — unlike upload/remove, picking favorites and leaving notes
   * is the whole point of a read-only proofing link (see the "speed up
   * your online proofing" framing), so this deliberately doesn't raise
   * assertShareAlbum's minPermission like getSharedUploadUrl/
   * removeSharedPhoto do. Gated instead by its own independent canComment
   * toggle (same pattern as removeSharedPhoto's canRemove check above).
   */
  async toggleSharedFavorite(token: string, photoId: string, guestId: string, guestName?: string) {
    const { share } = await this.assertShareAlbum(token);
    this.assertCanComment(share);
    const belongsToAlbum = share.album.albumPhotos.some((ap) => ap.photoId === photoId);
    if (!belongsToAlbum) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Photo not found in this album" });
    }
    const alreadyFavorited = await this.albumsRepo.isPhotoFavorited(photoId, guestId);
    if (alreadyFavorited) {
      await this.albumsRepo.removeFavorite(photoId, guestId);
      return { favorited: false };
    }
    await this.albumsRepo.addFavorite(share.albumId, photoId, guestId, guestName);
    return { favorited: true };
  }

  /** Pro-only — who favorited this photo, for the "who liked this" panel.
   * getById enforces album ownership the same way getPhotoComments does. */
  async getPhotoLikers(userId: string, albumId: string, photoId: string) {
    await this.getById(userId, albumId);
    return this.albumsRepo.getPhotoLikers(photoId);
  }

  async getSharedPhotoComments(token: string, photoId: string) {
    const { share } = await this.assertShareAlbum(token);
    this.assertCanComment(share);
    const belongsToAlbum = share.album.albumPhotos.some((ap) => ap.photoId === photoId);
    if (!belongsToAlbum) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Photo not found in this album" });
    }
    return this.albumsRepo.findCommentsByPhotoId(photoId);
  }

  /** Guest-scoped equivalent of getPhotoLikers — everyone with the link
   * sees the same like counts/comments already (getSharedAlbum), so there's
   * no separate privacy tier to enforce beyond the share's own
   * canComment/expiry gate that assertShareAlbum+assertCanComment already
   * check for every other guest-facing read here. */
  async getSharedPhotoLikers(token: string, photoId: string) {
    const { share } = await this.assertShareAlbum(token);
    this.assertCanComment(share);
    const belongsToAlbum = share.album.albumPhotos.some((ap) => ap.photoId === photoId);
    if (!belongsToAlbum) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Photo not found in this album" });
    }
    return this.albumsRepo.getPhotoLikers(photoId);
  }

  async createSharedPhotoComment(
    token: string,
    photoId: string,
    authorName: string,
    content: string,
    guestId?: string,
  ) {
    const { share } = await this.assertShareAlbum(token);
    this.assertCanComment(share);
    const belongsToAlbum = share.album.albumPhotos.some((ap) => ap.photoId === photoId);
    if (!belongsToAlbum) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Photo not found in this album" });
    }
    return this.albumsRepo.createPhotoComment({
      albumId: share.albumId,
      photoId,
      authorName,
      authorRole: "client",
      content,
      guestId,
    });
  }

  /** Shared-route guard used before every token-scoped operation. */
  async assertShareAccess(token: string, password?: string): Promise<void> {
    const { share } = await this.assertShareAlbum(token);
    await assertSharePassword(token, share.passwordHash, password);
  }

  private assertCanComment(share: { canComment: boolean }) {
    if (!share.canComment) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This share link doesn't allow liking or commenting on photos",
      });
    }
  }

  private async assertShareAlbum(
    token: string,
    minPermission: SharePermission = "preview",
  ) {
    const share = await this.albumsRepo.findShareByToken(token);
    if (!share) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Share not found or has been revoked",
      });
    }
    if (share.expiresAt && share.expiresAt < new Date()) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Share link has expired",
      });
    }
    if (SHARE_PERMISSION_RANK[share.permission] < SHARE_PERMISSION_RANK[minPermission]) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This share link doesn't allow this action",
      });
    }
    await this.usersRepo.assertSharesAllowed(share.album.userId);
    return { share, userId: share.album.userId };
  }
}
