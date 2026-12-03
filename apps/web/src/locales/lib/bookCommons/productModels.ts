import { BookModel } from "./BookModel";
import {
  hardcover21x21,
  hardcover21x21Prodigi,
  hardcover21x27,
  softcover21x21,
  softcover21x27,
} from "./product";

/** Map from product id → BookModel instance. Mirrors v1's productModels. */
export const productModels: Record<string, BookModel> = {
  "2": new BookModel(hardcover21x21),
  "4": new BookModel(hardcover21x21Prodigi),
  "hardcover-21x21": new BookModel(hardcover21x21),
  "hardcover-21x27": new BookModel(hardcover21x27),
  "softcover-21x21": new BookModel(softcover21x21),
  "softcover-21x27": new BookModel(softcover21x27),
};
