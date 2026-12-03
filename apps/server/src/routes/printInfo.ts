import { z } from "zod";
import { router, protectedProcedure } from "../trpc/trpc";
import { PrintInfoRepo } from "../repositories/printInfo.repo";

const printInfoRepo = new PrintInfoRepo();

export const cropInfoSchema = z.object({
  top: z.number(),
  left: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  rotation: z.number().optional(),
  flipped: z.boolean().optional(),
  zoom: z.number().optional(),
});

export const itemSchema = z.object({
  photoId: z.string(),
  position: z.number().optional(),
  cropInfo: cropInfoSchema.optional().nullable(),
  quantity: z.number().int().min(1).optional(),
  captionText: z.string().max(200).nullable().optional(),
  layoutType: z
    .enum(["photo", "photo_border", "photo_color_border", "photo_half_color_border", "polaroid", "polaroid_border", "text"])
    .optional(),
  layoutTextVariant: z.enum(["block", "lines"]).nullable().optional(),
  layoutText: z.string().max(300).nullable().optional(),
  layoutColor: z.string().max(20).nullable().optional(),
  layoutBorderColor: z.string().max(20).nullable().optional(),
  layoutTextFont: z.string().max(30).nullable().optional(),
  // Either a TEXT_SIZES preset id ("sm"/"md"/"lg"/"xl") or a custom scale
  // factor stored as a numeric string (e.g. "1.45") — same
  // preset-id-or-numeric-string convention as the book editor's own
  // fontSize field just above (books.ts), which is a plain z.string() too.
  layoutTextSize: z.string().max(20).nullable().optional(),
  layoutTextBold: z.boolean().optional(),
  layoutTextItalic: z.boolean().optional(),
  borderWidthMm: z.number().min(0).max(10).optional(),
  filter: z.string().max(200).nullable().optional(),
});

export const printInfoRouter = router({
  /** Get the print info (selected photos + crop settings) for an order. */
  get: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(async ({ ctx, input }) => {
      await ctx.services.orders.getById(ctx.user.id, input.orderId);
      const printInfo = await printInfoRepo.findByOrderId(input.orderId);
      return printInfo ?? null;
    }),

  /** Save/replace all selected photos (+ optional crop) for an order. */
  setMany: protectedProcedure
    .input(
      z.object({
        orderId: z.string(),
        items: z.array(itemSchema),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Ownership check, CREATING-only lock, and assertLayoutAllowed all
      // live in OrdersService.setPrintItems now — the guest counterpart
      // (setPrintItemsByShare) delegates into the same method, so both
      // paths inherit this enforcement from one place instead of two
      // copies drifting apart.
      return ctx.services.orders.setPrintItems(ctx.user.id, input.orderId, input.items);
    }),
});
