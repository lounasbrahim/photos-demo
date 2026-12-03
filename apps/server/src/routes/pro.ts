import { z } from "zod";
import { router, protectedProcedure, proProcedure } from "../trpc/trpc";
import { invalidateSessionCache } from "../trpc/context";

const proNameSchema = z.string().trim().min(1).max(200);

export const proRouter = router({
  getProfile: protectedProcedure.query(async ({ ctx }) => {
    return ctx.services.pro.getProfile(ctx.user.id);
  }),

  upgrade: protectedProcedure
    .input(z.object({ proName: proNameSchema }))
    .mutation(async ({ ctx, input }) => {
      const user = await ctx.services.pro.upgradeToPro(ctx.user.id, input.proName);
      invalidateSessionCache();
      return { role: user?.role ?? "pro", proName: user?.proName ?? input.proName };
    }),

  updateProName: proProcedure
    .input(z.object({ proName: proNameSchema }))
    .mutation(async ({ ctx, input }) => {
      const user = await ctx.services.pro.updateProName(ctx.user.id, input.proName);
      return { proName: user?.proName ?? input.proName };
    }),

  clients: router({
    list: proProcedure.query(async ({ ctx }) => {
      return ctx.services.pro.listClients(ctx.user.id);
    }),

    create: proProcedure
      .input(
        z.object({
          name: z.string().min(1).max(200),
          email: z.string().email().optional(),
          phone: z.string().max(50).optional(),
          notes: z.string().max(1000).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        return ctx.services.pro.createClient(ctx.user.id, input);
      }),

    getById: proProcedure
      .input(z.object({ id: z.string() }))
      .query(async ({ ctx, input }) => {
        return ctx.services.pro.getClient(ctx.user.id, input.id);
      }),

    update: proProcedure
      .input(
        z.object({
          id: z.string(),
          name: z.string().min(1).max(200).optional(),
          email: z.string().email().optional(),
          phone: z.string().max(50).optional(),
          notes: z.string().max(1000).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        return ctx.services.pro.updateClient(ctx.user.id, id, data);
      }),

    delete: proProcedure
      .input(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        await ctx.services.pro.deleteClient(ctx.user.id, input.id);
        return { success: true };
      }),
  }),

  projects: router({
    list: proProcedure.query(async ({ ctx }) => {
      return ctx.services.pro.listProjects(ctx.user.id);
    }),

    creatableProducts: proProcedure.query(async ({ ctx }) => {
      return ctx.services.pro.getCreatableProducts();
    }),

    createClientAlbum: proProcedure
      .input(z.object({ clientId: z.string() }))
      .mutation(async ({ ctx, input }) => {
        return ctx.services.pro.createClientAlbum(ctx.user.id, input.clientId);
      }),

    createClientPrintDraft: proProcedure
      .input(z.object({ clientId: z.string() }))
      .mutation(async ({ ctx, input }) => {
        return ctx.services.pro.createClientPrintDraft(ctx.user.id, input.clientId);
      }),

    createForClient: proProcedure
      .input(
        z.object({
          clientId: z.string(),
          productId: z.string(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        return ctx.services.pro.createProjectForClient(
          ctx.user.id,
          input.clientId,
          input.productId,
        );
      }),

    rename: proProcedure
      .input(z.object({ orderId: z.string(), title: z.string().min(1).max(200) }))
      .mutation(async ({ ctx, input }) => {
        return ctx.services.pro.renameProject(ctx.user.id, input.orderId, input.title);
      }),

    delete: proProcedure
      .input(z.object({ orderId: z.string() }))
      .mutation(async ({ ctx, input }) => {
        await ctx.services.pro.deleteProject(ctx.user.id, input.orderId);
        return { success: true };
      }),

    duplicate: proProcedure
      .input(z.object({ orderId: z.string() }))
      .mutation(async ({ ctx, input }) => {
        return ctx.services.pro.duplicateProject(ctx.user.id, input.orderId);
      }),
  }),
});
