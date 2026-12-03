import { router } from "./trpc";
import { photosRouter } from "../routes/photos";
import { albumsRouter } from "../routes/albums";
import { booksRouter } from "../routes/books";
import { ordersRouter } from "../routes/orders";
import { productsRouter } from "../routes/products";
import { creditsRouter } from "../routes/credits";
import { sourcesRouter } from "../routes/sources";
import { printInfoRouter } from "../routes/printInfo";
import { proRouter } from "../routes/pro";
import { adminRouter } from "../routes/admin";

export const appRouter = router({
  photos: photosRouter,
  albums: albumsRouter,
  books: booksRouter,
  orders: ordersRouter,
  products: productsRouter,
  credits: creditsRouter,
  sources: sourcesRouter,
  printInfo: printInfoRouter,
  pro: proRouter,
  admin: adminRouter,
});

export type AppRouter = typeof appRouter;
