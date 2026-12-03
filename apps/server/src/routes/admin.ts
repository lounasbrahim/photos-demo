import { z } from "zod";
import { router, adminProcedure } from "../trpc/trpc";
import { invalidateSessionCache } from "../trpc/context";
import { USER_ROLES, ACCOUNT_STATUSES } from "@photos/shared";

const pagination = {
  search: z.string().optional(),
  limit: z.number().int().min(1).max(100).default(25),
  offset: z.number().int().min(0).default(0),
};

const orderStatusSchema = z.enum([
  "CREATING",
  "CONFIRMED",
  "PROCESSING",
  "COPYING_FILES",
  "CROPPING",
  "GENERATING_PDF",
  "UPLOADING",
  "SUBMITTED",
  "PRINTING",
  "SHIPPED",
  "DELIVERED",
  "FAILED",
  "CANCELLED",
]);

export const adminRouter = router({
  me: adminProcedure.query(({ ctx }) => ctx.user),

  dashboard: adminProcedure.query(({ ctx }) => {
    return ctx.services.admin.getDashboard();
  }),

  users: router({
    list: adminProcedure
      .input(
        z.object({
          ...pagination,
          role: z.enum(USER_ROLES).optional(),
          accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
        }),
      )
      .query(({ ctx, input }) => ctx.services.admin.listUsers(input)),

    getById: adminProcedure
      .input(z.object({ id: z.string() }))
      .query(({ ctx, input }) => ctx.services.admin.getUser(input.id)),

    updateRole: adminProcedure
      .input(
        z.object({
          id: z.string(),
          role: z.enum(USER_ROLES),
          proName: z.string().trim().max(200).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const user = await ctx.services.admin.updateUserRole(
          ctx.user.id,
          input.id,
          input.role,
          input.proName,
        );
        invalidateSessionCache();
        return user;
      }),

    setCredits: adminProcedure
      .input(
        z.object({
          id: z.string(),
          printCredits: z.number().int().min(0).optional(),
          bookCredits: z.number().int().min(0).optional(),
          initialPrintCredits: z.number().int().min(0).optional(),
          initialBookCredits: z.number().int().min(0).optional(),
        }),
      )
      .mutation(({ ctx, input }) => {
        const { id, ...data } = input;
        return ctx.services.admin.setUserCredits(ctx.user.id, id, data);
      }),

    renewCredits: adminProcedure
      .input(z.object({ id: z.string() }))
      .mutation(({ ctx, input }) =>
        ctx.services.admin.renewUserCredits(ctx.user.id, input.id),
      ),

    setStatus: adminProcedure
      .input(
        z.object({
          id: z.string(),
          status: z.enum(ACCOUNT_STATUSES),
          reason: z.string().trim().max(500).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const user = await ctx.services.admin.setAccountStatus(
          ctx.user.id,
          input.id,
          input.status,
          input.reason,
        );
        invalidateSessionCache();
        return user;
      }),

    setNotes: adminProcedure
      .input(z.object({ id: z.string(), notes: z.string().max(4000) }))
      .mutation(({ ctx, input }) =>
        ctx.services.admin.setAdminNotes(ctx.user.id, input.id, input.notes),
      ),

    setSharesFrozen: adminProcedure
      .input(z.object({ id: z.string(), frozen: z.boolean() }))
      .mutation(({ ctx, input }) =>
        ctx.services.admin.setSharesFrozen(ctx.user.id, input.id, input.frozen),
      ),

    setEmailVerified: adminProcedure
      .input(z.object({ id: z.string(), verified: z.boolean() }))
      .mutation(({ ctx, input }) =>
        ctx.services.admin.setEmailVerified(ctx.user.id, input.id, input.verified),
      ),

    revokeSessions: adminProcedure
      .input(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const result = await ctx.services.admin.revokeSessions(ctx.user.id, input.id);
        invalidateSessionCache();
        return result;
      }),

    revokeSession: adminProcedure
      .input(z.object({ id: z.string(), sessionId: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const result = await ctx.services.admin.revokeSession(ctx.user.id, input.id, input.sessionId);
        invalidateSessionCache();
        return result;
      }),

    revokeAllShares: adminProcedure
      .input(z.object({ id: z.string() }))
      .mutation(({ ctx, input }) =>
        ctx.services.admin.revokeAllShares(ctx.user.id, input.id),
      ),
  }),

  orders: router({
    list: adminProcedure
      .input(
        z.object({
          ...pagination,
          status: orderStatusSchema.optional(),
          productType: z.enum(["BOOK", "PHOTO_PRINT"]).optional(),
        }),
      )
      .query(({ ctx, input }) => ctx.services.admin.listOrders(input)),

    getById: adminProcedure
      .input(z.object({ id: z.string() }))
      .query(({ ctx, input }) => ctx.services.admin.getOrder(input.id)),

    updateStatus: adminProcedure
      .input(
        z.object({
          id: z.string(),
          status: orderStatusSchema,
          note: z.string().max(500).optional(),
        }),
      )
      .mutation(({ ctx, input }) =>
        ctx.services.admin.updateOrderStatus(input.id, input.status, input.note),
      ),

    cancel: adminProcedure
      .input(z.object({ id: z.string(), refund: z.boolean().optional() }))
      .mutation(({ ctx, input }) =>
        ctx.services.admin.cancelOrder(ctx.user.id, input.id, input.refund),
      ),

    retry: adminProcedure
      .input(z.object({ id: z.string() }))
      .mutation(({ ctx, input }) => ctx.services.admin.retryOrder(input.id)),
  }),

  partials: router({
    list: adminProcedure
      .input(z.object(pagination))
      .query(({ ctx, input }) => ctx.services.admin.listPartials(input)),
  }),

  products: router({
    list: adminProcedure.query(({ ctx }) => ctx.services.admin.listProducts()),

    update: adminProcedure
      .input(
        z.object({
          id: z.string(),
          name: z.string().trim().min(1).max(200).optional(),
          description: z.string().max(2000).nullable().optional(),
          baseCost: z.number().int().min(0).optional(),
          active: z.boolean().optional(),
          catalog: z
            .object({
              shortName: z.string().max(80).optional(),
              sizeLabel: z.string().max(80).optional(),
              priceDA: z.number().int().min(0).optional(),
              binding: z.string().max(80).optional(),
              badge: z.string().max(80).optional(),
              aspectRatio: z.string().max(40).optional(),
            })
            .optional(),
        }),
      )
      .mutation(({ ctx, input }) => {
        const { id, ...data } = input;
        return ctx.services.admin.updateProduct(id, data);
      }),
  }),

  providers: router({
    list: adminProcedure.query(({ ctx }) => ctx.services.admin.listProviders()),

    update: adminProcedure
      .input(
        z.object({
          id: z.string(),
          name: z.string().trim().min(1).max(200).optional(),
          active: z.boolean().optional(),
          config: z.record(z.unknown()).optional(),
        }),
      )
      .mutation(({ ctx, input }) => {
        const { id, ...data } = input;
        return ctx.services.admin.updateProvider(id, {
          ...data,
          config: data.config as Record<string, unknown> | undefined,
        });
      }),

    upsertProduct: adminProcedure
      .input(
        z.object({
          providerId: z.string(),
          productId: z.string(),
          providerSku: z.string().max(200).nullable().optional(),
          active: z.boolean().optional(),
        }),
      )
      .mutation(({ ctx, input }) => ctx.services.admin.upsertProviderProduct(input)),
  }),

  albums: router({
    list: adminProcedure
      .input(z.object(pagination))
      .query(({ ctx, input }) => ctx.services.admin.listAlbums(input)),

    getById: adminProcedure
      .input(z.object({ id: z.string() }))
      .query(({ ctx, input }) => ctx.services.admin.getAlbum(input.id)),

    revokeShare: adminProcedure
      .input(z.object({ shareId: z.string() }))
      .mutation(({ ctx, input }) =>
        ctx.services.admin.revokeAlbumShare(ctx.user.id, input.shareId),
      ),
  }),

  shares: router({
    list: adminProcedure
      .input(z.object({
        ...pagination,
        kind: z.enum(["album", "book", "order"]).optional(),
      }))
      .query(({ ctx, input }) => ctx.services.admin.listShares(input)),
    renew: adminProcedure
      .input(z.object({ kind: z.enum(["album", "book", "order"]), shareId: z.string(), days: z.number().int().min(1).max(365) }))
      .mutation(({ ctx, input }) => ctx.services.admin.renewShare(ctx.user.id, input.kind, input.shareId, input.days)),
    revoke: adminProcedure
      .input(z.object({ kind: z.enum(["album", "book", "order"]), shareId: z.string() }))
      .mutation(({ ctx, input }) => ctx.services.admin.revokeShare(ctx.user.id, input.kind, input.shareId)),
  }),

  feedback: router({
    delete: adminProcedure
      .input(z.object({
        kind: z.enum(["order_comment", "order_like", "album_comment", "album_like", "print_comment", "print_like"]),
        id: z.string(),
      }))
      .mutation(({ ctx, input }) => ctx.services.admin.deleteFeedback(ctx.user.id, input.kind, input.id)),
  }),

  audit: router({
    list: adminProcedure
      .input(z.object(pagination))
      .query(({ ctx, input }) => ctx.services.admin.listAudit(input)),
  }),

  system: router({
    health: adminProcedure.query(({ ctx }) => ctx.services.admin.getSystemHealth()),

    queues: adminProcedure.query(({ ctx }) => ctx.services.admin.getQueueStats()),

    failedJobs: adminProcedure
      .input(z.object({ limit: z.number().int().min(1).max(100).default(50) }).optional())
      .query(({ ctx, input }) => ctx.services.admin.listFailedJobs(input?.limit)),

    retryJob: adminProcedure
      .input(
        z.object({
          queue: z.enum(["orders", "previews", "cleanup"]),
          jobId: z.string(),
        }),
      )
      .mutation(({ ctx, input }) =>
        ctx.services.admin.retryFailedJob(input.queue, input.jobId),
      ),
  }),
});
