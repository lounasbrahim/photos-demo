import { z } from "zod";
import { router, protectedProcedure, publicProcedure } from "../trpc/trpc";

const sharedAlbumProcedure = publicProcedure
  .input(z.object({ token: z.string(), password: z.string().min(1).max(200).optional() }))
  .use(async ({ ctx, input, next }) => {
    await ctx.services.albums.assertShareAccess(input.token, input.password);
    return next();
  });

export const albumsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    return ctx.services.albums.getByUserId(ctx.user.id);
  }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.albums.getWithPhotos(ctx.user.id, input.id);
    }),

  getPhotoComments: protectedProcedure
    .input(z.object({ albumId: z.string(), photoId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.albums.getPhotoComments(ctx.user.id, input.albumId, input.photoId);
    }),

  getPhotoLikers: protectedProcedure
    .input(z.object({ albumId: z.string(), photoId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.albums.getPhotoLikers(ctx.user.id, input.albumId, input.photoId);
    }),

  create: protectedProcedure
    .input(z.object({ title: z.string().min(1).max(200) }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.create(ctx.user.id, input.title);
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        title: z.string().min(1).max(200).optional(),
        coverPhotoId: z.string().nullish(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.update(ctx.user.id, input.id, {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.coverPhotoId !== undefined && { coverPhotoId: input.coverPhotoId }),
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.services.albums.delete(ctx.user.id, input.id, ctx.user.role === "pro");
      return { success: true };
    }),

  addPhoto: protectedProcedure
    .input(z.object({ albumId: z.string(), photoId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { alreadyInAlbum } = await ctx.services.albums.addPhoto(
        ctx.user.id,
        input.albumId,
        input.photoId,
      );
      return { success: true, alreadyInAlbum };
    }),

  removePhoto: protectedProcedure
    .input(z.object({ albumId: z.string(), photoId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.services.albums.removePhoto(
        ctx.user.id,
        input.albumId,
        input.photoId,
      );
      return { success: true };
    }),

  // Powers AlbumPage's own "sort by date" — photoIds in ascending-position
  // order (see AlbumsService.reorderPhotos' own doc comment).
  reorderPhotos: protectedProcedure
    .input(z.object({ albumId: z.string(), photoIds: z.array(z.string()) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.services.albums.reorderPhotos(ctx.user.id, input.albumId, input.photoIds);
      return { success: true };
    }),

  // ─── Sharing ────────────────────────────────────────────────────────

  getShare: protectedProcedure
    .input(z.object({ albumId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.albums.getShare(ctx.user.id, input.albumId);
    }),

  createShare: protectedProcedure
    .input(
      z.object({
        albumId: z.string(),
        permission: z.enum(["preview", "add_photos"]).default("add_photos"),
        canRemove: z.boolean().default(false),
        expiresAt: z.coerce.date().optional(),
        notifyOnChange: z.boolean().default(false),
        canComment: z.boolean().default(true),
        password: z.string().min(1).max(200).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.createShare(
        ctx.user.id,
        input.albumId,
        input.permission,
        input.canRemove,
        input.expiresAt,
        input.notifyOnChange,
        input.canComment,
        input.password,
      );
    }),

  updateShare: protectedProcedure
    .input(
      z.object({
        albumId: z.string(),
        permission: z.enum(["preview", "add_photos"]).optional(),
        canRemove: z.boolean().optional(),
        expiresAt: z.coerce.date().nullable().optional(),
        notifyOnChange: z.boolean().optional(),
        canComment: z.boolean().optional(),
        // undefined = leave the stored password as-is; null = clear it;
        // a non-empty string = set/replace it.
        password: z.string().min(1).max(200).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.updateShare(ctx.user.id, input.albumId, {
        ...(input.permission !== undefined && { permission: input.permission }),
        ...(input.canRemove !== undefined && { canRemove: input.canRemove }),
        ...(input.expiresAt !== undefined && { expiresAt: input.expiresAt }),
        ...(input.notifyOnChange !== undefined && { notifyOnChange: input.notifyOnChange }),
        ...(input.canComment !== undefined && { canComment: input.canComment }),
        ...(input.password !== undefined && { password: input.password }),
      });
    }),

  revokeShare: protectedProcedure
    .input(z.object({ albumId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.revokeShare(ctx.user.id, input.albumId);
    }),

  getShared: publicProcedure
    .input(z.object({ token: z.string(), guestId: z.string().optional(), password: z.string().min(1).max(200).optional() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.albums.getSharedAlbum(input.token, input.guestId, input.password);
    }),

  sharedGetPhotoUrl: sharedAlbumProcedure
    .input(z.object({ photoId: z.string(), size: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.albums.getSharedPhotoUrl(input.token, input.photoId, input.size);
    }),

  sharedGetUploadUrl: sharedAlbumProcedure
    .input(
      z.object({
        filename: z.string(),
        mimeType: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.getSharedUploadUrl(
        input.token,
        input.filename,
        input.mimeType,
      );
    }),

  sharedConfirmUpload: sharedAlbumProcedure
    .input(z.object({ photoId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.confirmSharedUpload(input.token, input.photoId);
    }),

  sharedRemovePhoto: sharedAlbumProcedure
    .input(z.object({ photoId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.removeSharedPhoto(input.token, input.photoId);
    }),

  // ─── Favorites & Comments ─────────────────────────────────────────────

  sharedToggleFavorite: sharedAlbumProcedure
    .input(
      z.object({
        photoId: z.string(),
        guestId: z.string().min(1),
        guestName: z.string().trim().min(1).max(100).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.toggleSharedFavorite(
        input.token,
        input.photoId,
        input.guestId,
        input.guestName,
      );
    }),

  sharedGetPhotoComments: sharedAlbumProcedure
    .input(z.object({ photoId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.albums.getSharedPhotoComments(input.token, input.photoId);
    }),

  sharedGetPhotoLikers: sharedAlbumProcedure
    .input(z.object({ photoId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.albums.getSharedPhotoLikers(input.token, input.photoId);
    }),

  sharedCreatePhotoComment: sharedAlbumProcedure
    .input(
      z.object({
        photoId: z.string(),
        authorName: z.string().trim().min(1).max(100),
        content: z.string().trim().min(1).max(2000),
        guestId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.albums.createSharedPhotoComment(
        input.token,
        input.photoId,
        input.authorName,
        input.content,
        input.guestId,
      );
    }),
});
