import type { OrdersRepo } from "../repositories/orders.repo";
import type { ProductsRepo } from "../repositories/products.repo";
import type { CreditsRepo } from "../repositories/credits.repo";
import type { BooksRepo } from "../repositories/books.repo";
import type { PrintInfoRepo } from "../repositories/printInfo.repo";
import type { ProviderRegistry } from "../providers/registry";
import type { StorageService } from "../storage/storage";
import type { PhotosService } from "./photos.service";
import type { ShipToAddress, SharePermission, OrderGuestEventType } from "@photos/db/schema";
import type { UsersRepo } from "../repositories/users.repo";
import { storagePaths } from "../storage/paths";
import type { PrintProviderAsset } from "../providers/print-provider";
import type { PrintInfoItem } from "../repositories/printInfo.repo";
import { assertLayoutAllowed } from "../domain/printLayout";
import { TRPCError } from "@trpc/server";
import { hashPassword } from "better-auth/crypto";
import { assertSharePassword } from "./share-password";

// Same ranking books.service.ts's own SHARE_PERMISSION_RANK uses — higher
// number = more access, checked via assertOrderShare's minPermission.
const SHARE_PERMISSION_RANK: Record<SharePermission, number> = {
  preview: 0,
  add_photos: 1,
  edit: 2,
};

// Style fields a guest holding an "add_photos"-tier (not "edit") share link
// may never change — see applyAddPhotosLock. Deliberately excludes photoId
// (the correlation key) and position (reordering is the whole point of the
// tier).
const PRINT_ITEM_STYLE_KEYS = [
  "cropInfo",
  "quantity",
  "captionText",
  "layoutType",
  "layoutTextVariant",
  "layoutText",
  "layoutColor",
  "layoutBorderColor",
  "layoutTextFont",
  "layoutTextSize",
  "layoutTextBold",
  "layoutTextItalic",
  "borderWidthMm",
  "filter",
] as const satisfies readonly (keyof PrintInfoItem)[];

// Matches PrintInfoRepo.upsertMany's own `?? ...` fallbacks exactly — the
// values a brand-new print item gets when no style has been chosen for it.
const DEFAULT_PRINT_ITEM_STYLE: Pick<PrintInfoItem, (typeof PRINT_ITEM_STYLE_KEYS)[number]> = {
  cropInfo: null,
  quantity: 1,
  captionText: null,
  layoutType: "photo",
  layoutTextVariant: null,
  layoutText: null,
  layoutColor: null,
  layoutBorderColor: null,
  layoutTextFont: null,
  layoutTextSize: null,
  layoutTextBold: false,
  layoutTextItalic: false,
  borderWidthMm: 0,
  filter: null,
};

export class OrdersService {
  constructor(
    private ordersRepo: OrdersRepo,
    private productsRepo: ProductsRepo,
    private creditsRepo: CreditsRepo,
    private booksRepo: BooksRepo,
    private printInfoRepo: PrintInfoRepo,
    private providerRegistry: ProviderRegistry,
    private storage: StorageService,
    private photosService: PhotosService,
    private usersRepo: UsersRepo,
  ) {}

  /** Number of billable units in an order: pages for a book, photos for unit prints. */
  private async getUnitCount(orderId: string, productType: string): Promise<number> {
    if (productType === "BOOK") {
      const book = await this.booksRepo.findByOrderIdWithPages(orderId);
      return book?.pages?.length ?? 0;
    }
    const printInfo = await this.printInfoRepo.findByOrderId(orderId);
    // Sum each item's own quantity (per-print copy count, set in
    // PrintUnitEditorPage) rather than counting items — an order with one
    // photo printed 3x is 3 units, not 1.
    return (printInfo?.items ?? []).reduce((sum, item) => sum + (item.quantity ?? 1), 0);
  }

  async getById(userId: string, orderId: string) {
    const order = await this.ordersRepo.findByIdWithRelations(orderId);
    if (!order || order.userId !== userId) {
      throw new Error("Order not found");
    }
    return order;
  }

  async getByUserId(userId: string) {
    return this.ordersRepo.findByUserId(userId);
  }

  async create(userId: string, albumId?: string, productId?: string, clientId?: string) {
    return this.ordersRepo.create({ userId, albumId, productId, clientId });
  }

  /** Assigns a format to a draft order that was created without one (see
   * ProService.createClientPrintDraft) — used by PrintUnitProductPicker
   * instead of orders.create when it was opened with an existing orderId,
   * so choosing a format there updates that same draft instead of leaving
   * it behind as an orphaned duplicate. */
  async setProductForDraft(userId: string, orderId: string, productId: string) {
    const order = await this.getById(userId, orderId);
    if (order.status !== "CREATING") {
      throw new Error("Only draft orders can be edited");
    }
    await this.ordersRepo.setProduct(orderId, productId);
    return this.getById(userId, orderId);
  }

  /** Sets the whole order's paper finish (matte/glossy) — see
   * PrintUnitProductPicker's own "finish" step, right after the format. */
  async setPaperFinish(userId: string, orderId: string, paperFinish: "matte" | "glossy") {
    await this.getById(userId, orderId);
    return this.printInfoRepo.setPaperFinish(orderId, userId, paperFinish);
  }

  async setShipTo(userId: string, orderId: string, shipTo: ShipToAddress) {
    const order = await this.getById(userId, orderId);
    if (order.status !== "CREATING") {
      throw new Error("Only draft orders can be edited");
    }
    await this.ordersRepo.setShipTo(orderId, shipTo);
  }

  async setQuantity(userId: string, orderId: string, quantity: number) {
    await this.getById(userId, orderId);
    await this.ordersRepo.setQuantity(orderId, quantity);
  }

  async deleteDraft(userId: string, orderId: string) {
    const order = await this.getById(userId, orderId);
    if (order.status !== "CREATING") {
      throw new Error("Only draft orders can be deleted");
    }
    await this.ordersRepo.delete(orderId);
  }

  async duplicateDraft(userId: string, orderId: string) {
    const order = await this.getById(userId, orderId);
    if (order.status !== "CREATING") {
      throw new Error("Only draft orders can be duplicated");
    }

    const newOrder = await this.ordersRepo.create({
      userId,
      albumId: order.albumId ?? undefined,
      productId: order.productId ?? undefined,
      clientId: order.clientId ?? undefined,
      title: order.title ?? undefined,
    });

    try {
      if (order.product?.type === "BOOK") {
        const book = await this.booksRepo.findByOrderId(orderId);
        if (book) {
          await this.booksRepo.duplicateForOrder(book.id, newOrder.id);
        }
      } else {
        await this.printInfoRepo.duplicateForOrder(orderId, newOrder.id, userId);
      }
    } catch (error) {
      // Don't leave a half-duplicated (e.g. bookless BOOK) order behind.
      await this.ordersRepo.delete(newOrder.id);
      throw error;
    }

    return this.getById(userId, newOrder.id);
  }

  async confirm(userId: string, orderId: string, productId: string, quantity = 1) {
    const order = await this.getById(userId, orderId);
    // Also guards against double-confirming (re-spending credits) an order
    // that's already past CREATING.
    if (order.status !== "CREATING") {
      throw new Error("Only draft orders can be confirmed");
    }
    const product = await this.productsRepo.findById(productId);
    if (!product) throw new Error("Product not found");

    // Re-validate every saved item's layoutType against *this* product —
    // printInfo.setMany already checks this against whatever product the
    // order had at save time, but confirm() is what actually locks a
    // productId in, so a stale/edited-around mismatch surfaces here (before
    // credits are spent) instead of only failing deep inside the
    // fulfillment job later.
    if (product.type === "PHOTO_PRINT") {
      const printInfo = await this.printInfoRepo.findByOrderId(orderId);
      for (const item of printInfo?.items ?? []) {
        assertLayoutAllowed(productId, item.layoutType);
      }
    }

    const unitCount = await this.getUnitCount(orderId, product.type);
    const totalCost = product.baseCost * unitCount * quantity;

    // Spend credits
    const creditType = product.type === "BOOK" ? "book" : "print";
    if (creditType === "book") {
      const result = await this.creditsRepo.spendBookCredits(
        userId,
        totalCost,
      );
      if (!result) throw new Error("Insufficient book credits");
    } else {
      const result = await this.creditsRepo.spendPrintCredits(
        userId,
        totalCost,
      );
      if (!result) throw new Error("Insufficient print credits");
    }

    // Update order
    await this.ordersRepo.setProduct(orderId, productId);
    await this.ordersRepo.setQuantity(orderId, quantity);
    await this.ordersRepo.setCost(orderId, totalCost);
    await this.ordersRepo.updateStatus(orderId, "CONFIRMED");

    // Choose provider
    const providerId = await this.chooseProvider(productId);
    await this.ordersRepo.createFulfillment({ orderId, providerId });

    return { status: "confirmed", providerId };
  }

  async submitToProvider(userId: string, orderId: string) {
    const order = await this.ordersRepo.findByIdWithRelations(orderId);
    if (!order || !order.fulfillment || !order.product) {
      throw new Error("Order not ready for submission");
    }

    const provider = this.providerRegistry.get(order.fulfillment.providerId);

    // Build signed URLs for assets
    const assets: PrintProviderAsset[] = [];

    if (order.product.type === "BOOK") {
      const pdfPath = storagePaths.order.pdf(userId, orderId);
      const pdfUrl = await this.storage.getSignedUrl(pdfPath, 3600);
      assets.push({
        type: "pdf",
        filename: "book.pdf",
        url: pdfUrl,
        contentType: "application/pdf",
      });
    }

    if (order.product.type === "PHOTO_PRINT") {
      const printInfo = await this.printInfoRepo.findByOrderId(orderId);
      for (const item of printInfo?.items ?? []) {
        const printPath = storagePaths.order.printReady(userId, orderId, item.id);
        const url = await this.storage.getSignedUrl(printPath, 3600);
        assets.push({
          type: "photo",
          filename: `${item.id}.jpg`,
          url,
          contentType: "image/jpeg",
          quantity: item.quantity ?? 1,
        });
      }
    }

    // Get provider SKU
    const providerProduct = await this.productsRepo.findProviderProduct(
      order.fulfillment.providerId,
      order.product.id,
    );

    // Paper finish is a BOOK-only preference, set on the book record during editing.
    let paperFinish: "matte" | "glossy" | undefined;
    if (order.product.type === "BOOK") {
      const book = await this.booksRepo.findByOrderId(orderId);
      paperFinish = book?.paperFinish;
    }

    const result = await provider.submitOrder({
      orderId,
      userId,
      product: {
        id: order.product.id,
        name: order.product.name,
        providerSku: providerProduct?.providerSku ?? order.product.id,
        paperFinish,
      },
      shipTo: order.shipTo!,
      assets,
    });

    await this.ordersRepo.updateFulfillment(orderId, {
      providerOrderId: result.providerOrderId,
      providerStatus: result.status,
      providerResponse: result.rawResponse,
      submittedAt: new Date(),
    });

    await this.ordersRepo.updateStatus(orderId, "SUBMITTED");
  }

  private async chooseProvider(productId: string): Promise<string> {
    const providerProducts =
      await this.productsRepo.findProviderProducts(productId);
    const active = providerProducts.filter((pp) => pp.active);

    if (active.length === 0) return "self";
    return active[0].providerId;
  }

  // ─── Print Items ────────────────────────────────────────────────────
  // Single source of truth for persisting a print order's items — both the
  // owner's own printInfo.setMany route and the guest-facing
  // setPrintItemsByShare below delegate here, so the CREATING-only lock and
  // layout validation are enforced in exactly one place (mirrors
  // BooksService.updateAllPages/updateAllPagesByShare's own delegation).

  async setPrintItems(userId: string, orderId: string, items: PrintInfoItem[]) {
    const order = await this.getById(userId, orderId);
    await this.assertOrderEditable(order);
    if (order.productId) {
      for (const item of items) {
        if (item.layoutType) assertLayoutAllowed(order.productId, item.layoutType);
      }
    }
    return this.printInfoRepo.upsertMany({ orderId, userId, items });
  }

  private async assertOrderEditable(order: { status: string }) {
    if (order.status !== "CREATING") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This print order has been submitted and can no longer be edited",
      });
    }
  }

  // ─── Sharing ────────────────────────────────────────────────────────

  async getShare(userId: string, orderId: string) {
    await this.getById(userId, orderId);
    const share = await this.ordersRepo.findShareByOrderId(orderId);
    if (share?.expiresAt && share.expiresAt < new Date()) {
      return null;
    }
    // findShareByOrderId (Drizzle's findFirst) returns undefined when no
    // share row exists yet — React Query rejects undefined query data
    // outright ("Query data cannot be undefined"), which otherwise surfaces
    // as a console error on every fresh share-settings visit for an order
    // that's never been shared before (same fix as albums.service.ts's
    // identical getShare).
    return share ?? null;
  }

  async createShare(
    userId: string,
    orderId: string,
    expiresAt?: Date,
    permission: SharePermission = "preview",
    canComment = true,
    password?: string | null,
  ) {
    await this.getById(userId, orderId);
    const existingShare = await this.ordersRepo.findShareByOrderId(orderId);
    const existingPasswordHash =
      !existingShare?.expiresAt || existingShare.expiresAt >= new Date()
        ? existingShare?.passwordHash ?? null
        : null;
    const passwordHash =
      password === undefined
        ? existingPasswordHash
        : password
          ? await hashPassword(password)
          : null;
    return this.ordersRepo.createShare(orderId, expiresAt, permission, canComment, passwordHash);
  }

  async revokeShare(userId: string, orderId: string) {
    await this.getById(userId, orderId);
    await this.ordersRepo.deleteSharesByOrderId(orderId);
    return { success: true };
  }

  // ─── Comments ─────────────────────────────────────────────────────────
  // One thread per order — the pro reads/replies from their own session;
  // the client writes through whichever share token their product type
  // uses (order share here, book share for BOOK projects — see
  // BooksService.listSharedComments/createSharedComment). Both write into
  // the same orderComments table keyed by orderId, so the pro's own view
  // is unified regardless of which share mechanism was used.

  async listComments(userId: string, orderId: string) {
    await this.getById(userId, orderId);
    return this.ordersRepo.findCommentsByOrderId(orderId);
  }

  /** Lightweight count for the pro's own "Comments" icon badge — avoids
   * pulling the full thread just to know whether to show a number (see
   * getCommentCountsByOrderIds' own doc for the batch/list-page version of
   * this same query). */
  async getCommentCount(userId: string, orderId: string) {
    await this.getById(userId, orderId);
    const counts = await this.ordersRepo.getCommentCountsByOrderIds([orderId]);
    return counts.get(orderId) ?? 0;
  }

  async createComment(
    userId: string,
    orderId: string,
    authorName: string,
    content: string,
    pageIndex?: string | null,
  ) {
    await this.getById(userId, orderId);
    return this.ordersRepo.createComment({ orderId, authorName, authorRole: "pro", content, pageIndex });
  }

  /** Per-photo like counts for the pro's own PrintCommentsPanel — same
   * ownership check as listComments/getCommentCount, just delegating to the
   * photoId-grouped repo query instead of the guest-facing, printInfoItemId
   * -grouped one. */
  async getFavoriteCounts(userId: string, orderId: string) {
    await this.getById(userId, orderId);
    return this.ordersRepo.getFavoriteCountsByOrderIdGroupedByPhotoId(orderId);
  }

  /** Pro-facing activity feed — every guest comment/like/opened-link/add/
   * remove/reorder across the whole order, newest first, each entry naming
   * who did what to which photo ("Yann commented on Print 6", "Sarah liked
   * Print 7", "A guest opened the shared link" — the client resolves
   * photoId to a print number off its own eligible list, same as every
   * other "Print {n}" label here; photoId is null for opened_link/reorder,
   * which have no single photo to attribute the row to). Comments are
   * filtered to authorRole "client" (the pro's own replies aren't
   * "activity" to surface back at them) and a non-null pageIndex (a
   * general, non-photo-scoped comment has no single print to attribute the
   * row to either). Favorites exclude guestId === userId —
   * toggleFavoriteAsPro's own likes land in the same orderPhotoFavorites
   * table, keyed by the pro's own userId (see its own doc comment), and
   * aren't "guest activity" either. add_photo/remove_photo/reorder/
   * opened_link come from orderGuestEvents (see setPrintItemsByShare's own
   * logSaveActivity and getSharedPrint's own opened_link block for when
   * each gets written). */
  /** Lightweight count for the print editor's own "Activity" header
   * button badge — same total getActivity below returns entries for,
   * just via the lean batch-count repo query (same one
   * pro.service.ts's own listProjects uses for every project's Activity
   * menu item badge) instead of pulling the full merged list just to
   * measure its length. */
  async getActivityCount(userId: string, orderId: string): Promise<number> {
    await this.getById(userId, orderId);
    const counts = await this.ordersRepo.getActivityCountsByOrderIds([orderId], userId);
    return counts.get(orderId) ?? 0;
  }

  async getActivity(userId: string, orderId: string) {
    await this.getById(userId, orderId);
    const [comments, favorites, pageFavorites, guestEvents] = await Promise.all([
      this.ordersRepo.findCommentsByOrderId(orderId),
      this.ordersRepo.getFavoriteActivityByOrderId(orderId),
      this.ordersRepo.getPageFavoriteActivityByOrderId(orderId),
      this.ordersRepo.getGuestEventsByOrderId(orderId),
    ]);
    const entries = [
      // c.pageIndex holds a photoId for a PHOTO_PRINT order's own comment
      // thread, or the book editor's own stringified PageIndex for a BOOK
      // order's (orderComments is one shared table for both product
      // types — see comments.ts's own doc comment) — surfaced as both
      // fields below (only one of which is ever meaningful, depending on
      // which product type this order actually is) rather than resolved
      // here, since this service has no product-type context of its own to
      // pick correctly; the caller already knows which type it's showing.
      ...comments
        .filter((c) => c.authorRole === "client" && c.pageIndex)
        .map((c) => ({
          type: "comment" as const,
          photoId: c.pageIndex as string | null,
          pageIndex: c.pageIndex as string | null,
          guestName: c.authorName as string | null,
          createdAt: c.createdAt,
        })),
      // PHOTO_PRINT likes (orderPhotoFavorites, photoId-keyed).
      ...favorites
        .filter((f) => f.guestId !== userId)
        .map((f) => ({
          type: "favorite" as const,
          photoId: f.photoId as string | null,
          pageIndex: null as string | null,
          guestName: f.guestName,
          createdAt: f.createdAt,
        })),
      // BOOK likes (orderFavorites, pageIndex-keyed — see that table's own
      // doc comment for why this is a separate source from favorites
      // above). Surfaced as the exact same "favorite" entry type, just with
      // photoId null and pageIndex set instead — ProjectActivityModal
      // branches on productType to know which one to read, same as every
      // other page-scoped entry type.
      ...pageFavorites
        .filter((f) => f.guestId !== userId)
        .map((f) => ({
          type: "favorite" as const,
          photoId: null as string | null,
          pageIndex: f.pageIndex as string | null,
          guestName: f.guestName,
          createdAt: f.createdAt,
        })),
      ...guestEvents.map((e) => ({
        type: e.type,
        photoId: e.photoId,
        pageIndex: e.pageIndex,
        guestName: e.guestName,
        createdAt: e.createdAt,
        // Only ever set on "opened_link" rows (see orderGuestEvents.ts's
        // own doc comment) — ProjectActivityModal appends "(full edit)"/
        // "(view only)"/"(add photos only)" off this.
        permission: e.permission,
      })),
    ];
    entries.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return entries;
  }

  /** Cross-project counterpart of getActivity just above — every guest
   * comment/like/opened-link/add/remove/reorder/edit across *every* order
   * this user owns, newest first, capped at `limit` (each of the three
   * sources is itself limited to `limit` rows before merging, so this
   * never fans out to fetch this user's *entire* history just to return a
   * handful). Powers ProDashboardHome's own "Client activity" feed, which
   * — unlike ProjectActivityModal's single-project view — has no other
   * context establishing which project a row belongs to, so it returns
   * orderId on every entry for the caller to resolve a project/client name
   * against (it already has the full project list loaded there; no point
   * joining that here too). No ownership check to run (getActivity's own
   * getById is for one specific orderId the caller names — there's no
   * single orderId here, and every source query is already userId-scoped
   * at the SQL level, same trust boundary). */
  async getRecentActivity(userId: string, limit = 20) {
    const [comments, favorites, pageFavorites, guestEvents] = await Promise.all([
      this.ordersRepo.getRecentCommentsForUser(userId, limit),
      this.ordersRepo.getRecentFavoritesForUser(userId, limit),
      this.ordersRepo.getRecentPageFavoritesForUser(userId, limit),
      this.ordersRepo.getRecentGuestEventsForUser(userId, limit),
    ]);
    const entries = [
      ...comments.map((c) => ({
        type: "comment" as const,
        orderId: c.orderId,
        photoId: c.pageIndex as string | null,
        pageIndex: c.pageIndex as string | null,
        guestName: c.authorName as string | null,
        createdAt: c.createdAt,
        permission: null as SharePermission | null,
      })),
      // PHOTO_PRINT likes (photoId-keyed).
      ...favorites
        .filter((f) => f.guestId !== userId)
        .map((f) => ({
          type: "favorite" as const,
          orderId: f.orderId,
          photoId: f.photoId as string | null,
          pageIndex: null as string | null,
          guestName: f.guestName,
          createdAt: f.createdAt,
          permission: null as SharePermission | null,
        })),
      // BOOK likes (pageIndex-keyed — see getActivity's own identical arm).
      ...pageFavorites
        .filter((f) => f.guestId !== userId)
        .map((f) => ({
          type: "favorite" as const,
          orderId: f.orderId,
          photoId: null as string | null,
          pageIndex: f.pageIndex as string | null,
          guestName: f.guestName,
          createdAt: f.createdAt,
          permission: null as SharePermission | null,
        })),
      ...guestEvents.map((e) => ({
        type: e.type,
        orderId: e.orderId,
        photoId: e.photoId,
        pageIndex: e.pageIndex,
        guestName: e.guestName,
        createdAt: e.createdAt,
        permission: e.permission,
      })),
    ];
    entries.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return entries.slice(0, limit);
  }

  /** orderPhotoFavorites is keyed by printInfoItemId (one specific print
   * *card*, churns every Save), but every pro-facing surface for this
   * feature (PrintCommentsPanel) only ever knows a target's photoId — same
   * reasoning as assertPhotoBelongsToShare below, just resolving forward to
   * an id instead of only checking membership. */
  private async resolvePrintInfoItemId(orderId: string, photoId: string): Promise<string> {
    const printInfo = await this.printInfoRepo.findByOrderId(orderId);
    const item = (printInfo?.items ?? []).find((it) => it.photoId === photoId);
    if (!item) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Print not found in this order" });
    }
    return item.id;
  }

  /** The pro's own like toggle on one of their own prints — reuses the
   * exact same orderPhotoFavorites table/toggle recipe guests use
   * (toggleSharedFavorite), just keyed by the pro's own userId instead of
   * an anonymous guestId. Lets the pro see and add themselves to the same
   * "who liked this" list guests see (getFavoriteLikers below), right next
   * to that print's own comment thread. */
  async toggleFavoriteAsPro(userId: string, orderId: string, photoId: string, proName: string) {
    await this.getById(userId, orderId);
    const printInfoItemId = await this.resolvePrintInfoItemId(orderId, photoId);
    const alreadyFavorited = await this.ordersRepo.isPhotoFavorited(printInfoItemId, userId);
    if (alreadyFavorited) {
      await this.ordersRepo.removeFavorite(printInfoItemId, userId);
      return { favorited: false };
    }
    await this.ordersRepo.addFavorite(printInfoItemId, userId, proName);
    return { favorited: true };
  }

  /** Who liked one print, newest first, including the pro's own entry (if
   * any) — the pro's own userId shows up as just another guestId in this
   * list, which is exactly what lets the client tell "you" apart from
   * everyone else without a separate flag. */
  async getFavoriteLikersAsPro(userId: string, orderId: string, photoId: string) {
    await this.getById(userId, orderId);
    const printInfoItemId = await this.resolvePrintInfoItemId(orderId, photoId);
    return this.ordersRepo.getPhotoLikers(printInfoItemId);
  }

  /** BOOK's own counterpart of getFavoriteCounts above (pageIndex-keyed
   * instead of photoId-keyed, orderFavorites instead of
   * orderPhotoFavorites — see that table's own doc comment for why) — the
   * pro's own BookCommentsPanel reads this for its Likes tab's own count
   * badge, same as PrintCommentsPanel does with getFavoriteCounts. Lives
   * here (not BooksService) for the same reason listComments/createComment
   * do: both product types' comments *and* likes are already generic,
   * orderId-scoped tables with no product-type-specific columns, so the
   * pro's own (authenticated) session never needs to go through a book-
   * specific route at all — only the share-token guest path does
   * (BooksService.getSharedFavoriteCounts et al.), since that one resolves
   * its orderId from a book share token instead of an authenticated
   * ownership check. */
  async getPageFavoriteCounts(userId: string, orderId: string) {
    await this.getById(userId, orderId);
    return this.ordersRepo.getFavoriteCountsByOrderIdGroupedByPageIndex(orderId);
  }

  /** Who liked one book page, newest first — the pageIndex-keyed
   * counterpart of getFavoriteLikersAsPro. */
  async getPageLikersAsPro(userId: string, orderId: string, pageIndex: string) {
    await this.getById(userId, orderId);
    return this.ordersRepo.getPageLikers(orderId, pageIndex);
  }

  /** The pro's own like toggle for a book page — mirrors toggleFavoriteAsPro
   * exactly (guestId holds the pro's own userId, so their own likes land in
   * the same orderFavorites table/toggle guests use, excluded from their
   * own Activity feed the same way OrdersService.getActivity's own
   * `pageFavorites.filter((f) => f.guestId !== userId)` already excludes
   * every other toggleFavoriteAsPro-style like). */
  async togglePageFavoriteAsPro(userId: string, orderId: string, pageIndex: string, proName: string) {
    await this.getById(userId, orderId);
    const alreadyFavorited = await this.ordersRepo.isPageFavorited(orderId, pageIndex, userId);
    if (alreadyFavorited) {
      await this.ordersRepo.removePageFavorite(orderId, pageIndex, userId);
      return { favorited: false };
    }
    await this.ordersRepo.addPageFavorite(orderId, pageIndex, userId, proName);
    return { favorited: true };
  }

  private async assertOrderShare(token: string, minPermission: SharePermission = "preview") {
    const share = await this.ordersRepo.findShareByToken(token);
    if (!share) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Share not found or has been revoked",
      });
    }
    if (share.expiresAt && share.expiresAt < new Date()) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Share link has expired",
      });
    }
    if (SHARE_PERMISSION_RANK[share.permission] < SHARE_PERMISSION_RANK[minPermission]) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This share link doesn't allow this action",
      });
    }
    await this.usersRepo.assertSharesAllowed(share.order.userId);
    return share;
  }

  /** Shared-route guard used before every token-scoped operation. */
  async assertShareAccess(token: string, password?: string): Promise<void> {
    const share = await this.assertOrderShare(token);
    await assertSharePassword(token, share.passwordHash, password);
  }

  /** Guest activity (orderGuestEvents) is only ever surfaced back through
   * ProProjectsPage's own Activity item, which is itself pro-only
   * (ProRoute) — a regular consumer's own print order has nowhere any
   * owner could ever see this data, so there's no point writing it.
   * Checked right before the first insert in getSharedPrint/
   * setPrintItemsByShare, not on every request — see their own call
   * sites' comments. */
  private async isOwnerPro(userId: string): Promise<boolean> {
    const user = await this.usersRepo.findById(userId);
    return user?.role === "pro";
  }

  async getSharedOrderComments(token: string) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    return this.ordersRepo.findCommentsByOrderId(share.orderId);
  }

  async createSharedOrderComment(
    token: string,
    authorName: string,
    content: string,
    pageIndex?: string | null,
  ) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    return this.ordersRepo.createComment({
      orderId: share.orderId,
      authorName,
      authorRole: "client",
      content,
      pageIndex,
    });
  }

  async getSharedPrint(token: string, guestId?: string, password?: string) {
    const share = await this.assertOrderShare(token);
    await assertSharePassword(token, share.passwordHash, password);
    // Activity feed's own "opened the link" row — once per guest per
    // order, not once per this query's own 15s poll (see hasGuestEvent's
    // own doc comment), and only when the owner is a pro (isOwnerPro's own
    // doc comment — a regular consumer has no Activity surface to ever see
    // this). No guestName yet at this point (a guest hasn't necessarily
    // commented/liked anything to have set one) — the pro's own
    // ProjectActivityModal falls back to a generic "Guest" label for it,
    // same as every other guestName-less row elsewhere in this app.
    if (
      guestId &&
      (await this.isOwnerPro(share.order.userId)) &&
      !(await this.ordersRepo.hasGuestEvent(share.orderId, guestId, "opened_link"))
    ) {
      await this.ordersRepo.logGuestEvent({
        orderId: share.orderId,
        type: "opened_link",
        guestId,
        permission: share.permission,
      });
    }

    const order = share.order;
    const printInfo = await this.printInfoRepo.findByOrderId(order.id);
    const photoIds = (printInfo?.items ?? []).map((item) => item.photoId);
    const signedUrls = await this.photosService.getSignedUrlsForOwner(
      order.userId,
      photoIds,
      "medium",
    );
    // Same per-card favorite/comment counts + "this guest's own likes"
    // shape albums.getSharedAlbum returns — only resolved when the guest's
    // anonymous id is passed, so the page paints this guest's own heart
    // states on the very first request instead of a second round trip once
    // guestId is minted client-side (see AlbumsService.getSharedAlbum's
    // identical reasoning).
    const [{ favoriteCounts, commentCountsByPhotoId }, favoritedItemIds, commentedPhotoIds] = await Promise.all([
      this.ordersRepo.getFeedbackCountsByOrderId(order.id),
      guestId ? this.ordersRepo.getFavoritedItemIdsByOrderAndGuest(order.id, guestId) : ([] as string[]),
      guestId ? this.ordersRepo.getCommentedPhotoIdsByOrderAndGuest(order.id, guestId) : ([] as string[]),
    ]);

    return {
      order: {
        id: order.id,
        title: order.title,
        product: order.product,
        status: order.status,
      },
      // See PrintInfoRepo.upsertMany's own doc comment for why
      // printInfoUpdatedAt (not order.updatedAt) is the right "did this
      // draft change" signal for the remote-update polling banner. A guest-
      // uploaded photo not yet placed as a print (getSharedUploadUrl/
      // confirmSharedUpload) isn't in this response at all until Save —
      // guest-facing photo cells fall back to getSharedSignedUrl for those,
      // same tolerance books' own guest upload flow relies on.
      printInfoUpdatedAt: printInfo?.updatedAt ?? null,
      // Same fields PrintUnitLockedView's own printInfo.get exposes (see
      // its own EditorItemMeta mapping) — this used to be trimmed down to
      // just {photoId, position, cropInfo, url}, so the shared preview
      // rendered every print as a plain uncropped square, ignoring its
      // real layoutType/border/mat/caption/filter entirely, unlike the
      // "submitted project" view (PrintUnitLockedView) it's meant to
      // match.
      items: (printInfo?.items ?? []).map((item) => ({
        id: item.id,
        photoId: item.photoId,
        position: item.position,
        cropInfo: item.cropInfo,
        url: signedUrls[item.photoId] ?? null,
        layoutType: item.layoutType,
        layoutText: item.layoutText,
        layoutColor: item.layoutColor,
        layoutBorderColor: item.layoutBorderColor,
        layoutTextFont: item.layoutTextFont,
        layoutTextSize: item.layoutTextSize,
        layoutTextBold: item.layoutTextBold,
        layoutTextItalic: item.layoutTextItalic,
        borderWidthMm: item.borderWidthMm,
        filter: item.filter,
        photo: { width: item.photo.width, height: item.photo.height, createdAt: item.photo.createdAt },
        favoriteCount: favoriteCounts[item.id] ?? 0,
        commentCount: commentCountsByPhotoId[item.photoId] ?? 0,
      })),
      favoritedItemIds,
      commentedPhotoIds,
      permission: share.permission,
      canComment: share.canComment,
      expiresAt: share.expiresAt,
    };
  }

  /**
   * Guest entry point for editing a print draft — "add_photos" and "edit"
   * tier share links only (assertOrderShare's rank check rejects "preview").
   * Delegates into setPrintItems so the CREATING-only lock and layout
   * validation are inherited from the single owner-path implementation,
   * same delegation shape as BooksService.updateAllPagesByShare. guestId/
   * guestName (both optional — a guest session always has a guestId by the
   * time it can Save, but keep the param optional rather than assumed) feed
   * the activity feed's own add_photo/remove_photo/reorder rows, diffed
   * against what was persisted before this Save (see logSaveActivity's own
   * doc comment).
   */
  async setPrintItemsByShare(
    token: string,
    orderId: string,
    items: PrintInfoItem[],
    guestId?: string,
    guestName?: string,
  ) {
    const share = await this.assertOrderShare(token, "add_photos");
    if (share.orderId !== orderId) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Order mismatch" });
    }
    await this.assertPrintPhotosOwnedBy(share.order.userId, items);

    // Always fetched now (used to be add_photos-only, for applyAddPhotosLock
    // below) — logSaveActivity needs the "before" state regardless of tier
    // to diff against.
    const existing = await this.printInfoRepo.findByOrderId(share.orderId);
    const allowedPhotoIds = new Set([
      ...(existing?.items ?? []).map((item) => item.photoId),
      ...(share.uploadedPhotoIds ?? []),
    ]);
    if (items.some((item) => !allowedPhotoIds.has(item.photoId))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "One or more photos are not available to this share" });
    }

    // add_photos may retain existing items or add photos registered by this
    // share's upload flow. The provenance check above prevents a known ID
    // from another project of the same owner being injected here.
    if (share.permission === "add_photos") {
      items = this.applyAddPhotosLock(existing?.items ?? [], items);
    }

    // isOwnerPro's own doc comment — a regular consumer's own order has no
    // Activity surface to ever see these rows, so skip writing them.
    if (guestId && (await this.isOwnerPro(share.order.userId))) {
      await this.logSaveActivity(share.orderId, existing?.items ?? [], items, guestId, guestName);
    }

    return this.setPrintItems(share.order.userId, share.orderId, items);
  }

  /** Diffs a guest Save's incoming items against what was persisted right
   * before it, and logs one orderGuestEvents row per photoId actually added
   * or removed, plus at most one "reorder" row when the *relative order* of
   * whatever's common to both lists changed (a pure add/remove with the
   * untouched prints left in the same relative order doesn't also count as
   * a reorder). Position order, not array order — printInfoRepo rows carry
   * their own `position` column and aren't guaranteed pre-sorted by it the
   * way the incoming client array already is. */
  private async logSaveActivity(
    orderId: string,
    // DB rows carry position as `number | null`, unlike PrintInfoItem's own
    // `position?: number` (undefined-only) — same mismatch applyAddPhotosLock
    // sidesteps by not picking position at all; widened here instead since
    // sorting genuinely needs it. The style keys (cropInfo/filter/layout*/
    // borderWidthMm/captionText) are needed too now, to diff an item that
    // kept its photoId but had its own style edited (edit tier only in
    // practice — see this method's own doc comment).
    existingItems: (Pick<PrintInfoItem, (typeof PRINT_ITEM_STYLE_KEYS)[number]> & {
      photoId: string;
      position: number | null | undefined;
    })[],
    incomingItems: PrintInfoItem[],
    guestId: string,
    guestName?: string,
  ) {
    const oldOrder = [...existingItems]
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((i) => i.photoId);
    const newOrder = incomingItems.map((i) => i.photoId);
    const oldSet = new Set(oldOrder);
    const newSet = new Set(newOrder);
    const added = newOrder.filter((id) => !oldSet.has(id));
    const removed = oldOrder.filter((id) => !newSet.has(id));
    const oldCommon = oldOrder.filter((id) => newSet.has(id));
    const newCommon = newOrder.filter((id) => oldSet.has(id));
    const reordered =
      oldCommon.length !== newCommon.length || oldCommon.some((id, i) => id !== newCommon[i]);

    // Style-edit diffing — only for a photoId present both before and
    // after (a brand-new item is "added", not "edited"; a gone one has
    // nothing left to diff). Grouped into the same three buckets the pro
    // sees as separate icons/labels in ProjectActivityModal.
    const oldByPhotoId = new Map(existingItems.map((item) => [item.photoId, item]));
    const differs = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
    const bucketDiffers = (
      oldItem: Pick<PrintInfoItem, (typeof PRINT_ITEM_STYLE_KEYS)[number]>,
      newItem: PrintInfoItem,
      keys: readonly (typeof PRINT_ITEM_STYLE_KEYS)[number][],
    ) => keys.some((key) => differs(oldItem[key], newItem[key]));

    const styleEvents: { type: OrderGuestEventType; photoId: string }[] = [];
    for (const newItem of incomingItems) {
      const oldItem = oldByPhotoId.get(newItem.photoId);
      if (!oldItem) continue;
      if (bucketDiffers(oldItem, newItem, ["cropInfo"])) {
        styleEvents.push({ type: "edit_crop", photoId: newItem.photoId });
      }
      if (bucketDiffers(oldItem, newItem, ["filter"])) {
        styleEvents.push({ type: "edit_filter", photoId: newItem.photoId });
      }
      if (
        bucketDiffers(oldItem, newItem, [
          "layoutType",
          "layoutTextVariant",
          "layoutText",
          "layoutColor",
          "layoutBorderColor",
          "layoutTextFont",
          "layoutTextSize",
          "layoutTextBold",
          "layoutTextItalic",
          "borderWidthMm",
          "captionText",
        ])
      ) {
        styleEvents.push({ type: "edit_layout", photoId: newItem.photoId });
      }
    }

    const events: { type: OrderGuestEventType; photoId?: string }[] = [
      ...added.map((photoId) => ({ type: "add_photo" as const, photoId })),
      ...removed.map((photoId) => ({ type: "remove_photo" as const, photoId })),
      ...(reordered ? [{ type: "reorder" as const }] : []),
      ...styleEvents,
    ];
    await Promise.all(
      events.map((e) => this.ordersRepo.logGuestEvent({ orderId, guestId, guestName, ...e })),
    );
  }

  /** Every photoId a share-link request references must already belong to
   * the order's owner — otherwise an anonymous guest could reference an
   * arbitrary photoId belonging to a different user and have it baked into
   * someone else's print order. getSignedUrlsForOwner already silently
   * drops any photoId it doesn't resolve for that owner, so a missing key
   * in its result is exactly "not owned" — reused here rather than adding a
   * separate photosRepo dependency just for this check. */
  private async assertPrintPhotosOwnedBy(userId: string, items: PrintInfoItem[]) {
    const photoIds = [...new Set(items.map((item) => item.photoId))];
    if (photoIds.length === 0) return;
    const urls = await this.photosService.getSignedUrlsForOwner(userId, photoIds, "medium");
    for (const id of photoIds) {
      if (!(id in urls)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "One or more photos in this request are not part of this order",
        });
      }
    }
  }

  /** Enforces the add_photos tier's "add/remove/reorder only" contract on
   * the incoming full-replace items array, keyed by photoId — safe because
   * the owner's own editor UI dedupes curatedPhotoIds via a Set, so one
   * photoId can never legitimately back two print cards in the same order.
   * Existing prints must keep every style field byte-identical to what's
   * persisted; brand-new prints have every style field silently forced to
   * its true default rather than validated — cropInfo in particular is a
   * computed geometry object with no fixed "default" constant to check
   * against (null already means "auto-center-crop, computed on the fly"),
   * so overriding avoids duplicating client-side crop math here. */
  private applyAddPhotosLock(
    // Only reads photoId + the style keys — deliberately not PrintInfoItem[]
    // itself, since findByOrderId's rows have a nullable `position` (DB
    // column) where PrintInfoItem's own `position?: number` is undefined-
    // only, and position is never read here anyway (reordering is allowed).
    existingItems: Pick<PrintInfoItem, "photoId" | (typeof PRINT_ITEM_STYLE_KEYS)[number]>[],
    incoming: PrintInfoItem[],
  ): PrintInfoItem[] {
    const existingByPhotoId = new Map(existingItems.map((item) => [item.photoId, item]));
    return incoming.map((item) => {
      const existing = existingByPhotoId.get(item.photoId);
      if (!existing) {
        return { ...item, ...DEFAULT_PRINT_ITEM_STYLE, photoId: item.photoId, position: item.position };
      }
      for (const key of PRINT_ITEM_STYLE_KEYS) {
        const existingValue = JSON.stringify(existing[key] ?? null);
        const incomingValue = JSON.stringify(item[key] ?? null);
        if (existingValue !== incomingValue) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "This share link can only add, remove, and reorder prints, not change their style",
          });
        }
      }
      return item;
    });
  }

  /** Any share tier (default "preview") may fetch a thumbnail for a
   * photoId reachable through this token — including one a guest just
   * uploaded via getSharedUploadUrl/confirmSharedUpload below, which isn't
   * in getSharedPrint's own bundled response until the next Save. Mirrors
   * BooksService.getSharedSignedUrl exactly. */
  async getSharedSignedUrl(token: string, photoId: string, size?: string) {
    const share = await this.assertOrderShare(token);
    const printInfo = await this.printInfoRepo.findByOrderId(share.orderId);
    const belongs = (printInfo?.items ?? []).some((item) => item.photoId === photoId)
      || (share.uploadedPhotoIds ?? []).includes(photoId);
    if (!belongs) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Photo not found in this order" });
    }
    const url = await this.photosService.getSignedUrl(share.order.userId, photoId, size);
    return { url };
  }

  /**
   * Guest-scoped upload — mirrors BooksService.getSharedUploadUrl/
   * confirmSharedUpload exactly: resolves the target userId from the share
   * (the order owner) instead of an authenticated session. Uploaded photos
   * land in the owner's own `photos` table like any other upload — the
   * guest never gets visibility into the owner's existing library, they
   * only ever add new rows. Deliberately not gated by assertOrderEditable
   * (same as books) — uploading into the owner's library doesn't touch the
   * order's own items, only placing it via setPrintItemsByShare does, and
   * that IS locked once submitted.
   */
  async getSharedUploadUrl(token: string, filename: string, mimeType: string) {
    const share = await this.assertOrderShare(token, "add_photos");
    const result = await this.photosService.createUploadUrl(share.order.userId, filename, mimeType);
    await this.ordersRepo.addShareUploadedPhotoId(share.id, result.photoId);
    return result;
  }

  async confirmSharedUpload(token: string, photoId: string) {
    const share = await this.assertOrderShare(token, "add_photos");
    if (!(share.uploadedPhotoIds ?? []).includes(photoId)) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Upload not found for this share" });
    }
    const result = await this.photosService.confirmUpload(share.order.userId, photoId);
    if (result.photo?.id) {
      await this.ordersRepo.addShareUploadedPhotoId(share.id, result.photo.id);
    }
    return result;
  }

  /**
   * Per-print-card favorite/comment feedback on a shared print order — same
   * "works at every permission tier, gated by its own independent
   * canComment toggle" reasoning as AlbumsService.toggleSharedFavorite.
   */
  async toggleSharedFavorite(token: string, printInfoItemId: string, guestId: string, guestName?: string) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    await this.assertItemBelongsToShare(share.orderId, printInfoItemId);
    const alreadyFavorited = await this.ordersRepo.isPhotoFavorited(printInfoItemId, guestId);
    if (alreadyFavorited) {
      await this.ordersRepo.removeFavorite(printInfoItemId, guestId);
      return { favorited: false };
    }
    await this.ordersRepo.addFavorite(printInfoItemId, guestId, guestName);
    return { favorited: true };
  }

  /** Order-wide comment thread for an "add_photos"/"edit" guest using the
   * same PrintCommentsView the pro does (PrintUnitEditorPage.tsx reuses
   * that exact component for both, unlike the read-only "preview" tier's
   * own single-photo SharedPrintPage flow, which fetches per-photo via
   * getSharedPhotoComments above instead). Mirrors listComments exactly,
   * just resolving the order via share token instead of an authenticated
   * ownership check. */
  async getSharedComments(token: string) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    return this.ordersRepo.findCommentsByOrderId(share.orderId);
  }

  /** Same reasoning as getSharedComments above, for PrintCommentsPanel's
   * own favoriteCounts prop (getFavoriteCounts' photoId-grouped shape, not
   * toggleSharedFavorite's own printInfoItemId-grouped one below). */
  async getSharedFavoriteCounts(token: string) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    return this.ordersRepo.getFavoriteCountsByOrderIdGroupedByPhotoId(share.orderId);
  }

  /** A guest's per-print comment thread — writes into the exact same
   * orderComments table (pageIndex = photoId) the pro's own
   * PrintCommentsPanel reads, so a comment left here shows up there right
   * away. Keyed by photoId, not printInfoItemId (unlike the sibling
   * favorites methods below) — see comments.ts's own doc comment and
   * PrintCommentsView.tsx's for why photoId is the stable identifier that
   * survives a Save (printInfoItemId doesn't). */
  async getSharedPhotoComments(token: string, photoId: string) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    await this.assertPhotoBelongsToShare(share.orderId, photoId);
    return this.ordersRepo.findCommentsByOrderIdAndPageIndex(share.orderId, photoId);
  }

  async getSharedPhotoLikers(token: string, printInfoItemId: string) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    await this.assertItemBelongsToShare(share.orderId, printInfoItemId);
    return this.ordersRepo.getPhotoLikers(printInfoItemId);
  }

  /** photoId-keyed counterparts of sharedToggleFavorite/getSharedPhotoLikers
   * above — for an "add_photos"/"edit" guest using the same
   * PrintCommentsView the pro does (see getSharedComments' own doc), which
   * only ever knows a print by its photoId, never its printInfoItemId
   * (that one doesn't survive a Save, see PrintCommentsView.tsx's own
   * comment on PrintCommentEntry). Mirrors toggleFavoriteAsPro/
   * getFavoriteLikersAsPro's own resolvePrintInfoItemId step exactly, just
   * keyed by an anonymous guestId instead of a userId. */
  async toggleSharedFavoriteByPhoto(token: string, photoId: string, guestId: string, guestName?: string) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    const printInfoItemId = await this.resolvePrintInfoItemId(share.orderId, photoId);
    const alreadyFavorited = await this.ordersRepo.isPhotoFavorited(printInfoItemId, guestId);
    if (alreadyFavorited) {
      await this.ordersRepo.removeFavorite(printInfoItemId, guestId);
      return { favorited: false };
    }
    await this.ordersRepo.addFavorite(printInfoItemId, guestId, guestName);
    return { favorited: true };
  }

  async getSharedFavoriteLikersByPhoto(token: string, photoId: string) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    const printInfoItemId = await this.resolvePrintInfoItemId(share.orderId, photoId);
    return this.ordersRepo.getPhotoLikers(printInfoItemId);
  }

  async createSharedPhotoComment(
    token: string,
    photoId: string,
    authorName: string,
    content: string,
    guestId?: string,
  ) {
    const share = await this.assertOrderShare(token);
    this.assertCanComment(share);
    await this.assertPhotoBelongsToShare(share.orderId, photoId);
    return this.ordersRepo.createComment({
      orderId: share.orderId,
      authorName,
      authorRole: "client",
      content,
      pageIndex: photoId,
      guestId,
    });
  }

  private assertCanComment(share: { canComment: boolean }) {
    if (!share.canComment) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This share link doesn't allow liking or commenting on prints",
      });
    }
  }

  /** Same "does this photo actually belong to this share's own
   * album/order" guard AlbumsService repeats before every per-photo
   * feedback op — a guest token only ever unlocks feedback on cards that
   * are actually part of *this* order, not any printInfoItemId they might
   * guess/reuse from a different share. */
  private async assertItemBelongsToShare(orderId: string, printInfoItemId: string) {
    const printInfo = await this.printInfoRepo.findByOrderId(orderId);
    const belongsToOrder = (printInfo?.items ?? []).some((item) => item.id === printInfoItemId);
    if (!belongsToOrder) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Print not found in this order" });
    }
  }

  /** Same guard as assertItemBelongsToShare, keyed by photoId instead of
   * printInfoItemId — used by the comment methods above (see their own doc
   * comment for why comments need the photoId-stable key, not the
   * card-id one). */
  private async assertPhotoBelongsToShare(orderId: string, photoId: string) {
    const printInfo = await this.printInfoRepo.findByOrderId(orderId);
    const belongsToOrder = (printInfo?.items ?? []).some((item) => item.photoId === photoId);
    if (!belongsToOrder) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Print not found in this order" });
    }
  }
}
