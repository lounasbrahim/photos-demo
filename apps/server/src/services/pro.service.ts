import {
  PRO_CREATABLE_PRODUCTS,
  isProCreatableProductType,
  type ProProductType,
} from "@photos/shared";
import type { UsersRepo } from "../repositories/users.repo";
import type { ClientsRepo } from "../repositories/clients.repo";
import type { ProductsRepo } from "../repositories/products.repo";
import type { OrdersRepo } from "../repositories/orders.repo";
import type { BooksRepo } from "../repositories/books.repo";
import type { AlbumsService } from "./albums.service";
import type { BooksService } from "./books.service";
import type { OrdersService } from "./orders.service";
import { makeUniqueTitle } from "../lib/uniqueTitle";

/** Matches "<base title> copy <n>" — used to find the next free copy number
 * among a client's sibling projects, and to avoid nesting suffixes when
 * duplicating an already-duplicated project ("X copy 1" copy 1" is wrong;
 * "X copy 2" is right). */
const COPY_SUFFIX_RE = /^(.*) copy (\d+)$/;

export type ProProjectResult = {
  orderId: string;
  albumId: string;
  clientId: string;
  productType: ProProductType;
  bookId?: string;
};

export class ProService {
  constructor(
    private usersRepo: UsersRepo,
    private clientsRepo: ClientsRepo,
    private productsRepo: ProductsRepo,
    private ordersRepo: OrdersRepo,
    private booksRepo: BooksRepo,
    private albumsService: AlbumsService,
    private booksService: BooksService,
    private ordersService: OrdersService,
  ) {}

  async getProfile(userId: string) {
    const user = await this.usersRepo.findById(userId);
    if (!user) throw new Error("User not found");
    return { role: user.role, proName: user.proName ?? null };
  }

  async upgradeToPro(userId: string, proName: string) {
    const user = await this.usersRepo.findById(userId);
    if (!user) throw new Error("User not found");
    const trimmed = proName.trim();
    if (!trimmed) throw new Error("Studio name is required");
    if (user.role === "pro") {
      if (!user.proName) {
        return this.usersRepo.updateProName(userId, trimmed);
      }
      return user;
    }
    return this.usersRepo.updateRole(userId, "pro", trimmed);
  }

  async updateProName(userId: string, proName: string) {
    const user = await this.usersRepo.findById(userId);
    if (!user) throw new Error("User not found");
    if (user.role !== "pro") throw new Error("Pro account required");
    const trimmed = proName.trim();
    if (!trimmed) throw new Error("Studio name is required");
    return this.usersRepo.updateProName(userId, trimmed);
  }

  async listClients(proUserId: string) {
    const clients = await this.clientsRepo.findByProUserId(proUserId);
    const projectCounts = await this.ordersRepo.countByClientIds(
      proUserId,
      clients.map((client) => client.id),
    );

    return clients.map((client) => ({
      ...client,
      projectCount: projectCounts.get(client.id) ?? 0,
    }));
  }

  async createClient(
    proUserId: string,
    data: { name: string; email?: string; phone?: string; notes?: string },
  ) {
    return this.clientsRepo.create({ proUserId, ...data });
  }

  async getClient(proUserId: string, clientId: string) {
    const client = await this.clientsRepo.findByIdForPro(proUserId, clientId);
    if (!client) throw new Error("Client not found");
    const projectCount = await this.ordersRepo.countByClientId(proUserId, clientId);
    return { ...client, projectCount };
  }

  async updateClient(
    proUserId: string,
    clientId: string,
    data: { name?: string; email?: string; phone?: string; notes?: string },
  ) {
    const updated = await this.clientsRepo.update(proUserId, clientId, data);
    if (!updated) throw new Error("Client not found");
    return updated;
  }

  async deleteClient(proUserId: string, clientId: string) {
    const client = await this.clientsRepo.findByIdForPro(proUserId, clientId);
    if (!client) throw new Error("Client not found");

    const projectCount = await this.ordersRepo.countByClientId(proUserId, clientId);
    if (projectCount > 0) {
      throw new Error(
        "Cannot delete a client with linked projects. Delete or complete their projects first.",
      );
    }

    const deleted = await this.clientsRepo.delete(proUserId, clientId);
    if (!deleted) throw new Error("Client not found");
    return deleted;
  }

  getCreatableProducts() {
    return PRO_CREATABLE_PRODUCTS;
  }

  /**
   * A client project's share link lives in different places depending on
   * product type: PHOTO_PRINT shares straight off the order (orderShares,
   * already joined by the repo query), BOOK shares off the *book* row
   * instead (bookShares, keyed by book id) — there's no orders→books
   * relation to join that in one query, so it's merged here from two
   * batched lookups instead of N+1 per-project queries.
   */
  async listProjects(proUserId: string) {
    const projects = await this.ordersRepo.findClientProjectsByUserId(proUserId);
    const now = new Date();

    const bookOrderIds = projects
      .filter((p) => p.product?.type === "BOOK")
      .map((p) => p.id);
    const books = await this.booksRepo.findByOrderIds(bookOrderIds);
    const bookIdByOrderId = new Map(books.map((b) => [b.orderId, b.id]));
    const bookSharesByBookId = await this.booksRepo.findSharesByBookIds(
      books.map((b) => b.id),
    );

    // Powers ProProjectsPage's "View album" photo-count badge — one grouped
    // query for every project's album at once (AlbumsService.
    // getPhotoCountsByAlbumIds), not N round trips.
    const albumIds = projects
      .map((p) => p.albumId)
      .filter((id): id is string => id != null);
    const photoCountsByAlbumId = await this.albumsService.getPhotoCountsByAlbumIds(albumIds);

    // Same idea for the "Comments" button's badge — order_comments only.
    // photo_comments (feedback left on one of the album's photos during
    // proofing) is a separate thread the "Comments" button doesn't open
    // (ProjectCommentsModal queries orders.getComments, order_comments
    // specifically) — counting both here once made the badge show a number
    // that didn't match what the modal actually displayed.
    const commentCountsByOrderId = await this.ordersRepo.getCommentCountsByOrderIds(
      projects.map((p) => p.id),
    );

    // Same idea again for the "Activity" menu item's own badge (PHOTO_PRINT
    // projects only, see ProProjectsPage's own hideActivityItem) — one
    // grouped query across every project's guest comments/likes/edits/etc.
    // instead of a round trip per project.
    const activityCountsByOrderId = await this.ordersRepo.getActivityCountsByOrderIds(
      projects.map((p) => p.id),
      proUserId,
    );

    return projects.map((project) => {
      const photoCount = project.albumId
        ? photoCountsByAlbumId.get(project.albumId) ?? 0
        : 0;
      const commentCount = commentCountsByOrderId.get(project.id) ?? 0;
      const activityCount = activityCountsByOrderId.get(project.id) ?? 0;
      if (project.product?.type === "BOOK") {
        const bookId = bookIdByOrderId.get(project.id) ?? null;
        const share = bookId ? bookSharesByBookId.get(bookId) ?? null : null;
        return { ...project, bookId, share, photoCount, commentCount, activityCount };
      }
      const orderShare = project.shares.find(
        (s) => !s.expiresAt || s.expiresAt >= now,
      );
      return {
        ...project,
        bookId: null,
        share: orderShare ?? null,
        photoCount,
        commentCount,
        activityCount,
      };
    });
  }

  /**
   * Creates a draft client project (book, unit prints, or future product types).
   * Each project gets a dedicated album for the client's photos.
   */
  async createProjectForClient(
    proUserId: string,
    clientId: string,
    productId: string,
  ): Promise<ProProjectResult> {
    const client = await this.clientsRepo.findByIdForPro(proUserId, clientId);
    if (!client) throw new Error("Client not found");

    const registryEntry = PRO_CREATABLE_PRODUCTS.find(
      (p) => p.productId === productId && p.implemented,
    );
    if (!registryEntry) throw new Error("Product not available for client projects");

    const product = await this.productsRepo.findById(productId);
    if (!product?.active) throw new Error("Product not found");
    if (product.type !== registryEntry.type) throw new Error("Product type mismatch");
    if (!isProCreatableProductType(product.type)) {
      throw new Error("Product type not supported for pro client orders");
    }

    // Deduped separately from the album's own title (AlbumsService.create
    // already dedupes that against the pro's other album names) — two
    // clients with the same name buying the same product would otherwise
    // generate two identically-named projects, confusing to tell apart in
    // the list.
    const existingProjectTitles = await this.ordersRepo.findClientProjectTitlesByUserId(proUserId);
    const projectTitle = makeUniqueTitle(
      `${client.name} — ${product.name}`,
      existingProjectTitles,
    );

    const album = await this.albumsService.create(proUserId, projectTitle);

    switch (product.type) {
      case "BOOK": {
        const { orderId, bookId } = await this.booksService.getOrCreate(
          proUserId,
          productId,
          album.id,
          undefined,
          clientId,
          projectTitle,
        );
        return { orderId, bookId, albumId: album.id, clientId, productType: "BOOK" };
      }
      case "PHOTO_PRINT": {
        const order = await this.ordersRepo.create({
          userId: proUserId,
          albumId: album.id,
          productId,
          clientId,
          title: projectTitle,
        });
        return {
          orderId: order.id,
          albumId: album.id,
          clientId,
          productType: "PHOTO_PRINT",
        };
      }
      default:
        throw new Error("Product type not supported for pro client orders");
    }
  }

  /**
   * Creates just the client's album, with no order/book yet — lets the
   * BOOK/PHOTO_PRINT flows send the pro through the same format/cover-type
   * picker the consumer flow uses (which creates the order+book/print
   * itself once a product is actually chosen) instead of pre-binding a
   * hardcoded product.
   */
  async createClientAlbum(proUserId: string, clientId: string) {
    const client = await this.clientsRepo.findByIdForPro(proUserId, clientId);
    if (!client) throw new Error("Client not found");

    const album = await this.albumsService.create(proUserId, client.name);
    return { albumId: album.id, clientId };
  }

  /**
   * Creates the client's album AND a draft print order together — unlike
   * createClientAlbum (BOOK-only), which leaves the order for its own
   * product picker to create. A PHOTO_PRINT project needs to show up in
   * the pro's project list right away, even before a format is chosen:
   * CreateClientProductModal's own next-step chooser lets the pro stop at
   * "Upload photos myself"/"Send a link" without ever visiting the format
   * picker, and an album with no order at all wouldn't show up there (see
   * findClientProjectsByUserId's own isNotNull(orders.clientId) filter).
   * The order's productId stays null until PrintUnitProductPicker sets one
   * (via OrdersService.setProductForDraft) — ProProjectsPage's own listing
   * treats a client project with no product as a still-pending print draft
   * and routes it back to that picker instead of a format-less editor.
   */
  async createClientPrintDraft(proUserId: string, clientId: string) {
    const client = await this.clientsRepo.findByIdForPro(proUserId, clientId);
    if (!client) throw new Error("Client not found");

    const album = await this.albumsService.create(proUserId, client.name);
    const order = await this.ordersRepo.create({
      userId: proUserId,
      albumId: album.id,
      clientId,
    });
    return { albumId: album.id, orderId: order.id };
  }

  /** Confirms `clientId` belongs to `proUserId` — used to validate a client
   * association before tagging an order with it outside the usual
   * createProjectForClient path (see books.getOrCreate's clientId input). */
  async verifyClientOwnership(proUserId: string, clientId: string): Promise<boolean> {
    const client = await this.clientsRepo.findByIdForPro(proUserId, clientId);
    return !!client;
  }

  async renameProject(proUserId: string, orderId: string, title: string) {
    const project = await this.ordersRepo.findClientProjectById(proUserId, orderId);
    if (!project) throw new Error("Project not found");
    // Excludes this project's own current title from the collision check —
    // otherwise saving a rename back to the same name it already has would
    // get needlessly suffixed against itself.
    const existingTitles = await this.ordersRepo.findClientProjectTitlesByUserId(
      proUserId,
      orderId,
    );
    return this.ordersRepo.updateTitle(orderId, makeUniqueTitle(title.trim(), existingTitles));
  }

  async deleteProject(proUserId: string, orderId: string) {
    const project = await this.ordersRepo.findClientProjectById(proUserId, orderId);
    if (!project) throw new Error("Project not found");
    if (project.status !== "CREATING") {
      throw new Error("Only draft projects can be deleted");
    }
    // A client project owns its album 1:1 (see createProjectForClient) —
    // deleting the project also fully deletes that album and every photo
    // in it, rather than leaving it orphaned with no project pointing at it.
    if (project.albumId) {
      await this.albumsService.deleteWithPhotos(proUserId, project.albumId);
    }
    await this.ordersRepo.delete(orderId);
    return { success: true };
  }

  /**
   * Duplicates a client project the same way "/drafts" duplicates a draft
   * (same book pages / print selection copied over, via
   * OrdersService.duplicateDraft), but additionally names the copy
   * "<original> copy <n>" — drafts don't need this since two identical
   * "Nouveau livre" drafts aren't confusing, but client projects are
   * distinguished by name, so an unlabeled duplicate would be
   * indistinguishable from the original in the list.
   */
  async duplicateProject(proUserId: string, orderId: string) {
    const project = await this.ordersRepo.findClientProjectById(proUserId, orderId);
    if (!project) throw new Error("Project not found");

    const duplicated = await this.ordersService.duplicateDraft(proUserId, orderId);

    const originalTitle =
      project.title?.trim() ||
      (project.client && project.product
        ? `${project.client.name} — ${project.product.name}`
        : project.product?.name) ||
      "Client project";

    const baseMatch = originalTitle.match(COPY_SUFFIX_RE);
    const baseTitle = baseMatch ? baseMatch[1] : originalTitle;

    const siblings = await this.ordersRepo.findClientProjectsByUserId(proUserId);
    const usedCopyNumbers = new Set<number>();
    for (const sibling of siblings) {
      const siblingTitle = sibling.title?.trim();
      if (!siblingTitle) continue;
      const match = siblingTitle.match(COPY_SUFFIX_RE);
      if (match && match[1] === baseTitle) usedCopyNumbers.add(parseInt(match[2], 10));
    }
    let copyNumber = 1;
    while (usedCopyNumbers.has(copyNumber)) copyNumber++;

    await this.ordersRepo.updateTitle(duplicated.id, `${baseTitle} copy ${copyNumber}`);
    return this.ordersRepo.findClientProjectById(proUserId, duplicated.id);
  }
}
