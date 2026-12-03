import { PhotosService } from "./photos.service";
import { AlbumsService } from "./albums.service";
import { BooksService } from "./books.service";
import { OrdersService } from "./orders.service";
import { CreditsService } from "./credits.service";
import { SourcesService } from "./sources.service";
import { ProService } from "./pro.service";
import { AdminService } from "./admin.service";

import { PhotosRepo } from "../repositories/photos.repo";
import { AlbumsRepo } from "../repositories/albums.repo";
import { BooksRepo } from "../repositories/books.repo";
import { OrdersRepo } from "../repositories/orders.repo";
import { ProductsRepo } from "../repositories/products.repo";
import { CreditsRepo } from "../repositories/credits.repo";
import { PrintInfoRepo } from "../repositories/printInfo.repo";
import { SourcesRepo } from "../repositories/sources.repo";
import { UsersRepo } from "../repositories/users.repo";
import { ClientsRepo } from "../repositories/clients.repo";

import type { StorageService } from "../storage/storage";
import type { ProviderRegistry } from "../providers/registry";

export type Services = {
  photos: PhotosService;
  albums: AlbumsService;
  books: BooksService;
  orders: OrdersService;
  credits: CreditsService;
  sources: SourcesService;
  pro: ProService;
  admin: AdminService;
};

export function createServices(
  storage: StorageService,
  providerRegistry: ProviderRegistry,
): Services {
  // Repositories
  const photosRepo = new PhotosRepo();
  const albumsRepo = new AlbumsRepo();
  const booksRepo = new BooksRepo();
  const ordersRepo = new OrdersRepo();
  const productsRepo = new ProductsRepo();
  const creditsRepo = new CreditsRepo();
  const printInfoRepo = new PrintInfoRepo();
  const sourcesRepo = new SourcesRepo();
  const usersRepo = new UsersRepo();
  const clientsRepo = new ClientsRepo();

  // Services
  const photos = new PhotosService(photosRepo, storage, albumsRepo, ordersRepo);
  const albums = new AlbumsService(albumsRepo, ordersRepo, photos, usersRepo);
  const books = new BooksService(
    booksRepo,
    productsRepo,
    ordersRepo,
    photosRepo,
    photos,
    usersRepo,
  );
  const orders = new OrdersService(
    ordersRepo,
    productsRepo,
    creditsRepo,
    booksRepo,
    printInfoRepo,
    providerRegistry,
    storage,
    photos,
    usersRepo,
  );
  const credits = new CreditsService(creditsRepo);
  const sources = new SourcesService(sourcesRepo);
  const pro = new ProService(
    usersRepo,
    clientsRepo,
    productsRepo,
    ordersRepo,
    booksRepo,
    albums,
    books,
    orders,
  );
  const admin = new AdminService(usersRepo, creditsRepo, ordersRepo, productsRepo, storage);

  return { photos, albums, books, orders, credits, sources, pro, admin };
}
