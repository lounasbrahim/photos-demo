import { db, eq } from "@photos/db";
import { products, providerProducts } from "@photos/db/schema";

export class ProductsRepo {
  async findById(id: string) {
    return db.query.products.findFirst({ where: eq(products.id, id) });
  }

  async findAll() {
    return db.query.products.findMany({
      where: eq(products.active, true),
    });
  }

  async findProviderProducts(productId: string) {
    return db.query.providerProducts.findMany({
      where: eq(providerProducts.productId, productId),
      with: { provider: true },
    });
  }

  async findProviderProduct(providerId: string, productId: string) {
    return db.query.providerProducts.findFirst({
      where: (pp, { and, eq }) =>
        and(eq(pp.providerId, providerId), eq(pp.productId, productId)),
    });
  }
}
