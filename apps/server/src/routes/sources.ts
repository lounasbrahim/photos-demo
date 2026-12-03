import { z } from "zod";
import { router, protectedProcedure } from "../trpc/trpc";

export const sourcesRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    return ctx.services.sources.getByUserId(ctx.user.id);
  }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.sources.getById(ctx.user.id, input.id);
    }),

  create: protectedProcedure
    .input(
      z.object({
        providerId: z.string(),
        name: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.sources.create(ctx.user.id, input);
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.services.sources.delete(ctx.user.id, input.id);
      return { success: true };
    }),
});
