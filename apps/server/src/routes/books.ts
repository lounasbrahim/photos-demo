import { z } from "zod";
import { router, protectedProcedure, publicProcedure } from "../trpc/trpc";

const bookPageSchema = z.object({
  layoutId: z.string(),
  photos: z
    .array(
      z
        .object({
          photoId: z.string(),
          cropInfo: z
            .object({
              top: z.number(),
              left: z.number(),
              width: z.number(),
              height: z.number(),
              rotation: z.number().optional(),
              flipped: z.boolean().optional(),
            })
            .optional(),
          filter: z.string().optional(),
        })
        .nullable(),
    )
    .default([]),
  texts: z.array(z.string()).default([]),
  colors: z.array(z.string()).default([]),
  backgrounds: z.array(z.string()).default([]),
  coverTemplateId: z.string().nullable().default(null),
  backgroundTexture: z.string().nullable().default(null),
  fontFamily: z.string().nullable().default(null),
  fontSize: z.string().nullable().default(null),
  textColor: z.string().nullable().default(null),
  fontWeight: z.string().nullable().default(null),
  fontStyle: z.string().nullable().default(null),
  textShadow: z.string().nullable().default(null),
  textOverlayColor: z.string().nullable().default(null),
  textOverlayPadding: z.string().nullable().default(null),
  textOverlayOpacity: z.string().nullable().default(null),
  textOverlayWidth: z.string().nullable().default(null),
});

const sharedBookProcedure = publicProcedure
  .input(z.object({ token: z.string(), password: z.string().min(1).max(200).optional() }))
  .use(async ({ ctx, input, next }) => {
    await ctx.services.books.assertShareAccess(input.token, input.password);
    return next();
  });

export const booksRouter = router({
  getByOrderId: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.books.getBookByOrderId(ctx.user.id, input.orderId);
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.books.getById(ctx.user.id, input.id);
    }),

  create: protectedProcedure
    .input(
      z.object({
        orderId: z.string(),
        productId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.createBook(
        ctx.user.id,
        input.orderId,
        input.productId,
      );
    }),

  /**
   * Get or create a book for an album.
   * - If `orderId` is given, returns that book.
   * - Otherwise finds/creates a CREATING order for the album and initialises
   *   the book with default empty pages from the product template.
   * Returns { orderId, bookId }.
   */
  getOrCreate: protectedProcedure
    .input(
      z.object({
        albumId: z.string().optional(),
        orderId: z.string().optional(),
        productId: z.string().default("hardcover-21x21"),
        // Set when this book is being created for a pro's client (see
        // CreateClientProductModal → PrintBookProductPicker) — validated
        // here rather than trusted from the client, since anyone hitting
        // this consumer-facing procedure could otherwise tag an order with
        // an arbitrary clientId.
        clientId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.clientId) {
        const owns = await ctx.services.pro.verifyClientOwnership(ctx.user.id, input.clientId);
        if (!owns) throw new Error("Client not found");
      }
      return ctx.services.books.getOrCreate(
        ctx.user.id,
        input.productId,
        input.albumId,
        input.orderId,
        input.clientId,
      );
    }),

  getDraftByAlbum: protectedProcedure
    .input(z.object({ albumId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.books.getDraftByAlbum(ctx.user.id, input.albumId);
    }),

  discardDraft: protectedProcedure
    .input(z.object({ albumId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.discardDraft(ctx.user.id, input.albumId);
    }),

  updatePage: protectedProcedure
    .input(
      z.object({
        bookId: z.string(),
        pageIndex: z.number(),
        page: bookPageSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.updatePage(
        ctx.user.id,
        input.bookId,
        input.pageIndex,
        input.page,
      );
    }),

  updateAllPages: protectedProcedure
    .input(
      z.object({
        bookId: z.string(),
        frontCover: bookPageSchema,
        pages: z.array(bookPageSchema),
        backCover: bookPageSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.updateAllPages(
        ctx.user.id,
        input.bookId,
        input.frontCover,
        input.pages,
        input.backCover,
      );
    }),

  setPaperFinish: protectedProcedure
    .input(
      z.object({
        bookId: z.string(),
        paperFinish: z.enum(["matte", "glossy"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.setPaperFinish(
        ctx.user.id,
        input.bookId,
        input.paperFinish,
      );
    }),

  setProduct: protectedProcedure
    .input(
      z.object({
        bookId: z.string(),
        productId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.setProduct(
        ctx.user.id,
        input.bookId,
        input.productId,
      );
    }),

  setCuratedPhotoIds: protectedProcedure
    .input(
      z.object({
        bookId: z.string(),
        curatedPhotoIds: z.array(z.string()).nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.setCuratedPhotoIds(
        ctx.user.id,
        input.bookId,
        input.curatedPhotoIds,
      );
    }),

  addPages: protectedProcedure
    .input(
      z.object({
        bookId: z.string(),
        // The editor's "+2 pages" button only ever sends 2 at a time, but a
        // book can also be created with a page count picked up front (e.g.
        // the shop's page stepper) — that needs to add many pages in one
        // call rather than looping. The service itself still clamps against
        // the product's maxPages, so a higher cap here is safe.
        count: z.number().int().min(1).max(128).default(2),
        insertAfterIndex: z.number().int().min(0),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.addPages(
        ctx.user.id,
        input.bookId,
        input.count,
        input.insertAfterIndex,
      );
    }),

  deletePages: protectedProcedure
    .input(
      z.object({
        bookId: z.string(),
        contentIndices: z.array(z.number().int().min(0)).min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.deletePages(
        ctx.user.id,
        input.bookId,
        input.contentIndices,
      );
    }),

  // ─── Sharing ────────────────────────────────────────────────────────

  getShare: protectedProcedure
    .input(z.object({ bookId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.books.getShare(ctx.user.id, input.bookId);
    }),

  createShare: protectedProcedure
    .input(
      z.object({
        bookId: z.string(),
        expiresAt: z.coerce.date().optional(),
        permission: z.enum(["preview", "edit", "add_photos"]).default("edit"),
        canComment: z.boolean().default(true),
        password: z.string().min(1).max(200).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.createShare(
        ctx.user.id,
        input.bookId,
        input.expiresAt,
        input.permission,
        input.canComment,
        input.password,
      );
    }),

  revokeShare: protectedProcedure
    .input(z.object({ bookId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.revokeShare(ctx.user.id, input.bookId);
    }),

  getShared: publicProcedure
    .input(z.object({ token: z.string(), guestId: z.string().optional(), password: z.string().min(1).max(200).optional() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.books.getSharedBook(input.token, input.guestId, input.password);
    }),

  getSharedSignedUrl: sharedBookProcedure
    .input(
      z.object({
        photoId: z.string(),
        size: z.string().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      return ctx.services.books.getSharedSignedUrl(
        input.token,
        input.photoId,
        input.size,
      );
    }),

  // One thread per order (see OrdersService comments) — resolved here via
  // the book's own share token so a BOOK project's client can comment
  // without an account, same as the print-order share flow.
  getSharedComments: sharedBookProcedure
    .query(async ({ ctx, input }) => {
      return ctx.services.books.listSharedComments(input.token);
    }),

  createSharedComment: sharedBookProcedure
    .input(
      z.object({
        authorName: z.string().trim().min(1).max(100),
        content: z.string().trim().min(1).max(2000),
        // Book editor's PageIndex, stringified (a page number or
        // "frontCover"/"backCover") — omitted/null for a general comment.
        pageIndex: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.createSharedComment(
        input.token,
        input.authorName,
        input.content,
        input.pageIndex,
      );
    }),

  // BOOK's own Likes tab — mirrors print's own sharedGetFavoriteCounts/
  // sharedToggleFavorite/sharedGetPhotoLikers (orders.ts), just pageIndex-
  // keyed instead of photoId-keyed. Live here (not orders.ts) because,
  // unlike the pro's own authenticated session (OrdersService.
  // getPageFavoriteCounts — an orderId it already owns), a share-token
  // guest has no orderId to authenticate with at all; resolving one from
  // the book share token is exactly what assertShareBook is for.
  getSharedFavoriteCounts: sharedBookProcedure
    .query(async ({ ctx, input }) => {
      return ctx.services.books.getSharedFavoriteCounts(input.token);
    }),

  getSharedLikers: sharedBookProcedure
    .input(z.object({ pageIndex: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.services.books.getSharedLikers(input.token, input.pageIndex);
    }),

  sharedToggleFavorite: sharedBookProcedure
    .input(
      z.object({
        pageIndex: z.string(),
        guestId: z.string(),
        guestName: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.toggleSharedFavorite(input.token, input.pageIndex, input.guestId, input.guestName);
    }),

  sharedUpdateAllPages: sharedBookProcedure
    .input(
      z.object({
        bookId: z.string(),
        frontCover: bookPageSchema,
        pages: z.array(bookPageSchema),
        backCover: bookPageSchema,
        guestId: z.string().optional(),
        guestName: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const book = await ctx.services.books.updateAllPagesByShare(
        input.token,
        input.bookId,
        input.frontCover,
        input.pages,
        input.backCover,
        input.guestId,
        input.guestName,
      );
      return book;
    }),

  sharedAddPages: sharedBookProcedure
    .input(
      z.object({
        bookId: z.string(),
        count: z.number().int().min(1).max(128).default(2),
        insertAfterIndex: z.number().int().min(0),
        guestId: z.string().optional(),
        guestName: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const book = await ctx.services.books.addPagesByShare(
        input.token,
        input.bookId,
        input.count,
        input.insertAfterIndex,
        input.guestId,
        input.guestName,
      );
      return book;
    }),

  sharedDeletePages: sharedBookProcedure
    .input(
      z.object({
        bookId: z.string(),
        contentIndices: z.array(z.number().int().min(0)).min(1),
        guestId: z.string().optional(),
        guestName: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const book = await ctx.services.books.deletePagesByShare(
        input.token,
        input.bookId,
        input.contentIndices,
        input.guestId,
        input.guestName,
      );
      return book;
    }),

  sharedSetPaperFinish: sharedBookProcedure
    .input(
      z.object({
        bookId: z.string(),
        paperFinish: z.enum(["matte", "glossy"]),
        guestId: z.string().optional(),
        guestName: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const book = await ctx.services.books.setPaperFinishByShare(
        input.token,
        input.bookId,
        input.paperFinish,
        input.guestId,
        input.guestName,
      );
      return book;
    }),

  sharedSetProduct: sharedBookProcedure
    .input(
      z.object({
        bookId: z.string(),
        productId: z.string(),
        guestId: z.string().optional(),
        guestName: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const book = await ctx.services.books.setProductByShare(
        input.token,
        input.bookId,
        input.productId,
        input.guestId,
        input.guestName,
      );
      return book;
    }),

  sharedGetUploadUrl: sharedBookProcedure
    .input(
      z.object({
        filename: z.string(),
        mimeType: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.getSharedUploadUrl(
        input.token,
        input.filename,
        input.mimeType,
      );
    }),

  sharedConfirmUpload: sharedBookProcedure
    .input(z.object({ photoId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.confirmSharedUpload(input.token, input.photoId);
    }),

  sharedSetCuratedPhotoIds: sharedBookProcedure
    .input(
      z.object({
        bookId: z.string(),
        curatedPhotoIds: z.array(z.string()).nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.services.books.setCuratedPhotoIdsByShare(
        input.token,
        input.bookId,
        input.curatedPhotoIds,
      );
    }),
});
