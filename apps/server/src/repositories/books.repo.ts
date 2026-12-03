import { db, eq, and, asc, gte, inArray, sql, desc } from "@photos/db";
import { books, bookPages, bookShares } from "@photos/db/schema";
import type { BookPagePhoto, SharePermission } from "@photos/db/schema";
import { nanoid } from "../lib/id";

export type PageData = {
  layoutId: string;
  photos: BookPagePhoto[];
  texts: string[];
  colors: string[];
  backgrounds: string[];
  coverTemplateId: string | null;
  backgroundTexture: string | null;
  fontFamily: string | null;
  fontSize: string | null;
  textColor: string | null;
  fontWeight: string | null;
  fontStyle: string | null;
  textShadow: string | null;
  textOverlayColor: string | null;
  textOverlayPadding: string | null;
  textOverlayOpacity: string | null;
  textOverlayWidth: string | null;
};

export class BooksRepo {
  async findById(id: string) {
    return db.query.books.findFirst({ where: eq(books.id, id) });
  }

  async findByOrderId(orderId: string) {
    return db.query.books.findFirst({ where: eq(books.orderId, orderId) });
  }

  /** Batched `findByOrderId` — for surfacing per-project book data (e.g.
   * share status) across a whole projects list in one query instead of N. */
  async findByOrderIds(orderIds: string[]) {
    if (orderIds.length === 0) return [];
    return db.query.books.findMany({ where: inArray(books.orderId, orderIds) });
  }

  async findByUserId(userId: string) {
    return db.query.books.findMany({
      where: eq(books.userId, userId),
      orderBy: [desc(books.updatedAt)],
      with: {
        order: { with: { client: true } },
        product: true,
      },
    });
  }

  async findWithPages(id: string) {
    return db.query.books.findFirst({
      where: eq(books.id, id),
      with: {
        pages: { orderBy: [asc(bookPages.pageIndex)] },
        product: true,
      },
    });
  }

  async findByOrderIdWithPages(orderId: string) {
    return db.query.books.findFirst({
      where: eq(books.orderId, orderId),
      with: {
        pages: { orderBy: [asc(bookPages.pageIndex)] },
        product: true,
      },
    });
  }

  async create(data: { userId: string; orderId: string; productId: string }) {
    const [book] = await db
      .insert(books)
      .values({ id: nanoid(), ...data })
      .returning();
    return book;
  }

  async createPages(
    bookId: string,
    pages: Array<{
      pageType: "FRONT_COVER" | "CONTENT" | "BACK_COVER";
      pageIndex: number;
      layoutId: string;
      texts?: string[];
    }>,
  ) {
    await db.insert(bookPages).values(
      pages.map((page) => ({
        id: nanoid(),
        bookId,
        ...page,
        photos: [],
        texts: page.texts ?? [],
        colors: [],
        backgrounds: [],
        coverTemplateId: null,
        backgroundTexture: null,
        fontFamily: null,
        fontSize: null,
        textColor: null,
        fontWeight: null,
        fontStyle: null,
        textShadow: null,
        textOverlayColor: null,
        textOverlayPadding: null,
        textOverlayOpacity: null,
        textOverlayWidth: null,
      })),
    );
  }

  async updatePage(bookId: string, pageIndex: number, data: PageData) {
    await db.transaction(async (tx) => {
      await tx
        .update(bookPages)
        .set({ ...data, updatedAt: new Date() })
        .where(
          and(eq(bookPages.bookId, bookId), eq(bookPages.pageIndex, pageIndex)),
        );
      // Page content lives on `book_pages`, not `books` — without also
      // touching the parent row's `updatedAt`, this edit is invisible to
      // anyone polling `books.updatedAt` for "did this book change"
      // (SharedBookPage.tsx / PrintBook.tsx's "updated elsewhere" notice).
      await tx.update(books).set({ updatedAt: new Date() }).where(eq(books.id, bookId));
    });
  }

  async updateAllPages(
    bookId: string,
    front: PageData,
    pages: PageData[],
    back: PageData,
  ) {
    await db.transaction(async (tx) => {
      // Front cover
      await tx
        .update(bookPages)
        .set({ ...front, updatedAt: new Date() })
        .where(
          and(eq(bookPages.bookId, bookId), eq(bookPages.pageIndex, 0)),
        );

      // Content pages
      for (let i = 0; i < pages.length; i++) {
        await tx
          .update(bookPages)
          .set({ ...pages[i], updatedAt: new Date() })
          .where(
            and(
              eq(bookPages.bookId, bookId),
              eq(bookPages.pageIndex, i + 1),
            ),
          );
      }

      // Back cover
      await tx
        .update(bookPages)
        .set({ ...back, updatedAt: new Date() })
        .where(
          and(
            eq(bookPages.bookId, bookId),
            eq(bookPages.pageIndex, pages.length + 1),
          ),
        );

      // Same reasoning as updatePage above — page content changes must
      // also bump the parent book's own `updatedAt` for the "updated
      // elsewhere" poll (either direction: owner↔guest) to see them.
      await tx.update(books).set({ updatedAt: new Date() }).where(eq(books.id, bookId));
    });
  }

  async delete(id: string) {
    await db.delete(books).where(eq(books.id, id));
  }

  /** Copies a book (and all its pages) onto a different, already-created order. */
  async duplicateForOrder(bookId: string, newOrderId: string) {
    const original = await this.findWithPages(bookId);
    if (!original) return null;

    const [book] = await db
      .insert(books)
      .values({
        id: nanoid(),
        userId: original.userId,
        orderId: newOrderId,
        productId: original.productId,
        paperFinish: original.paperFinish,
        paperFinishConfirmed: original.paperFinishConfirmed,
      })
      .returning();

    if (original.pages.length > 0) {
      await db.insert(bookPages).values(
        original.pages.map((page) => ({
          id: nanoid(),
          bookId: book.id,
          pageType: page.pageType,
          pageIndex: page.pageIndex,
          layoutId: page.layoutId,
          photos: page.photos,
          texts: page.texts,
          colors: page.colors,
          backgrounds: page.backgrounds,
          coverTemplateId: page.coverTemplateId,
          backgroundTexture: page.backgroundTexture,
          fontFamily: page.fontFamily,
          fontSize: page.fontSize,
          textColor: page.textColor,
          fontWeight: page.fontWeight,
          fontStyle: page.fontStyle,
          textShadow: page.textShadow,
          textOverlayColor: page.textOverlayColor,
          textOverlayPadding: page.textOverlayPadding,
          textOverlayOpacity: page.textOverlayOpacity,
          textOverlayWidth: page.textOverlayWidth,
        })),
      );
    }

    return book;
  }

  async setPaperFinish(bookId: string, paperFinish: "matte" | "glossy") {
    await db
      .update(books)
      .set({ paperFinish, paperFinishConfirmed: true, updatedAt: new Date() })
      .where(eq(books.id, bookId));
  }

  /** Swaps binding (hardcover/softcover) while keeping the same page shape —
   * see BooksService.setProduct, which enforces the shape stays fixed. */
  async setProduct(bookId: string, productId: string) {
    await db
      .update(books)
      .set({ productId, updatedAt: new Date() })
      .where(eq(books.id, bookId));
  }

  async setCuratedPhotoIds(bookId: string, curatedPhotoIds: string[] | null) {
    await db
      .update(books)
      .set({ curatedPhotoIds, updatedAt: new Date() })
      .where(eq(books.id, bookId));
  }

  /**
   * Inserts `count` blank content pages right after `insertAfterPageIndex`
   * (DB pageIndex semantics — 0 is the front cover), shifting every page
   * that comes after it (later content pages + the back cover) forward to
   * make room. Passing the current last content pageIndex behaves like a
   * plain append.
   */
  async addContentPages(
    bookId: string,
    count: number,
    defaultLayoutId: string,
    insertAfterPageIndex: number,
  ) {
    await db.transaction(async (tx) => {
      await tx
        .update(bookPages)
        .set({ pageIndex: sql`${bookPages.pageIndex} + ${count}`, updatedAt: new Date() })
        .where(
          and(
            eq(bookPages.bookId, bookId),
            gte(bookPages.pageIndex, insertAfterPageIndex + 1),
          ),
        );

      await tx.insert(bookPages).values(
        Array.from({ length: count }, (_, i) => ({
          id: nanoid(),
          bookId,
          pageType: "CONTENT" as const,
          pageIndex: insertAfterPageIndex + 1 + i,
          layoutId: defaultLayoutId,
          photos: [],
          texts: [],
          colors: [],
          backgrounds: [],
          coverTemplateId: null,
          backgroundTexture: null,
          fontFamily: null,
          fontSize: null,
          textColor: null,
          fontWeight: null,
          fontStyle: null,
          textShadow: null,
          textOverlayColor: null,
          textOverlayPadding: null,
          textOverlayOpacity: null,
          textOverlayWidth: null,
        })),
      );

      await tx.update(books).set({ updatedAt: new Date() }).where(eq(books.id, bookId));
    });
  }

  /**
   * Deletes the CONTENT pages at the given 0-based content-array indices
   * (can be non-contiguous) and renumbers every remaining page (later
   * content pages + the back cover) so pageIndex stays gap-free.
   */
  async deleteContentPages(bookId: string, contentIndices: number[]) {
    const dbPageIndicesToDelete = contentIndices.map((i) => i + 1);

    await db.transaction(async (tx) => {
      await tx
        .delete(bookPages)
        .where(
          and(
            eq(bookPages.bookId, bookId),
            eq(bookPages.pageType, "CONTENT"),
            inArray(bookPages.pageIndex, dbPageIndicesToDelete),
          ),
        );

      const remaining = await tx.query.bookPages.findMany({
        where: and(eq(bookPages.bookId, bookId), sql`${bookPages.pageType} != 'FRONT_COVER'`),
        orderBy: [asc(bookPages.pageIndex)],
      });

      const remainingContent = remaining.filter((p) => p.pageType === "CONTENT");
      const backCover = remaining.find((p) => p.pageType === "BACK_COVER");

      for (let i = 0; i < remainingContent.length; i++) {
        const newIndex = i + 1;
        if (remainingContent[i].pageIndex !== newIndex) {
          await tx
            .update(bookPages)
            .set({ pageIndex: newIndex, updatedAt: new Date() })
            .where(eq(bookPages.id, remainingContent[i].id));
        }
      }

      if (backCover) {
        const newBackIndex = remainingContent.length + 1;
        if (backCover.pageIndex !== newBackIndex) {
          await tx
            .update(bookPages)
            .set({ pageIndex: newBackIndex, updatedAt: new Date() })
            .where(eq(bookPages.id, backCover.id));
        }
      }

      await tx.update(books).set({ updatedAt: new Date() }).where(eq(books.id, bookId));
    });
  }

  // ─── Book Shares ─────────────────────────────────────────────────────

  async findShareByBookId(bookId: string) {
    return db.query.bookShares.findFirst({
      where: eq(bookShares.bookId, bookId),
      orderBy: [desc(bookShares.createdAt)],
    });
  }

  /** Batched `findShareByBookId` (there's at most one live share per book —
   * createShare atomically replaces any prior row) for a projects list.
   * Expired shares are filtered out, same as BooksService.getShare. */
  async findSharesByBookIds(bookIds: string[]) {
    if (bookIds.length === 0) return new Map<string, typeof bookShares.$inferSelect>();

    const rows = await db.query.bookShares.findMany({
      where: inArray(bookShares.bookId, bookIds),
    });

    const now = new Date();
    return new Map(
      rows
        .filter((row) => !row.expiresAt || row.expiresAt >= now)
        .map((row) => [row.bookId, row]),
    );
  }

  async createShare(
    bookId: string,
    expiresAt?: Date,
    permission?: SharePermission,
    canComment?: boolean,
    passwordHash?: string | null,
  ) {
    const token = nanoid(32);
    const id = nanoid();
    const [share] = await db
      .insert(bookShares)
      .values({ id, bookId, token, expiresAt, permission, canComment, passwordHash, uploadedPhotoIds: [] })
      .onConflictDoUpdate({
        target: bookShares.bookId,
        set: { id, token, expiresAt, permission, canComment, passwordHash, uploadedPhotoIds: [], createdAt: new Date() },
      })
      .returning();
    return share;
  }

  async addShareUploadedPhotoId(id: string, photoId: string) {
    await db
      .update(bookShares)
      .set({
        uploadedPhotoIds: sql`CASE
          WHEN ${bookShares.uploadedPhotoIds} @> ${JSON.stringify([photoId])}::jsonb
          THEN ${bookShares.uploadedPhotoIds}
          ELSE ${bookShares.uploadedPhotoIds} || ${JSON.stringify([photoId])}::jsonb
        END`,
      })
      .where(eq(bookShares.id, id));
  }

  async findShareByToken(token: string) {
    return db.query.bookShares.findFirst({
      where: eq(bookShares.token, token),
      with: {
        book: {
          with: {
            pages: { orderBy: [asc(bookPages.pageIndex)] },
            product: true,
          },
        },
      },
    });
  }

  async deleteSharesByBookId(bookId: string) {
    await db.delete(bookShares).where(eq(bookShares.bookId, bookId));
  }
}
