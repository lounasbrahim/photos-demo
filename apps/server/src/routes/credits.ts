import { router, protectedProcedure } from "../trpc/trpc";

export const creditsRouter = router({
  get: protectedProcedure.query(async ({ ctx }) => {
    const credits = await ctx.services.credits.getByUserId(ctx.user.id);
    if (!credits) {
      // Auto-initialize with free plan if missing
      return ctx.services.credits.initialize(ctx.user.id, "free");
    }
    return credits;
  }),
});
