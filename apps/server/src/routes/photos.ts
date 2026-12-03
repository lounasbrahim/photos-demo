import { z } from "zod";
import { router, protectedProcedure } from "../trpc/trpc";

export const photosRouter = router({
  list: protectedProcedure
    .input(
      z.object({
        limit: z.number().min(1).max(200).default(100),
        offset: z.number().min(0).default(0),
      }).optional(),
    )
    .query(async ({ ctx, input }) => {
      return ctx.services.photos.getByUserId(
        ctx.user.id,
        input?.limit,
        input?.offset,
      );
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.photos.getById(ctx.user.id, input.id);
    }),

  getSignedUrl: protectedProcedure
    .input(z.object({ photoId: z.string(), size: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      const url = await ctx.services.photos.getSignedUrl(
        ctx.user.id,
        input.photoId,
        input.size,
      );
      return { url };
    }),

  getUploadUrl: protectedProcedure
    .input(
      z.object({
        filename: z.string(),
        mimeType: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.photos.createUploadUrl(
        ctx.user.id,
        input.filename,
        input.mimeType,
      );
    }),

  confirmUpload: protectedProcedure
    .input(z.object({ photoId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.photos.confirmUpload(ctx.user.id, input.photoId);
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.services.photos.delete(ctx.user.id, input.id);
      return { success: true };
    }),
});
