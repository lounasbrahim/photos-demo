import { z } from "zod";
import { router, protectedProcedure, publicProcedure } from "../trpc/trpc";
import { createOrderQueue } from "../jobs/queue";
import { itemSchema as printItemSchema } from "./printInfo";

const orderQueue = createOrderQueue();

const shipToSchema = z.object({
  firstname: z.string().min(1),
  lastname: z.string().min(1),
  email: z.string().email(),
  phone: z.string().min(1),
  addressLine1: z.string().min(1),
  addressLine2: z.string().optional(),
  postalCode: z.string().min(1),
  city: z.string().min(1),
  country: z.string().min(1),
});

const sharedOrderProcedure = publicProcedure
  .input(z.object({ token: z.string(), password: z.string().min(1).max(200).optional() }))
  .use(async ({ ctx, input, next }) => {
    await ctx.services.orders.assertShareAccess(input.token, input.password);
    return next();
  });

export const ordersRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    return ctx.services.orders.getByUserId(ctx.user.id);
  }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getById(ctx.user.id, input.id);
    }),

  create: protectedProcedure
    .input(
      z.object({
        albumId: z.string().optional(),
        productId: z.string().optional(),
        // Set when this order is being created for a pro's client (see
        // CreateClientProductModal → PrintUnitProductPicker) — validated
        // here rather than trusted from the client, since anyone hitting
        // this consumer-facing procedure could otherwise tag an order with
        // an arbitrary clientId. Same pattern as books.getOrCreate's own
        // clientId input.
        clientId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.clientId) {
        const owns = await ctx.services.pro.verifyClientOwnership(ctx.user.id, input.clientId);
        if (!owns) throw new Error("Client not found");
      }
      return ctx.services.orders.create(
        ctx.user.id,
        input.albumId,
        input.productId,
        input.clientId,
      );
    }),

  setProduct: protectedProcedure
    .input(z.object({ orderId: z.string(), productId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.setProductForDraft(ctx.user.id, input.orderId, input.productId);
    }),

  setPaperFinish: protectedProcedure
    .input(z.object({ orderId: z.string(), paperFinish: z.enum(["matte", "glossy"]) }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.setPaperFinish(ctx.user.id, input.orderId, input.paperFinish);
    }),

  deleteDraft: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.services.orders.deleteDraft(ctx.user.id, input.orderId);
      return { success: true };
    }),

  duplicateDraft: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.duplicateDraft(ctx.user.id, input.orderId);
    }),

  setShipTo: protectedProcedure
    .input(z.object({ orderId: z.string(), shipTo: shipToSchema }))
    .mutation(async ({ ctx, input }) => {
      await ctx.services.orders.setShipTo(
        ctx.user.id,
        input.orderId,
        input.shipTo,
      );
      return { success: true };
    }),

  confirm: protectedProcedure
    .input(
      z.object({
        orderId: z.string(),
        productId: z.string(),
        quantity: z.number().int().min(1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // 1. Validate, spend credits, choose provider
      const result = await ctx.services.orders.confirm(
        ctx.user.id,
        input.orderId,
        input.productId,
        input.quantity,
      );

      // 2. Enqueue processing job
      await orderQueue.add(
        "process",
        {
          orderId: input.orderId,
          userId: ctx.user.id,
        },
        {
          attempts: 3,
          backoff: { type: "exponential", delay: 30000 },
          priority: 1,
        },
      );

      return result;
    }),

  // ─── Sharing (unit print drafts) ────────────────────────────────────

  getShare: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getShare(ctx.user.id, input.orderId);
    }),

  createShare: protectedProcedure
    .input(
      z.object({
        orderId: z.string(),
        expiresAt: z.coerce.date().optional(),
        permission: z.enum(["preview", "add_photos", "edit"]).optional(),
        canComment: z.boolean().optional(),
        password: z.string().min(1).max(200).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.createShare(
        ctx.user.id,
        input.orderId,
        input.expiresAt,
        input.permission,
        input.canComment,
        input.password,
      );
    }),

  revokeShare: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.revokeShare(ctx.user.id, input.orderId);
    }),

  getShared: publicProcedure
    .input(z.object({ token: z.string(), guestId: z.string().optional(), password: z.string().min(1).max(200).optional() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedPrint(input.token, input.guestId, input.password);
    }),

  // "add_photos"/"edit" tier only — assertOrderShare's own rank check
  // rejects a "preview" link. Guest-editing counterpart of printInfo.setMany,
  // see OrdersService.setPrintItemsByShare's own doc comment.
  sharedSetPrintItems: sharedOrderProcedure
    .input(
      z.object({
        orderId: z.string(),
        items: z.array(printItemSchema),
        guestId: z.string().optional(),
        guestName: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.setPrintItemsByShare(
        input.token,
        input.orderId,
        input.items,
        input.guestId,
        input.guestName,
      );
    }),

  // Any tier — same role as books.ts's own getSharedSignedUrl, used by
  // guest-facing photo cells for a photoId that isn't in getSharedPrint's
  // own bundled response yet (freshly uploaded via sharedGetUploadUrl/
  // sharedConfirmUpload below; upload provenance is persisted immediately,
  // while order-item membership is still persisted only on Save).
  getSharedSignedUrl: sharedOrderProcedure
    .input(z.object({ photoId: z.string(), size: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedSignedUrl(input.token, input.photoId, input.size);
    }),

  // "add_photos"/"edit" tier only. Mirrors books.ts's own sharedGetUploadUrl/
  // sharedConfirmUpload — see OrdersService.getSharedUploadUrl's own doc.
  sharedGetUploadUrl: sharedOrderProcedure
    .input(z.object({ filename: z.string(), mimeType: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedUploadUrl(input.token, input.filename, input.mimeType);
    }),

  sharedConfirmUpload: sharedOrderProcedure
    .input(z.object({ photoId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.confirmSharedUpload(input.token, input.photoId);
    }),

  // ─── Per-photo feedback (shared print order) ─────────────────────────
  // Favorites (sharedToggleFavorite/sharedGetPhotoLikers) stay keyed by
  // printInfoItemId (one specific print card) — same shape as albums.ts's
  // own equivalents, see orderPhotoFeedback.ts's own doc comment for why.
  // Comments (sharedGetPhotoComments/sharedCreatePhotoComment) are keyed by
  // photoId instead and write into the same orderComments table the pro's
  // own getComments/createComment use (pageIndex = photoId) — see
  // OrdersService.getSharedPhotoComments's own doc comment for why these
  // two need different keys.

  sharedToggleFavorite: sharedOrderProcedure
    .input(
      z.object({
        printInfoItemId: z.string(),
        guestId: z.string().min(1),
        guestName: z.string().trim().min(1).max(100).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.toggleSharedFavorite(
        input.token,
        input.printInfoItemId,
        input.guestId,
        input.guestName,
      );
    }),

  // Order-wide counterparts of the two above — PrintUnitEditorPage.tsx
  // reuses the exact same multi-target PrintCommentsView for "add_photos"/
  // "edit" guests as the pro sees, unlike the read-only "preview" tier's
  // own single-photo SharedPrintPage flow, which fetches per-photo via
  // sharedGetPhotoComments instead.
  sharedGetComments: sharedOrderProcedure
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedComments(input.token);
    }),

  sharedGetFavoriteCounts: sharedOrderProcedure
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedFavoriteCounts(input.token);
    }),

  sharedGetPhotoComments: sharedOrderProcedure
    .input(z.object({ photoId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedPhotoComments(input.token, input.photoId);
    }),

  sharedGetPhotoLikers: sharedOrderProcedure
    .input(z.object({ printInfoItemId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedPhotoLikers(input.token, input.printInfoItemId);
    }),

  sharedCreatePhotoComment: sharedOrderProcedure
    .input(
      z.object({
        photoId: z.string(),
        authorName: z.string().trim().min(1).max(100),
        content: z.string().trim().min(1).max(2000),
        guestId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.createSharedPhotoComment(
        input.token,
        input.photoId,
        input.authorName,
        input.content,
        input.guestId,
      );
    }),

  // photoId-keyed counterparts of sharedToggleFavorite/sharedGetPhotoLikers
  // above — see toggleSharedFavoriteByPhoto's own doc comment for why
  // PrintCommentsView needs these instead.
  sharedToggleFavoriteByPhoto: sharedOrderProcedure
    .input(
      z.object({
        photoId: z.string(),
        guestId: z.string().min(1),
        guestName: z.string().trim().min(1).max(100).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.toggleSharedFavoriteByPhoto(
        input.token,
        input.photoId,
        input.guestId,
        input.guestName,
      );
    }),

  sharedGetFavoriteLikersByPhoto: sharedOrderProcedure
    .input(z.object({ photoId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedFavoriteLikersByPhoto(input.token, input.photoId);
    }),

  // ─── Comments ───────────────────────────────────────────────────────
  // One thread per order/project. Pro side is authenticated; the client
  // side writes through the share token instead (no account needed) — via
  // this order-share token for print orders, or via books.getSharedComments/
  // createSharedComment (book-share token) for BOOK projects.

  getComments: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.listComments(ctx.user.id, input.orderId);
    }),

  getCommentCount: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getCommentCount(ctx.user.id, input.orderId);
    }),

  // Powers the pro's own PrintCommentsPanel — a like count next to each
  // print's own comment thread, sourced from the same guest favorites
  // guests leave on the shared print page (sharedToggleFavorite above).
  getFavoriteCounts: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getFavoriteCounts(ctx.user.id, input.orderId);
    }),

  // The pro's own like toggle + likers list for one print — same
  // orderPhotoFavorites table sharedToggleFavorite/sharedGetPhotoLikers
  // above write/read, just authenticated and keyed by photoId (see
  // OrdersService.toggleFavoriteAsPro's own doc comment).
  toggleFavorite: protectedProcedure
    .input(z.object({ orderId: z.string(), photoId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const profile = await ctx.services.pro.getProfile(ctx.user.id);
      const proName = profile?.proName || ctx.user.name || "Pro";
      return ctx.services.orders.toggleFavoriteAsPro(ctx.user.id, input.orderId, input.photoId, proName);
    }),

  getFavoriteLikers: protectedProcedure
    .input(z.object({ orderId: z.string(), photoId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getFavoriteLikersAsPro(ctx.user.id, input.orderId, input.photoId);
    }),

  // BOOK's own counterpart of the three routes just above — pageIndex-keyed
  // instead of photoId-keyed (see OrdersService.getPageFavoriteCounts' own
  // doc comment for why these live here, not in books.ts).
  getPageFavoriteCounts: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getPageFavoriteCounts(ctx.user.id, input.orderId);
    }),

  togglePageFavorite: protectedProcedure
    .input(z.object({ orderId: z.string(), pageIndex: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const profile = await ctx.services.pro.getProfile(ctx.user.id);
      const proName = profile?.proName || ctx.user.name || "Pro";
      return ctx.services.orders.togglePageFavoriteAsPro(ctx.user.id, input.orderId, input.pageIndex, proName);
    }),

  getPageFavoriteLikers: protectedProcedure
    .input(z.object({ orderId: z.string(), pageIndex: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getPageLikersAsPro(ctx.user.id, input.orderId, input.pageIndex);
    }),

  // Pro-facing activity feed (ProProjectsPage's own Activity menu item,
  // via ProjectActivityModal) — every guest comment/like/etc. across one
  // order, newest first. See OrdersService.getActivity's own doc comment.
  getActivity: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getActivity(ctx.user.id, input.orderId);
    }),

  // Badge for the same button — PrintUnitEditorPage's own header/more-
  // options Activity entry. See OrdersService.getActivityCount's own doc
  // comment.
  getActivityCount: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getActivityCount(ctx.user.id, input.orderId);
    }),

  // Cross-project counterpart, powering ProDashboardHome's own "Client
  // activity" feed. See OrdersService.getRecentActivity's own doc comment.
  getRecentActivity: protectedProcedure
    // Default (20) stays small for ProDashboardHome's own feed preview;
    // ProActivityPage's own "See all" list passes a much higher explicit
    // limit instead of paginating — a pro's guest-activity history is
    // small enough in practice that a single generously-capped fetch is
    // simpler than real cursor pagination for now.
    .input(z.object({ limit: z.number().int().positive().max(500).optional() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getRecentActivity(ctx.user.id, input.limit);
    }),

  createComment: protectedProcedure
    .input(
      z.object({
        orderId: z.string(),
        content: z.string().trim().min(1).max(2000),
        // Book editor's PageIndex, stringified (a page number or
        // "frontCover"/"backCover") — omitted/null for a general comment.
        pageIndex: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const profile = await ctx.services.pro.getProfile(ctx.user.id);
      const authorName = profile?.proName || ctx.user.name || "Pro";
      return ctx.services.orders.createComment(
        ctx.user.id,
        input.orderId,
        authorName,
        input.content,
        input.pageIndex,
      );
    }),

  getSharedComments: sharedOrderProcedure
    .query(async ({ ctx, input }) => {
      return ctx.services.orders.getSharedOrderComments(input.token);
    }),

  createSharedComment: sharedOrderProcedure
    .input(
      z.object({
        authorName: z.string().trim().min(1).max(100),
        content: z.string().trim().min(1).max(2000),
        pageIndex: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.orders.createSharedOrderComment(
        input.token,
        input.authorName,
        input.content,
        input.pageIndex,
      );
    }),
});
