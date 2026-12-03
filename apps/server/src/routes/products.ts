import { z } from "zod";
import { router, publicProcedure } from "../trpc/trpc";
import { ProductsRepo } from "../repositories/products.repo";

// Products are public (no auth needed), so we use a repo directly
// since there's no business logic beyond fetching
const productsRepo = new ProductsRepo();

export const productsRouter = router({
  list: publicProcedure.query(async () => {
    return productsRepo.findAll();
  }),

  getById: publicProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ input }) => {
      const product = await productsRepo.findById(input.id);
      if (!product) throw new Error("Product not found");
      return product;
    }),
});
