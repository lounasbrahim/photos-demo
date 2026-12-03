import type { BooksRepo, PageData } from "../repositories/books.repo";
import type { ProductsRepo } from "../repositories/products.repo";
import type { OrdersRepo } from "../repositories/orders.repo";
import type { PhotosRepo } from "../repositories/photos.repo";
import type { PhotosService } from "./photos.service";
import type { UsersRepo } from "../repositories/users.repo";
import type { BookPagePhoto, SharePermission, OrderGuestEventType } from "@photos/db/schema";
import { TRPCError } from "@trpc/server";
import { hashPassword } from "better-auth/crypto";
import { assertSharePassword } from "./share-password";

/**
 * `preview` < `add_photos` < `edit` — each `*ByShare` mutation declares the
 * minimum tier it requires (see `assertShareBook`).
 */
const SHARE_PERMISSION_RANK: Record<SharePermission, number> = {
  preview: 0,
  add_photos: 1,
  edit: 2,
};

/** Fields a page can carry besides its photo slots and text wording — an
 * `add_photos` guest may never change these (that's "restructuring"/
 * "restyling", not "adding photos" or rephrasing existing text). `texts`
 * is deliberately excluded: its content is plain wording (see
 * PrintBookText.tsx — the editor strips all HTML/inline styling), so
 * editing it doesn't touch layout, font, or colour. */
const PAGE_STRUCTURE_KEYS = [
  "layoutId",
  "colors",
  "backgrounds",
  "coverTemplateId",
  "backgroundTexture",
  "fontFamily",
  "fontSize",
  "textColor",
  "fontWeight",
  "fontStyle",
  "textShadow",
  "textOverlayColor",
  "textOverlayPadding",
  "textOverlayOpacity",
  "textOverlayWidth",
] as const satisfies readonly (keyof PageData)[];

export class BooksService {
  constructor(
    private booksRepo: BooksRepo,
    private productsRepo: ProductsRepo,
    private ordersRepo: OrdersRepo,
    private photosRepo: PhotosRepo,
    private photosService: PhotosService,
    private usersRepo: UsersRepo,
  ) {}

  async getOrCreate(
    userId: string,
    productId: string,
    albumId?: string,
    orderId?: string,
    clientId?: string,
    title?: string,
  ) {
    if (orderId) {
      const book = await this.booksRepo.findByOrderIdWithPages(orderId);
      if (book && book.userId === userId) {
        return { orderId, bookId: book.id };
      }
    }

    // Find an existing CREATING order for this album/user
    if (albumId) {
      const existing = await this.ordersRepo.findCreatingBookOrderByAlbum(userId, albumId);
      if (existing) {
        const book = await this.booksRepo.findByOrderId(existing.id);
        if (book) return { orderId: existing.id, bookId: book.id };
      }
    }

    // Create new order → new book
    const order = await this.ordersRepo.create({
      userId,
      albumId,
      productId,
      clientId,
      title,
    });
    const book = await this.createBook(userId, order.id, productId);
    return { orderId: order.id, bookId: book!.id };
  }

  async getBookByOrderId(userId: string, orderId: string) {
    const book = await this.booksRepo.findByOrderIdWithPages(orderId);
    if (!book || book.userId !== userId) {
      throw new Error("Book not found");
    }
    return book;
  }

  async getById(userId: string, bookId: string) {
    const book = await this.booksRepo.findWithPages(bookId);
    if (!book || book.userId !== userId) {
      throw new Error("Book not found");
    }
    return book;
  }

  async createBook(
    userId: string,
    orderId: string,
    productId: string,
  ) {
    const product = await this.productsRepo.findById(productId);
    if (!product) throw new Error("Product not found");

    // Create book record
    const book = await this.booksRepo.create({ userId, orderId, productId });

    // Create default pages from product template. The front cover's title
    // slot starts genuinely empty, same as every other text slot on a
    // freshly-picked layout (see withDefaultTexts in BookManagerContext.tsx,
    // which stopped filling new slots with the generic "Mon titre" sample) —
    // the client's own PrintBookText/ThumbnailPageLayout placeholders
    // ("Add text here…" / the two-bar placeholder) already handle showing
    // something there before the user types their own title.
    const template = product.template;
    const pages = [
      {
        pageType: "FRONT_COVER" as const,
        pageIndex: 0,
        layoutId: template.frontCover,
      },
      ...template.pages.map((layoutId, i) => ({
        pageType: "CONTENT" as const,
        pageIndex: i + 1,
        layoutId,
      })),
      {
        pageType: "BACK_COVER" as const,
        pageIndex: template.pages.length + 1,
        layoutId: template.backCover,
      },
    ];

    await this.booksRepo.createPages(book.id, pages);
    return this.booksRepo.findWithPages(book.id);
  }

  async updatePage(
    userId: string,
    bookId: string,
    pageIndex: number,
    page: PageData,
  ) {
    const book = await this.booksRepo.findById(bookId);
    if (!book || book.userId !== userId) {
      throw new Error("Not authorized");
    }
    await this.assertBookEditable(book.orderId);

    await this.booksRepo.updatePage(bookId, pageIndex, page);
    return this.booksRepo.findWithPages(bookId);
  }

  async updateAllPages(
    userId: string,
    bookId: string,
    frontCover: PageData,
    pages: PageData[],
    backCover: PageData,
  ) {
    const book = await this.booksRepo.findById(bookId);
    if (!book || book.userId !== userId) {
      throw new Error("Not authorized");
    }
    await this.assertBookEditable(book.orderId);

    await this.booksRepo.updateAllPages(bookId, frontCover, pages, backCover);
    return this.booksRepo.findWithPages(bookId);
  }

  async setPaperFinish(
    userId: string,
    bookId: string,
    paperFinish: "matte" | "glossy",
  ) {
    const book = await this.booksRepo.findById(bookId);
    if (!book || book.userId !== userId) {
      throw new Error("Not authorized");
    }
    await this.assertBookEditable(book.orderId);

    await this.booksRepo.setPaperFinish(bookId, paperFinish);
    return this.booksRepo.findWithPages(bookId);
  }

  /**
   * Swaps the book's binding (hardcover/softcover) once it's already been
   * created — the page *shape* (square/portrait, encoded in the id's
   * "-21x21"/"-21x27" suffix) is deliberately kept fixed: pages are laid out
   * against that aspect ratio, so changing it post-creation would break
   * existing layouts. Only the id's hardcover-/softcover- prefix may change.
   */
  async setProduct(userId: string, bookId: string, productId: string) {
    const book = await this.booksRepo.findById(bookId);
    if (!book || book.userId !== userId) {
      throw new Error("Not authorized");
    }
    await this.assertBookEditable(book.orderId);

    const targetProduct = await this.productsRepo.findById(productId);
    if (!targetProduct || targetProduct.type !== "BOOK") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid product" });
    }
    const shapeOf = (id: string) => id.slice(id.indexOf("-") + 1);
    if (shapeOf(targetProduct.id) !== shapeOf(book.productId)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Cannot change book format" });
    }

    await this.booksRepo.setProduct(bookId, productId);
    return this.booksRepo.findWithPages(bookId);
  }

  /**
   * Persists the sidebar's "Choose your photos" pool so a share link opened
   * in a different browser sees the same photos the owner curated, instead
   * of localStorage-only state that never leaves their device. `null` means
   * explicitly unrestricted (skip was chosen) — same meaning as client-side.
   */
  async setCuratedPhotoIds(
    userId: string,
    bookId: string,
    curatedPhotoIds: string[] | null,
  ) {
    const book = await this.booksRepo.findById(bookId);
    if (!book || book.userId !== userId) {
      throw new Error("Not authorized");
    }
    await this.assertBookEditable(book.orderId);

    await this.booksRepo.setCuratedPhotoIds(bookId, curatedPhotoIds);
    return { success: true };
  }

  /**
   * Lets an `add_photos`/`edit` tier guest actually narrow the pool (e.g.
   * "Remove photos" in the sidebar) instead of that only ever being a
   * local, ephemeral filter on their own device — without this, a removal
   * never reaches the owner, who keeps seeing the photo forever.
   */
  async setCuratedPhotoIdsByShare(token: string, expectedBookId: string, curatedPhotoIds: string[] | null) {
    const { share, userId, bookId, book } = await this.assertShareBook(token, "add_photos");
    this.assertBookMatches(expectedBookId, bookId);

    // The array is set wholesale (not diffed), so — unlike the owner's own
    // route, which can only ever reference its own library through the
    // UI — a guest's token-only request must be checked: every id must
    // already belong to this book's owner, otherwise a crafted request
    // could plant an arbitrary stranger's photoId into the pool and leak
    // its filename/dimensions via getSharedBook.
    if (curatedPhotoIds && curatedPhotoIds.length > 0) {
      const allowed = new Set([
        ...this.collectPhotoIds(book.pages),
        ...(book.curatedPhotoIds ?? []),
        ...(share.uploadedPhotoIds ?? []),
      ]);
      if (curatedPhotoIds.some((id) => !allowed.has(id))) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "One or more photos are not part of this book",
        });
      }
    }

    return this.setCuratedPhotoIds(userId, bookId, curatedPhotoIds);
  }

  /**
   * `insertAfterIndex` is a 0-based index into the CONTENT pages array —
   * e.g. 0 inserts right after the first content page. It maps 1:1 onto DB
   * pageIndex (front cover occupies pageIndex 0), and is clamped against
   * the freshly-fetched page count so a stale client value can't corrupt
   * ordering.
   */
  async addPages(userId: string, bookId: string, count: number, insertAfterIndex: number) {
    const book = await this.booksRepo.findWithPages(bookId);
    if (!book || book.userId !== userId) {
      throw new Error("Not authorized");
    }
    await this.assertBookEditable(book.orderId);

    const contentCount = book.pages.filter((p) => p.pageType === "CONTENT").length;
    const maxPages = (book.product?.specs as { maxPages?: number } | undefined)?.maxPages ?? 128;
    if (contentCount + count > maxPages) {
      throw new Error(`Cannot exceed ${maxPages} pages`);
    }

    const clampedInsertAfter = Math.max(0, Math.min(insertAfterIndex, contentCount));
    const defaultLayoutId = book.product?.template?.pages?.[0] ?? "1photo3";
    await this.booksRepo.addContentPages(bookId, count, defaultLayoutId, clampedInsertAfter);
    return this.booksRepo.findWithPages(bookId);
  }

  /** `contentIndices` are 0-based indices into the CONTENT pages array. */
  async deletePages(userId: string, bookId: string, contentIndices: number[]) {
    const book = await this.booksRepo.findWithPages(bookId);
    if (!book || book.userId !== userId) {
      throw new Error("Not authorized");
    }
    await this.assertBookEditable(book.orderId);

    const contentCount = book.pages.filter((p) => p.pageType === "CONTENT").length;
    const minPages = book.product?.specs?.minPages ?? 24;
    const uniqueIndices = Array.from(new Set(contentIndices)).filter(
      (i) => i >= 0 && i < contentCount,
    );
    if (uniqueIndices.length === 0) return this.booksRepo.findWithPages(bookId);

    if (contentCount - uniqueIndices.length < minPages) {
      throw new Error(`This book must keep at least ${minPages} pages`);
    }

    await this.booksRepo.deleteContentPages(bookId, uniqueIndices);
    return this.booksRepo.findWithPages(bookId);
  }

  async getDraftByAlbum(userId: string, albumId: string) {
    const existing = await this.ordersRepo.findCreatingBookOrderByAlbum(
      userId,
      albumId,
    );
    if (!existing) return null;

    const book = await this.booksRepo.findByOrderId(existing.id);
    if (!book) return null;

    return {
      orderId: existing.id,
      bookId: book.id,
      productId: book.productId,
    };
  }

  async discardDraft(userId: string, albumId: string) {
    const existing = await this.ordersRepo.findCreatingBookOrderByAlbum(
      userId,
      albumId,
    );
    if (!existing) return { success: true };
    if (existing.userId !== userId) {
      throw new Error("Not authorized");
    }
    await this.ordersRepo.delete(existing.id);
    return { success: true };
  }

  // ─── Sharing ────────────────────────────────────────────────────────

  async getShare(userId: string, bookId: string) {
    await this.getById(userId, bookId);
    const share = await this.booksRepo.findShareByBookId(bookId);
    if (share?.expiresAt && share.expiresAt < new Date()) {
      return null;
    }
    // findShareByBookId (Drizzle's findFirst) returns undefined when no
    // share row exists yet — React Query rejects undefined query data
    // outright ("Query data cannot be undefined"), which otherwise surfaces
    // as a console error on every fresh share-settings visit for a book
    // that's never been shared before (same fix as albums.service.ts's
    // identical getShare).
    return share ?? null;
  }

  async createShare(
    userId: string,
    bookId: string,
    expiresAt?: Date,
    permission: SharePermission = "edit",
    canComment = true,
    password?: string | null,
  ) {
    await this.getById(userId, bookId);
    const existingShare = await this.booksRepo.findShareByBookId(bookId);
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
    return this.booksRepo.createShare(bookId, expiresAt, permission, canComment, passwordHash);
  }

  async revokeShare(userId: string, bookId: string) {
    await this.getById(userId, bookId);
    await this.booksRepo.deleteSharesByBookId(bookId);
    return { success: true };
  }

  // ─── Comments ─────────────────────────────────────────────────────────
  // Comments live on the order (OrdersRepo.orderComments), not the book —
  // a single thread per project regardless of product type. Any permission
  // tier (even preview-only) may comment, same as viewing the proof — but
  // gated by the share's own independent canComment toggle, same pattern
  // as AlbumsService's assertCanComment.

  async listSharedComments(token: string) {
    const { share, book } = await this.assertShareBook(token);
    this.assertCanComment(share);
    return this.ordersRepo.findCommentsByOrderId(book.orderId);
  }

  async createSharedComment(
    token: string,
    authorName: string,
    content: string,
    pageIndex?: string | null,
  ) {
    const { share, book } = await this.assertShareBook(token);
    this.assertCanComment(share);
    return this.ordersRepo.createComment({
      orderId: book.orderId,
      authorName,
      authorRole: "client",
      content,
      pageIndex,
    });
  }

  /** BOOK's own Likes tab (BookCommentsView, mirroring PrintCommentsView's
   * photoId-keyed one) — same "works at every permission tier, gated by its
   * own independent canComment toggle" reasoning as
   * OrdersService.toggleSharedFavorite, just against orderFavorites
   * (pageIndex-keyed) instead of orderPhotoFavorites (printInfoItemId-keyed
   * — see that table's own doc comment for why). */
  async getSharedFavoriteCounts(token: string) {
    const { share, book } = await this.assertShareBook(token);
    this.assertCanComment(share);
    return this.ordersRepo.getFavoriteCountsByOrderIdGroupedByPageIndex(book.orderId);
  }

  async getSharedLikers(token: string, pageIndex: string) {
    const { share, book } = await this.assertShareBook(token);
    this.assertCanComment(share);
    return this.ordersRepo.getPageLikers(book.orderId, pageIndex);
  }

  async toggleSharedFavorite(token: string, pageIndex: string, guestId: string, guestName?: string) {
    const { share, book } = await this.assertShareBook(token);
    this.assertCanComment(share);
    const alreadyFavorited = await this.ordersRepo.isPageFavorited(book.orderId, pageIndex, guestId);
    if (alreadyFavorited) {
      await this.ordersRepo.removePageFavorite(book.orderId, pageIndex, guestId);
      return { favorited: false };
    }
    await this.ordersRepo.addPageFavorite(book.orderId, pageIndex, guestId, guestName);
    return { favorited: true };
  }

  private assertCanComment(share: { canComment: boolean }) {
    if (!share.canComment) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This share link doesn't allow commenting",
      });
    }
  }

  async getSharedBook(token: string, guestId?: string, password?: string) {
    const { share, book, userId } = await this.assertShareBook(token);
    await assertSharePassword(token, share.passwordHash, password);

    // Activity feed's own "opened the link" row — once per guest per book
    // (same hasGuestEvent guard OrdersService.getSharedPrint uses, so this
    // query's own poll doesn't spam a new row every tick), only when the
    // owner is a pro (isOwnerPro's own doc comment).
    if (
      guestId &&
      (await this.isOwnerPro(userId)) &&
      !(await this.ordersRepo.hasGuestEvent(book.orderId, guestId, "opened_link"))
    ) {
      await this.ordersRepo.logGuestEvent({
        orderId: book.orderId,
        type: "opened_link",
        guestId,
        permission: share.permission,
      });
    }

    const order = await this.ordersRepo.findById(book.orderId);

    // Photos placed on pages, plus the owner's curated "Choose your photos"
    // pool (if they picked a specific one — null means they explicitly chose
    // unrestricted, which has no bounded equivalent to mirror here, so that
    // case just falls back to page photos rather than exposing the whole
    // library).
    const photoIds = [
      ...new Set([
        ...this.collectPhotoIds(book.pages),
        ...(book.curatedPhotoIds ?? []),
      ]),
    ];
    const signedUrls = await this.photosService.getSignedUrlsForOwner(
      userId,
      photoIds,
      "large",
    );

    const photos = await this.photosRepo.findByIds(photoIds);
    const photoUrls: Record<string, { medium: string }> = {};
    const sharedPhotos: Array<{
      id: string;
      filename: string | null;
      width: number | null;
      height: number | null;
      filesize: number | null;
      previewUrl: string | null;
    }> = [];

    for (const photo of photos) {
      const url = signedUrls[photo.id] ?? null;
      if (url) {
        photoUrls[photo.id] = { medium: url };
      }
      sharedPhotos.push({
        id: photo.id,
        filename: photo.filename,
        width: photo.width,
        height: photo.height,
        filesize: photo.filesize,
        previewUrl: url,
      });
    }

    return {
      book,
      photoUrls,
      photos: sharedPhotos,
      permission: share.permission,
      canComment: share.canComment,
      expiresAt: share.expiresAt,
      orderStatus: order?.status ?? null,
    };
  }

  async getSharedSignedUrl(token: string, photoId: string, size?: string) {
    const { share, book, userId } = await this.assertShareBook(token);
    const allowed = new Set([
      ...this.collectPhotoIds(book.pages),
      ...(book.curatedPhotoIds ?? []),
      ...(share.uploadedPhotoIds ?? []),
    ]);
    if (!allowed.has(photoId)) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Photo not found in this book" });
    }
    const url = await this.photosService.getSignedUrl(userId, photoId, size);
    return { url };
  }

  async updateAllPagesByShare(
    token: string,
    expectedBookId: string,
    frontCover: PageData,
    pages: PageData[],
    backCover: PageData,
    guestId?: string,
    guestName?: string,
  ) {
    const { share, userId, bookId, book } = await this.assertShareBook(token, "add_photos");
    this.assertBookMatches(expectedBookId, bookId);

    if (share.permission === "add_photos") {
      this.assertPhotosOnlyDiff(book.pages, frontCover, pages, backCover);
    }
    await this.assertPhotosOwnedBy(userId, frontCover, pages, backCover);
    this.assertSharedPhotosAllowed(share, book, frontCover, pages, backCover);

    if (guestId && (await this.isOwnerPro(userId))) {
      await this.logSaveActivity(book.orderId, book.pages, frontCover, pages, backCover, guestId, guestName);
    }

    return this.updateAllPages(userId, bookId, frontCover, pages, backCover);
  }

  /** Diffs one page position's persisted state against a Save's incoming
   * PageData, splitting whatever differs into print's own per-item event
   * vocabulary (see orderGuestEvents.ts's own doc comment for the full
   * rationale) rather than a single blanket "edit_page". Returns zero or
   * more events for this one position — a Save can legitimately touch a
   * page's layout *and* crop a photo *and* reword its caption all in one go
   * (framer's autosave batches whatever changed since the last Save), each
   * worth its own row. `existing` is undefined when this position has
   * nothing to diff against (defensive only — every position passed in
   * always has a persisted counterpart by construction); returns no events
   * in that case rather than logging a spurious "changed everything". */
  private diffPagePosition(
    existing: { photos: unknown; texts: unknown; [key: string]: unknown } | undefined,
    incoming: PageData,
    pageIndex: string,
  ): Array<{ type: OrderGuestEventType; pageIndex: string }> {
    if (!existing) return [];
    const events: Array<{ type: OrderGuestEventType; pageIndex: string }> = [];

    const oldLayoutId = existing.layoutId as string | undefined;
    const oldCoverTemplateId = (existing.coverTemplateId as string | null | undefined) ?? null;
    const layoutChanged =
      oldLayoutId !== incoming.layoutId ||
      oldCoverTemplateId !== (incoming.coverTemplateId ?? null);
    if (layoutChanged) events.push({ type: "edit_layout", pageIndex });

    // Slot-by-slot photo diffing only makes sense when the layout (so the
    // slot count/meaning) hasn't also changed this same Save — comparing
    // slot i's "before" against a different layout's slot i "after" would
    // just be noise, not a real add/remove/crop/filter signal.
    if (oldLayoutId === incoming.layoutId) {
      const oldPhotos = (existing.photos as BookPagePhoto[] | null | undefined) ?? [];
      const newPhotos = incoming.photos ?? [];
      let added = false;
      let removed = false;
      let cropped = false;
      let filtered = false;
      for (let i = 0; i < Math.max(oldPhotos.length, newPhotos.length); i++) {
        const o = oldPhotos[i] ?? null;
        const n = newPhotos[i] ?? null;
        if (!o && n) added = true;
        else if (o && !n) removed = true;
        else if (o && n && o.photoId !== n.photoId) {
          // A different photo swapped into the same slot — the old one was
          // effectively removed, the new one effectively added.
          removed = true;
          added = true;
        } else if (o && n) {
          if (JSON.stringify(o.cropInfo ?? null) !== JSON.stringify(n.cropInfo ?? null)) cropped = true;
          if ((o.filter ?? null) !== (n.filter ?? null)) filtered = true;
        }
      }
      if (added) events.push({ type: "add_photo", pageIndex });
      if (removed) events.push({ type: "remove_photo", pageIndex });
      if (cropped) events.push({ type: "edit_crop", pageIndex });
      if (filtered) events.push({ type: "edit_filter", pageIndex });
    }

    const textsChanged = JSON.stringify(existing.texts ?? null) !== JSON.stringify(incoming.texts ?? null);
    const otherStructureChanged = PAGE_STRUCTURE_KEYS.filter(
      (key) => key !== "layoutId" && key !== "coverTemplateId",
    ).some((key) => JSON.stringify(existing[key] ?? null) !== JSON.stringify((incoming as Record<string, unknown>)[key] ?? null));
    if (textsChanged || otherStructureChanged) events.push({ type: "edit_page", pageIndex });

    return events;
  }

  /** Diffs a guest Save's incoming pages against what was persisted right
   * before it. Two whole-book patterns are checked first, since either one
   * would otherwise be misread as a flood of unrelated per-page edits (see
   * orderGuestEvents.ts's own doc comment for both):
   *   - the "Clear" toolbar button (emptyBook) — every position's photos
   *     wiped at once — logs one "clear_all_pages" row instead of one
   *     "remove_photo" per page.
   *   - a Move/Sort-mode reorder — the same set of content pages, just at
   *     different positions — logs one "reorder" row instead of diffing
   *     every shuffled position as if its own content had changed.
   * Short of those two, every page position (front cover / content index /
   * back cover — pageIndex convention per orderGuestEvents.ts) is diffed
   * independently via diffPagePosition above, split into print's own
   * per-item event types rather than one blanket "edit_page". */
  private async logSaveActivity(
    orderId: string,
    existingPages: Array<{
      pageType: "FRONT_COVER" | "CONTENT" | "BACK_COVER";
      pageIndex: number;
      photos: BookPagePhoto[] | null;
      texts: unknown;
      [key: string]: unknown;
    }>,
    frontCover: PageData,
    pages: PageData[],
    backCover: PageData,
    guestId: string,
    guestName?: string,
  ) {
    const existingFront = existingPages.find((p) => p.pageType === "FRONT_COVER");
    const existingContent = existingPages
      .filter((p) => p.pageType === "CONTENT")
      .sort((a, b) => a.pageIndex - b.pageIndex);
    const existingBack = existingPages.find((p) => p.pageType === "BACK_COVER");

    const countPhotos = (photos: unknown) =>
      Array.isArray(photos) ? photos.filter(Boolean).length : 0;

    const oldPhotoCount =
      countPhotos(existingFront?.photos) +
      existingContent.reduce((sum, p) => sum + countPhotos(p.photos), 0) +
      countPhotos(existingBack?.photos);
    const newPhotoCount =
      countPhotos(frontCover.photos) +
      pages.reduce((sum, p) => sum + countPhotos(p.photos), 0) +
      countPhotos(backCover.photos);

    // Requires at least two distinct positions to have gone from "had
    // photos" to "empty" — a single page's own clearPage(pageIndex) clears
    // just that one page, and shouldn't be mislabeled a whole-book clear.
    let clearedPositions = 0;
    if (countPhotos(existingFront?.photos) > 0 && countPhotos(frontCover.photos) === 0) clearedPositions++;
    if (countPhotos(existingBack?.photos) > 0 && countPhotos(backCover.photos) === 0) clearedPositions++;
    if (pages.length === existingContent.length) {
      pages.forEach((incoming, i) => {
        if (countPhotos(existingContent[i]?.photos) > 0 && countPhotos(incoming.photos) === 0) clearedPositions++;
      });
    }
    const isClearAll = oldPhotoCount > 0 && newPhotoCount === 0 && clearedPositions >= 2;

    if (isClearAll) {
      await this.ordersRepo.logGuestEvent({ orderId, type: "clear_all_pages", guestId, guestName });
      return;
    }

    const events: Array<{ type: OrderGuestEventType; pageIndex: string | null }> = [];
    events.push(...this.diffPagePosition(existingFront, frontCover, "frontCover"));
    events.push(...this.diffPagePosition(existingBack, backCover, "backCover"));

    if (pages.length === existingContent.length) {
      // Same page objects (photos/texts/layout all identical), just at
      // different array positions — a pure Move/Sort-mode reorder, not a
      // content edit. Compares each page's own signature (same fields
      // diffPagePosition itself looks at) as a multiset: identical multiset
      // + at least one position differing = a reorder and nothing else.
      const pageSignature = (p: Record<string, unknown>) =>
        JSON.stringify({
          photos: p.photos ?? null,
          texts: p.texts ?? null,
          ...Object.fromEntries(PAGE_STRUCTURE_KEYS.map((key) => [key, p[key] ?? null])),
        });
      const oldSigs = existingContent.map((p) => pageSignature(p));
      const newSigs = pages.map((p) => pageSignature(p as unknown as Record<string, unknown>));
      const samePositionwise = oldSigs.every((sig, i) => sig === newSigs[i]);
      const isReorder =
        !samePositionwise &&
        JSON.stringify([...oldSigs].sort()) === JSON.stringify([...newSigs].sort());

      if (isReorder) {
        events.push({ type: "reorder", pageIndex: null });
      } else {
        pages.forEach((incoming, i) => {
          events.push(...this.diffPagePosition(existingContent[i], incoming, String(i)));
        });
      }
    }

    await Promise.all(
      events.map((e) => this.ordersRepo.logGuestEvent({ orderId, guestId, guestName, ...e })),
    );
  }

  async addPagesByShare(
    token: string,
    expectedBookId: string,
    count: number,
    insertAfterIndex: number,
    guestId?: string,
    guestName?: string,
  ) {
    const { userId, bookId, book } = await this.assertShareBook(token, "edit");
    this.assertBookMatches(expectedBookId, bookId);
    if (guestId && (await this.isOwnerPro(userId))) {
      // pageIndex here is the (0-based, content-index) page the new ones
      // land after — addPages itself clamps this same value into
      // [0, contentCount] before inserting, so this can be off by a little
      // from the *actual* insertion point in the pathological case the
      // clamp kicks in, an acceptable approximation for an activity label.
      await this.ordersRepo.logGuestEvent({
        orderId: book.orderId,
        type: "add_page",
        guestId,
        guestName,
        pageIndex: String(insertAfterIndex),
      });
    }
    return this.addPages(userId, bookId, count, insertAfterIndex);
  }

  async deletePagesByShare(
    token: string,
    expectedBookId: string,
    contentIndices: number[],
    guestId?: string,
    guestName?: string,
  ) {
    const { userId, bookId, book } = await this.assertShareBook(token, "edit");
    this.assertBookMatches(expectedBookId, bookId);
    if (guestId && (await this.isOwnerPro(userId))) {
      // One row for the whole delete, not one per index — pages delete in
      // pairs (DeletePagesOverlay's own UI never lets a guest pick just
      // one), so "deleted Page 5"/"deleted Page 6" as two separate rows
      // both misread as two independent actions and left the client with
      // nothing to point a "Page N" link at (the page is gone by the time
      // the row renders — see ProjectActivityModal's own doc comment on why
      // delete_page never renders one). pageIndex holds every removed
      // page's own pre-deletion content index, comma-joined and sorted
      // ascending, e.g. "5,6".
      await this.ordersRepo.logGuestEvent({
        orderId: book.orderId,
        type: "delete_page",
        guestId,
        guestName,
        pageIndex: [...contentIndices].sort((a, b) => a - b).join(","),
      });
    }
    return this.deletePages(userId, bookId, contentIndices);
  }

  async setPaperFinishByShare(
    token: string,
    expectedBookId: string,
    paperFinish: "matte" | "glossy",
    guestId?: string,
    guestName?: string,
  ) {
    const { userId, bookId, book } = await this.assertShareBook(token, "edit");
    this.assertBookMatches(expectedBookId, bookId);
    if (guestId && (await this.isOwnerPro(userId))) {
      await this.ordersRepo.logGuestEvent({ orderId: book.orderId, type: "change_paper_finish", guestId, guestName });
    }
    return this.setPaperFinish(userId, bookId, paperFinish);
  }

  async setProductByShare(
    token: string,
    expectedBookId: string,
    productId: string,
    guestId?: string,
    guestName?: string,
  ) {
    const { userId, bookId, book } = await this.assertShareBook(token, "edit");
    this.assertBookMatches(expectedBookId, bookId);
    if (guestId && (await this.isOwnerPro(userId))) {
      await this.ordersRepo.logGuestEvent({ orderId: book.orderId, type: "change_product", guestId, guestName });
    }
    return this.setProduct(userId, bookId, productId);
  }

  /**
   * Guest-scoped upload — mirrors `photos.ts`'s `getUploadUrl`/`confirmUpload`
   * but resolves the target `userId` from the share (the book owner) instead
   * of an authenticated session. Uploaded photos land in the owner's own
   * `photos` table like any other upload — the guest never gets visibility
   * into the owner's existing library, they only ever add new rows.
   */
  async getSharedUploadUrl(token: string, filename: string, mimeType: string) {
    const { share, userId } = await this.assertShareBook(token, "add_photos");
    const result = await this.photosService.createUploadUrl(userId, filename, mimeType);
    await this.booksRepo.addShareUploadedPhotoId(share.id, result.photoId);
    return result;
  }

  async confirmSharedUpload(token: string, photoId: string) {
    const { share, userId } = await this.assertShareBook(token, "add_photos");
    if (!(share.uploadedPhotoIds ?? []).includes(photoId)) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Upload not found for this share" });
    }
    const result = await this.photosService.confirmUpload(userId, photoId);
    if (result.photo?.id) {
      await this.booksRepo.addShareUploadedPhotoId(share.id, result.photo.id);
    }
    return result;
  }

  private assertSharedPhotosAllowed(
    share: { uploadedPhotoIds?: string[] },
    book: { pages: Array<{ photos: BookPagePhoto[] | null }>; curatedPhotoIds: string[] | null },
    frontCover: PageData,
    pages: PageData[],
    backCover: PageData,
  ) {
    const allowed = new Set([
      ...this.collectPhotoIds(book.pages),
      ...(book.curatedPhotoIds ?? []),
      ...(share.uploadedPhotoIds ?? []),
    ]);
    const incoming = this.collectPhotoIds([frontCover, ...pages, backCover]);
    if (incoming.some((id) => !allowed.has(id))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "One or more photos are not available to this share" });
    }
  }

  /**
   * Once an order is submitted, its book is locked — for the owner and for
   * anyone holding a share link alike, since `updateAllPagesByShare` etc.
   * delegate into the same mutation methods this guards. Sharing/viewing
   * stays available; only content edits are blocked.
   */
  private async assertBookEditable(orderId: string) {
    const order = await this.ordersRepo.findById(orderId);
    if (!order || order.status !== "CREATING") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This book has been submitted and can no longer be edited",
      });
    }
  }

  private assertBookMatches(expectedBookId: string, actualBookId: string) {
    if (expectedBookId !== actualBookId) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Book mismatch" });
    }
  }

  private async assertShareBook(
    token: string,
    minPermission: SharePermission = "preview",
  ) {
    const share = await this.booksRepo.findShareByToken(token);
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
    await this.usersRepo.assertSharesAllowed(share.book.userId);
    return {
      share,
      book: share.book,
      userId: share.book.userId,
      bookId: share.book.id,
    };
  }

  /** Shared-route guard used before every token-scoped operation. */
  async assertShareAccess(token: string, password?: string): Promise<void> {
    const { share } = await this.assertShareBook(token);
    await assertSharePassword(token, share.passwordHash, password);
  }

  /** Guest activity (orderGuestEvents) only ever surfaces back through
   * ProProjectsPage's own Activity item / PrintBookView's own Activity
   * button, both pro-only (ProRoute) — a regular consumer's own book has
   * nowhere any owner could ever see this data, so there's no point
   * writing it. Same helper OrdersService uses for the identical reasoning
   * on the print side, duplicated here rather than shared since the two
   * services have no common base to hang it on. */
  private async isOwnerPro(userId: string): Promise<boolean> {
    const user = await this.usersRepo.findById(userId);
    return user?.role === "pro";
  }

  /**
   * `add_photos` guests may change which photo sits in which slot and
   * reword a page's text — page count, order, layout, and all styling
   * (font/colour/paper finish/etc.) must stay byte-identical to what's
   * already saved. Pages are matched purely by array position (there's no
   * stable id on the wire), so this also catches an attempted reorder:
   * swapping two pages' content between positions changes their
   * non-photo/non-text fields at that position, which trips this check.
   * Throws (rejecting the whole batch, no partial apply) on any violation.
   */
  private assertPhotosOnlyDiff(
    existingPages: Array<{
      pageType: "FRONT_COVER" | "CONTENT" | "BACK_COVER";
      pageIndex: number;
      photos: BookPagePhoto[] | null;
      [key: string]: unknown;
    }>,
    frontCover: PageData,
    pages: PageData[],
    backCover: PageData,
  ) {
    const forbidden = () => {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "This link can only add or remove photos, not restructure the book",
      });
    };

    const existingFront = existingPages.find((p) => p.pageType === "FRONT_COVER");
    const existingContent = existingPages
      .filter((p) => p.pageType === "CONTENT")
      .sort((a, b) => a.pageIndex - b.pageIndex);
    const existingBack = existingPages.find((p) => p.pageType === "BACK_COVER");
    if (!existingFront || !existingBack) forbidden();
    if (pages.length !== existingContent.length) forbidden();

    const assertUnchangedExceptPhotos = (
      existing: { photos: BookPagePhoto[] | null; [key: string]: unknown },
      incoming: PageData,
    ) => {
      for (const key of PAGE_STRUCTURE_KEYS) {
        if (JSON.stringify(existing[key] ?? null) !== JSON.stringify(incoming[key] ?? null)) {
          forbidden();
        }
      }
      // Deliberately no length check on `photos`: an untouched page can be
      // stored as `[]` even though its (unchanged) layout has slots — e.g.
      // `1photo3` with nothing placed yet — so array length isn't a stable
      // signal of "slot count changed". The layout itself (checked above,
      // via PAGE_STRUCTURE_KEYS) is what actually determines the slot count.
    };

    assertUnchangedExceptPhotos(existingFront!, frontCover);
    existingContent.forEach((p, i) => assertUnchangedExceptPhotos(p, pages[i]));
    assertUnchangedExceptPhotos(existingBack!, backCover);
  }

  /**
   * Every photoId a share-link request references must already belong to
   * the book's owner — otherwise an anonymous guest could reference an
   * arbitrary photoId belonging to a different user and have it baked into
   * someone else's book/printed PDF. `updateAllPages` itself never checked
   * this (only relevant now that an anonymous, token-only caller can reach
   * it), so it's enforced here at the share boundary.
   */
  private async assertPhotosOwnedBy(
    userId: string,
    frontCover: PageData,
    pages: PageData[],
    backCover: PageData,
  ) {
    const photoIds = new Set<string>();
    for (const page of [frontCover, ...pages, backCover]) {
      for (const slot of page.photos) {
        if (slot?.photoId) photoIds.add(slot.photoId);
      }
    }
    if (photoIds.size === 0) return;

    const photos = await this.photosRepo.findByIds([...photoIds]);
    const foundIds = new Map(photos.map((p) => [p.id, p.userId]));
    for (const id of photoIds) {
      if (foundIds.get(id) !== userId) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "One or more photos in this request are not part of this book",
        });
      }
    }
  }

  private collectPhotoIds(pages: Array<{ photos: BookPagePhoto[] | null }>) {
    const ids = new Set<string>();
    for (const page of pages) {
      for (const slot of page.photos ?? []) {
        if (slot?.photoId) ids.add(slot.photoId);
      }
    }
    return [...ids];
  }
}
