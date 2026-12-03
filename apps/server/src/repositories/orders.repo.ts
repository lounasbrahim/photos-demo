import { db, eq, ne, and, sql, isNotNull, desc, asc, inArray } from "@photos/db";
import {
  orders,
  orderFulfillment,
  albumOrders,
  orderShares,
  orderComments,
  printInfos,
  printInfoItems,
  orderPhotoFavorites,
  orderFavorites,
  orderGuestEvents,
  type StatusHistoryEntry,
  type ShipToAddress,
  type CommentAuthorRole,
  type SharePermission,
  type OrderGuestEventType,
} from "@photos/db/schema";
import { nanoid } from "../lib/id";

export class OrdersRepo {
  async findById(id: string) {
    return db.query.orders.findFirst({ where: eq(orders.id, id) });
  }

  async findByIdWithRelations(id: string) {
    return db.query.orders.findFirst({
      where: eq(orders.id, id),
      with: {
        product: true,
        fulfillment: true,
        album: true,
      },
    });
  }

  async findByUserId(userId: string) {
    return db.query.orders.findMany({
      where: eq(orders.userId, userId),
      with: { product: true, fulfillment: true, album: true, client: true },
      orderBy: (orders, { desc }) => [desc(orders.createdAt)],
    });
  }

  async findClientProjectsByUserId(userId: string) {
    return db.query.orders.findMany({
      where: and(eq(orders.userId, userId), isNotNull(orders.clientId)),
      // `shares` covers PHOTO_PRINT projects directly (orderShares, keyed by
      // order id). BOOK projects share via bookShares (keyed by book id
      // instead) — there's no orders→books relation to pull those in here,
      // so ProService.listProjects merges those in separately.
      with: { product: true, album: true, client: true, shares: true },
      orderBy: [desc(orders.updatedAt)],
    });
  }

  /** Just the titles (not full rows), scoped to client projects only (same
   * isNotNull(clientId) filter as findClientProjectsByUserId — a pro's own
   * personal orders/prints aren't "projects" in this sense and shouldn't
   * factor into the collision check). Cheap existence check for
   * ProService's own uniqueness enforcement on create/rename (see
   * makeUniqueTitle). excludeOrderId lets a rename check against every
   * *other* project without flagging its own current title as a collision
   * against itself. Titles can be null (older/product-only rows) — those
   * are dropped, not coerced, so they can't collide with anything. */
  async findClientProjectTitlesByUserId(
    userId: string,
    excludeOrderId?: string,
  ): Promise<string[]> {
    const rows = await db
      .select({ title: orders.title })
      .from(orders)
      .where(
        excludeOrderId
          ? and(eq(orders.userId, userId), isNotNull(orders.clientId), ne(orders.id, excludeOrderId))
          : and(eq(orders.userId, userId), isNotNull(orders.clientId)),
      );
    return rows
      .map((row) => row.title)
      .filter((title): title is string => title != null);
  }

  async countByClientId(userId: string, clientId: string) {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .where(and(eq(orders.userId, userId), eq(orders.clientId, clientId)));
    return row?.count ?? 0;
  }

  async countByClientIds(userId: string, clientIds: string[]) {
    if (clientIds.length === 0) return new Map<string, number>();

    const rows = await db
      .select({
        clientId: orders.clientId,
        count: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(and(eq(orders.userId, userId), inArray(orders.clientId, clientIds)))
      .groupBy(orders.clientId);

    return new Map(
      rows
        .filter((row): row is { clientId: string; count: number } => row.clientId != null)
        .map((row) => [row.clientId, row.count]),
    );
  }

  async findClientProjectById(userId: string, orderId: string) {
    return db.query.orders.findFirst({
      where: and(
        eq(orders.id, orderId),
        eq(orders.userId, userId),
        isNotNull(orders.clientId),
      ),
      with: { product: true, album: true, client: true },
    });
  }

  async create(data: {
    userId: string;
    albumId?: string;
    productId?: string;
    clientId?: string;
    title?: string;
  }) {
    const [order] = await db
      .insert(orders)
      .values({
        id: nanoid(),
        ...data,
        status: "CREATING",
        statusHistory: [],
      })
      .returning();
    return order;
  }

  async updateStatus(id: string, status: string, error?: string) {
    const order = await this.findById(id);
    if (!order) throw new Error("Order not found");

    const historyEntry: StatusHistoryEntry = {
      status,
      timestamp: new Date().toISOString(),
      ...(error && { error }),
    };

    const history = [...(order.statusHistory ?? []), historyEntry];

    await db
      .update(orders)
      .set({
        status: status as any,
        statusHistory: history,
        updatedAt: new Date(),
        ...(error && { errorMessage: error }),
      })
      .where(eq(orders.id, id));
  }

  async setShipTo(id: string, shipTo: ShipToAddress) {
    await db
      .update(orders)
      .set({ shipTo, updatedAt: new Date() })
      .where(eq(orders.id, id));
  }

  async setProduct(id: string, productId: string) {
    await db
      .update(orders)
      .set({ productId, updatedAt: new Date() })
      .where(eq(orders.id, id));
  }

  async setCost(id: string, cost: number) {
    await db
      .update(orders)
      .set({ cost, updatedAt: new Date() })
      .where(eq(orders.id, id));
  }

  async setQuantity(id: string, quantity: number) {
    await db
      .update(orders)
      .set({ quantity, updatedAt: new Date() })
      .where(eq(orders.id, id));
  }

  async updateTitle(id: string, title: string) {
    const [updated] = await db
      .update(orders)
      .set({ title, updatedAt: new Date() })
      .where(eq(orders.id, id))
      .returning();
    return updated ?? null;
  }

  async incrementRetryCount(id: string) {
    await db
      .update(orders)
      .set({
        retryCount: sql`coalesce(${orders.retryCount}, 0) + 1`,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, id));
  }

  async delete(id: string) {
    await db.delete(orders).where(eq(orders.id, id));
  }

  /** Delete only draft (CREATING) orders for an album — confirmed/processed orders are kept. */
  async deleteDraftsByAlbumId(albumId: string) {
    await db
      .delete(orders)
      .where(and(eq(orders.albumId, albumId), eq(orders.status, "CREATING")));
  }

  /** Any order (regardless of status) still referencing this album — used
   * to block deleting an album directly while a pro's client project still
   * points at it. */
  async findByAlbumId(albumId: string) {
    return db.query.orders.findFirst({ where: eq(orders.albumId, albumId) });
  }

  // ─── Fulfillment ─────────────────────────────────────────────────────

  async createFulfillment(data: { orderId: string; providerId: string }) {
    const [fulfillment] = await db
      .insert(orderFulfillment)
      .values({ id: nanoid(), ...data })
      .returning();
    return fulfillment;
  }

  async updateFulfillment(
    orderId: string,
    data: Partial<{
      providerOrderId: string;
      providerStatus: string;
      providerResponse: unknown;
      submittedAt: Date;
      lastWebhookAt: Date;
    }>,
  ) {
    await db
      .update(orderFulfillment)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(orderFulfillment.orderId, orderId));
  }

  async findFulfillmentByProviderOrderId(
    providerId: string,
    providerOrderId: string,
  ) {
    return db.query.orderFulfillment.findFirst({
      where: and(
        eq(orderFulfillment.providerId, providerId),
        eq(orderFulfillment.providerOrderId, providerOrderId),
      ),
    });
  }

  // ─── Album Orders ────────────────────────────────────────────────────

  async createAlbumOrder(userId: string, albumId: string, orderId: string) {
    await db.insert(albumOrders).values({
      id: nanoid(),
      userId,
      albumId,
      orderId,
    });
  }

  /** Find an existing CREATING order that has a book for the given album. */
  async findCreatingBookOrderByAlbum(userId: string, albumId: string) {
    return db.query.orders.findFirst({
      where: and(
        eq(orders.userId, userId),
        eq(orders.status, "CREATING"),
        eq(orders.albumId, albumId),
      ),
    });
  }

  // ─── Order Shares ────────────────────────────────────────────────────

  async findShareByOrderId(orderId: string) {
    return db.query.orderShares.findFirst({
      where: eq(orderShares.orderId, orderId),
      orderBy: [desc(orderShares.createdAt)],
    });
  }

  async createShare(
    orderId: string,
    expiresAt?: Date,
    permission?: SharePermission,
    canComment?: boolean,
    passwordHash?: string | null,
  ) {
    const token = nanoid(32);
    const id = nanoid();
    const [share] = await db
      .insert(orderShares)
      .values({ id, orderId, token, expiresAt, permission, canComment, passwordHash, uploadedPhotoIds: [] })
      .onConflictDoUpdate({
        target: orderShares.orderId,
        set: { id, token, expiresAt, permission, canComment, passwordHash, uploadedPhotoIds: [], createdAt: new Date() },
      })
      .returning();
    return share;
  }

  async addShareUploadedPhotoId(id: string, photoId: string) {
    await db
      .update(orderShares)
      .set({
        uploadedPhotoIds: sql`CASE
          WHEN ${orderShares.uploadedPhotoIds} @> ${JSON.stringify([photoId])}::jsonb
          THEN ${orderShares.uploadedPhotoIds}
          ELSE ${orderShares.uploadedPhotoIds} || ${JSON.stringify([photoId])}::jsonb
        END`,
      })
      .where(eq(orderShares.id, id));
  }

  async findShareByToken(token: string) {
    return db.query.orderShares.findFirst({
      where: eq(orderShares.token, token),
      with: {
        order: {
          with: {
            product: true,
          },
        },
      },
    });
  }

  async deleteSharesByOrderId(orderId: string) {
    await db.delete(orderShares).where(eq(orderShares.orderId, orderId));
  }

  // ─── Order Comments ──────────────────────────────────────────────────

  async findCommentsByOrderId(orderId: string) {
    return db.query.orderComments.findMany({
      where: eq(orderComments.orderId, orderId),
      orderBy: [asc(orderComments.createdAt)],
    });
  }

  /** One print's own thread — pageIndex holds a photoId for print orders
   * (see comments.ts's own doc comment). Powers the shared print page's
   * per-card comment panel, so a guest only ever sees *this* print's
   * comments, not the whole order's thread. */
  async findCommentsByOrderIdAndPageIndex(orderId: string, pageIndex: string) {
    return db.query.orderComments.findMany({
      where: and(eq(orderComments.orderId, orderId), eq(orderComments.pageIndex, pageIndex)),
      orderBy: [asc(orderComments.createdAt)],
    });
  }

  /** Client-authored, per-photo comments across *every* order this user
   * owns, newest first — powers ProDashboardHome's own cross-project
   * activity feed (OrdersService.getRecentActivity), unlike
   * findCommentsByOrderId's single-order scope. Same authorRole/pageIndex
   * filter as OrdersService.getActivity's own comment half, just not
   * scoped to one orderId. */
  async getRecentCommentsForUser(userId: string, limit: number) {
    return db
      .select({
        orderId: orderComments.orderId,
        authorName: orderComments.authorName,
        pageIndex: orderComments.pageIndex,
        createdAt: orderComments.createdAt,
      })
      .from(orderComments)
      .innerJoin(orders, eq(orderComments.orderId, orders.id))
      .where(
        and(
          eq(orders.userId, userId),
          eq(orderComments.authorRole, "client"),
          isNotNull(orderComments.pageIndex),
        ),
      )
      .orderBy(desc(orderComments.createdAt))
      .limit(limit);
  }

  /** Batch version — one grouped query for every order at once, same
   * pattern as countByClientIds above. Powers ProProjectsPage's "Comments"
   * menu item badge (ProService.listProjects), which needs this for every
   * card in the list, not just one project at a time. Comments live on the
   * order row for both product types (ProjectCommentsModal always queries
   * by orderId, book or print) — no separate book-side table to merge in
   * here the way bookShares needed for the share badge. */
  async getCommentCountsByOrderIds(orderIds: string[]): Promise<Map<string, number>> {
    if (orderIds.length === 0) return new Map();
    const rows = await db
      .select({ orderId: orderComments.orderId, count: sql<number>`count(*)::int` })
      .from(orderComments)
      .where(inArray(orderComments.orderId, orderIds))
      .groupBy(orderComments.orderId);
    return new Map(rows.map((row) => [row.orderId, row.count]));
  }

  /** Powers ProProjectsPage's own "Activity" menu item badge — same total
   * OrdersService.getActivity/getRecentActivity count for one/every order
   * (client comments + guest favorites (print's orderPhotoFavorites and
   * book's own orderFavorites, excluding the pro's own toggleFavoriteAsPro
   * likes from both) + every orderGuestEvents row — that last one is
   * genuinely shared between both product types, unlike the two favorite
   * tables), just grouped per orderId instead of merged into a flat list.
   * A PHOTO_PRINT orderId resolves to 0 against orderFavorites (and vice
   * versa a BOOK orderId against orderPhotoFavorites) since a book/print
   * order's own rows only ever land in its own table — harmless, no need
   * to filter which orderIds are which product type first. */
  async getActivityCountsByOrderIds(
    orderIds: string[],
    excludeGuestId: string,
  ): Promise<Map<string, number>> {
    if (orderIds.length === 0) return new Map();
    const [commentRows, printFavoriteRows, bookFavoriteRows, eventRows] = await Promise.all([
      db
        .select({ orderId: orderComments.orderId, count: sql<number>`count(*)::int` })
        .from(orderComments)
        .where(
          and(
            inArray(orderComments.orderId, orderIds),
            eq(orderComments.authorRole, "client"),
            isNotNull(orderComments.pageIndex),
          ),
        )
        .groupBy(orderComments.orderId),
      db
        .select({ orderId: printInfos.orderId, count: sql<number>`count(*)::int` })
        .from(orderPhotoFavorites)
        .innerJoin(printInfoItems, eq(orderPhotoFavorites.printInfoItemId, printInfoItems.id))
        .innerJoin(printInfos, eq(printInfoItems.printInfoId, printInfos.id))
        .where(
          and(inArray(printInfos.orderId, orderIds), ne(orderPhotoFavorites.guestId, excludeGuestId)),
        )
        .groupBy(printInfos.orderId),
      db
        .select({ orderId: orderFavorites.orderId, count: sql<number>`count(*)::int` })
        .from(orderFavorites)
        .where(
          and(inArray(orderFavorites.orderId, orderIds), ne(orderFavorites.guestId, excludeGuestId)),
        )
        .groupBy(orderFavorites.orderId),
      db
        .select({ orderId: orderGuestEvents.orderId, count: sql<number>`count(*)::int` })
        .from(orderGuestEvents)
        .where(inArray(orderGuestEvents.orderId, orderIds))
        .groupBy(orderGuestEvents.orderId),
    ]);
    const counts = new Map<string, number>();
    const add = (rows: { orderId: string; count: number }[]) => {
      for (const row of rows) counts.set(row.orderId, (counts.get(row.orderId) ?? 0) + row.count);
    };
    add(commentRows);
    add(printFavoriteRows);
    add(bookFavoriteRows);
    add(eventRows);
    return counts;
  }

  async createComment(data: {
    orderId: string;
    authorName: string;
    authorRole: CommentAuthorRole;
    content: string;
    // Book editor's PageIndex (a page number, or "frontCover"/"backCover")
    // stringified — null/omitted for a general, non-page-scoped comment.
    // For print orders this holds a photoId instead (see comments.ts's own
    // doc comment).
    pageIndex?: string | null;
    // Null for the pro's own authenticated comments — only ever set for a
    // guest-authored one (see createSharedPhotoComment), so
    // getCommentedPhotoIdsByOrderAndGuest can find it back.
    guestId?: string | null;
  }) {
    const [comment] = await db
      .insert(orderComments)
      .values({ id: nanoid(), ...data })
      .returning();
    return comment;
  }

  // ─── Order Photo Feedback (per print-card favorites + comments) ───────
  // Mirrors AlbumsRepo's own photoFavorites/photoComments methods one-for-
  // one, just keyed by printInfoItemId (one specific print *card*) instead
  // of a bare photoId — see orderPhotoFeedback.ts's own doc comment for why
  // (the same source photo can back more than one card in one order, each
  // with its own crop/border/layout, so photoId alone isn't a unique key
  // here the way it is for one photo in one album).

  async isPhotoFavorited(printInfoItemId: string, guestId: string): Promise<boolean> {
    const rows = await db
      .select({ id: orderPhotoFavorites.id })
      .from(orderPhotoFavorites)
      .where(
        and(
          eq(orderPhotoFavorites.printInfoItemId, printInfoItemId),
          eq(orderPhotoFavorites.guestId, guestId),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async addFavorite(printInfoItemId: string, guestId: string, guestName?: string) {
    await db.insert(orderPhotoFavorites).values({ id: nanoid(), printInfoItemId, guestId, guestName });
  }

  async removeFavorite(printInfoItemId: string, guestId: string) {
    await db
      .delete(orderPhotoFavorites)
      .where(
        and(
          eq(orderPhotoFavorites.printInfoItemId, printInfoItemId),
          eq(orderPhotoFavorites.guestId, guestId),
        ),
      );
  }

  /** Who favorited one print card, newest first — powers PhotoLikersPanel. */
  async getPhotoLikers(printInfoItemId: string) {
    return db
      .select({
        guestId: orderPhotoFavorites.guestId,
        guestName: orderPhotoFavorites.guestName,
        createdAt: orderPhotoFavorites.createdAt,
      })
      .from(orderPhotoFavorites)
      .where(eq(orderPhotoFavorites.printInfoItemId, printInfoItemId))
      .orderBy(desc(orderPhotoFavorites.createdAt));
  }

  /** This guest's own favorited card ids for one order — favorites are
   * keyed by printInfoItemId directly (no orderId column on the table
   * itself, see orderPhotoFeedback.ts), so scoping to "this order" needs a
   * join through printInfoItems → printInfos rather than a plain eq(). */
  async getFavoritedItemIdsByOrderAndGuest(orderId: string, guestId: string): Promise<string[]> {
    const rows = await db
      .select({ printInfoItemId: orderPhotoFavorites.printInfoItemId })
      .from(orderPhotoFavorites)
      .innerJoin(printInfoItems, eq(orderPhotoFavorites.printInfoItemId, printInfoItems.id))
      .innerJoin(printInfos, eq(printInfoItems.printInfoId, printInfos.id))
      .where(and(eq(printInfos.orderId, orderId), eq(orderPhotoFavorites.guestId, guestId)));
    return rows.map((row) => row.printInfoItemId);
  }

  /** Favorite counts for one order, grouped by photoId instead of
   * printInfoItemId — powers the pro's own PrintCommentsPanel (which only
   * ever knows a target's photoId, same as its own comment thread), not
   * the guest-facing per-card badges (see getFeedbackCountsByOrderId below
   * for that one, still printInfoItemId-keyed). Safe to sum this way for
   * the same reason comments are: one photoId never legitimately backs two
   * print cards in the same order (see PrintCommentsView.tsx's own doc
   * comment). */
  async getFavoriteCountsByOrderIdGroupedByPhotoId(orderId: string): Promise<Record<string, number>> {
    const rows = await db
      .select({ photoId: printInfoItems.photoId, count: sql<number>`count(*)::int` })
      .from(orderPhotoFavorites)
      .innerJoin(printInfoItems, eq(orderPhotoFavorites.printInfoItemId, printInfoItems.id))
      .innerJoin(printInfos, eq(printInfoItems.printInfoId, printInfos.id))
      .where(eq(printInfos.orderId, orderId))
      .groupBy(printInfoItems.photoId);
    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.photoId] = row.count;
    return counts;
  }

  /** Every individual favorite for one order, photoId-keyed (same reason
   * as getFavoriteCountsByOrderIdGroupedByPhotoId just above — one photoId
   * never legitimately backs two print cards in the same order) — unlike
   * that one, not grouped/counted, so the pro's own activity feed
   * (OrdersService.getActivity) can show *who* favorited *what* and *when*,
   * not just how many. guestId is excluded from the caller's own activity
   * feed there (it's also where the pro's own toggleFavoriteAsPro likes
   * land, guestId holding their own userId in that case — see that
   * method's own doc comment), not here — this returns every row as-is. */
  async getFavoriteActivityByOrderId(
    orderId: string,
  ): Promise<{ photoId: string; guestId: string; guestName: string | null; createdAt: Date }[]> {
    return db
      .select({
        photoId: printInfoItems.photoId,
        guestId: orderPhotoFavorites.guestId,
        guestName: orderPhotoFavorites.guestName,
        createdAt: orderPhotoFavorites.createdAt,
      })
      .from(orderPhotoFavorites)
      .innerJoin(printInfoItems, eq(orderPhotoFavorites.printInfoItemId, printInfoItems.id))
      .innerJoin(printInfos, eq(printInfoItems.printInfoId, printInfos.id))
      .where(eq(printInfos.orderId, orderId))
      .orderBy(desc(orderPhotoFavorites.createdAt));
  }

  /** Same as getFavoriteActivityByOrderId just above, but across every
   * order this user owns instead of one — powers ProDashboardHome's own
   * cross-project activity feed. guestId isn't filtered here either (see
   * that method's own doc comment on why) — OrdersService.getRecentActivity
   * excludes guestId === userId itself, same as getActivity does. */
  async getRecentFavoritesForUser(
    userId: string,
    limit: number,
  ): Promise<{ orderId: string; photoId: string; guestId: string; guestName: string | null; createdAt: Date }[]> {
    return db
      .select({
        orderId: printInfos.orderId,
        photoId: printInfoItems.photoId,
        guestId: orderPhotoFavorites.guestId,
        guestName: orderPhotoFavorites.guestName,
        createdAt: orderPhotoFavorites.createdAt,
      })
      .from(orderPhotoFavorites)
      .innerJoin(printInfoItems, eq(orderPhotoFavorites.printInfoItemId, printInfoItems.id))
      .innerJoin(printInfos, eq(printInfoItems.printInfoId, printInfos.id))
      .innerJoin(orders, eq(printInfos.orderId, orders.id))
      .where(eq(orders.userId, userId))
      .orderBy(desc(orderPhotoFavorites.createdAt))
      .limit(limit);
  }

  // ─── Order Favorites (generic, orderId+pageIndex — BOOK only for now) ──
  // orderFavorites.ts's own counterpart of the print-specific methods just
  // above — same insert/delete toggle shape, keyed by a BookCommentsView
  // Target.key instead of a printInfoItemId. See that table's own doc
  // comment for why this is a separate table rather than reusing
  // orderPhotoFavorites.

  async isPageFavorited(orderId: string, pageIndex: string, guestId: string): Promise<boolean> {
    const rows = await db
      .select({ id: orderFavorites.id })
      .from(orderFavorites)
      .where(
        and(
          eq(orderFavorites.orderId, orderId),
          eq(orderFavorites.pageIndex, pageIndex),
          eq(orderFavorites.guestId, guestId),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async addPageFavorite(orderId: string, pageIndex: string, guestId: string, guestName?: string) {
    await db.insert(orderFavorites).values({ id: nanoid(), orderId, pageIndex, guestId, guestName });
  }

  async removePageFavorite(orderId: string, pageIndex: string, guestId: string) {
    await db
      .delete(orderFavorites)
      .where(
        and(
          eq(orderFavorites.orderId, orderId),
          eq(orderFavorites.pageIndex, pageIndex),
          eq(orderFavorites.guestId, guestId),
        ),
      );
  }

  /** Who liked one page, newest first — powers BookCommentsView's own Likes
   * tab, mirroring PrintCommentsView's LikersList/getPhotoLikers exactly. */
  async getPageLikers(orderId: string, pageIndex: string) {
    return db
      .select({
        guestId: orderFavorites.guestId,
        guestName: orderFavorites.guestName,
        createdAt: orderFavorites.createdAt,
      })
      .from(orderFavorites)
      .where(and(eq(orderFavorites.orderId, orderId), eq(orderFavorites.pageIndex, pageIndex)))
      .orderBy(desc(orderFavorites.createdAt));
  }

  /** Like counts for one order, grouped by pageIndex — powers
   * BookCommentsView's own tab-badge count (BookCommentsPanel/
   * SharedBookCommentsPanel's own favoriteCounts prop), mirroring
   * getFavoriteCountsByOrderIdGroupedByPhotoId exactly, minus the join
   * (pageIndex is already the table's own column, no printInfoItems
   * indirection needed). */
  async getFavoriteCountsByOrderIdGroupedByPageIndex(orderId: string): Promise<Record<string, number>> {
    const rows = await db
      .select({ pageIndex: orderFavorites.pageIndex, count: sql<number>`count(*)::int` })
      .from(orderFavorites)
      .where(eq(orderFavorites.orderId, orderId))
      .groupBy(orderFavorites.pageIndex);
    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.pageIndex] = row.count;
    return counts;
  }

  /** Every individual page-like for one order — the BOOK-order counterpart
   * of getFavoriteActivityByOrderId, feeding OrdersService.getActivity's
   * own "favorite" entries the same way. guestId isn't filtered here either
   * (same reasoning as that method's own doc comment: the pro's own
   * toggleFavoriteAsPro likes land in this same table, excluded by the
   * caller instead). */
  async getPageFavoriteActivityByOrderId(
    orderId: string,
  ): Promise<{ pageIndex: string; guestId: string; guestName: string | null; createdAt: Date }[]> {
    return db
      .select({
        pageIndex: orderFavorites.pageIndex,
        guestId: orderFavorites.guestId,
        guestName: orderFavorites.guestName,
        createdAt: orderFavorites.createdAt,
      })
      .from(orderFavorites)
      .where(eq(orderFavorites.orderId, orderId))
      .orderBy(desc(orderFavorites.createdAt));
  }

  /** Same as getPageFavoriteActivityByOrderId just above, but across every
   * order this user owns instead of one — the BOOK counterpart of
   * getRecentFavoritesForUser, powers ProDashboardHome's own cross-project
   * feed the same way. */
  async getRecentPageFavoritesForUser(
    userId: string,
    limit: number,
  ): Promise<{ orderId: string; pageIndex: string; guestId: string; guestName: string | null; createdAt: Date }[]> {
    return db
      .select({
        orderId: orderFavorites.orderId,
        pageIndex: orderFavorites.pageIndex,
        guestId: orderFavorites.guestId,
        guestName: orderFavorites.guestName,
        createdAt: orderFavorites.createdAt,
      })
      .from(orderFavorites)
      .innerJoin(orders, eq(orderFavorites.orderId, orders.id))
      .where(eq(orders.userId, userId))
      .orderBy(desc(orderFavorites.createdAt))
      .limit(limit);
  }

  // ─── Order Guest Events (activity log) ─────────────────────────────────
  // See orderGuestEvents.ts's own doc comment for what each type means and
  // when OrdersService writes one.

  async logGuestEvent(data: {
    orderId: string;
    type: OrderGuestEventType;
    guestId: string;
    guestName?: string | null;
    photoId?: string | null;
    // BOOK-only — see orderGuestEvents.ts's own doc comment for the
    // convention (mirrors orderComments.pageIndex).
    pageIndex?: string | null;
    permission?: SharePermission | null;
  }) {
    await db.insert(orderGuestEvents).values({ id: nanoid(), ...data });
  }

  /** Whether this guest already has an "opened_link" row for this order —
   * checked before logging a fresh one, so getSharedPrint's own 15s poll
   * doesn't insert a new row every tick, just the first time it ever sees
   * this guestId for this order. */
  async hasGuestEvent(orderId: string, guestId: string, type: OrderGuestEventType): Promise<boolean> {
    const [row] = await db
      .select({ id: orderGuestEvents.id })
      .from(orderGuestEvents)
      .where(
        and(
          eq(orderGuestEvents.orderId, orderId),
          eq(orderGuestEvents.guestId, guestId),
          eq(orderGuestEvents.type, type),
        ),
      )
      .limit(1);
    return !!row;
  }

  async getGuestEventsByOrderId(orderId: string) {
    return db.query.orderGuestEvents.findMany({
      where: eq(orderGuestEvents.orderId, orderId),
      orderBy: [desc(orderGuestEvents.createdAt)],
    });
  }

  /** Same as getGuestEventsByOrderId just above, but across every order
   * this user owns instead of one — powers ProDashboardHome's own
   * cross-project activity feed (OrdersService.getRecentActivity). */
  async getRecentGuestEventsForUser(userId: string, limit: number) {
    return db
      .select({
        orderId: orderGuestEvents.orderId,
        type: orderGuestEvents.type,
        guestName: orderGuestEvents.guestName,
        photoId: orderGuestEvents.photoId,
        pageIndex: orderGuestEvents.pageIndex,
        permission: orderGuestEvents.permission,
        createdAt: orderGuestEvents.createdAt,
      })
      .from(orderGuestEvents)
      .innerJoin(orders, eq(orderGuestEvents.orderId, orders.id))
      .where(eq(orders.userId, userId))
      .orderBy(desc(orderGuestEvents.createdAt))
      .limit(limit);
  }

  /** Favorite counts (per printInfoItemId, one specific print *card*) and
   * comment counts (per photoId — see comments.ts's own doc comment on why
   * comments live in orderComments/pageIndex, unified with the pro's own
   * PrintCommentsPanel, not orderPhotoComments — that table's own comment
   * rows are dead since this switch, kept only for its still-live favorites
   * half) for one order — powers the shared print page's own per-card
   * badges (OrdersService.getSharedPrint merges these into each item
   * rather than the guest fetching per-card). Two different keys because
   * a favorite is tied to one specific persisted card (printInfoItemId,
   * which churns every Save via PrintInfoRepo.upsertMany's delete+
   * reinsert), while a comment thread needs to survive that churn — see
   * PrintCommentsView.tsx's own doc comment for the full reasoning. */
  async getFeedbackCountsByOrderId(
    orderId: string,
  ): Promise<{ favoriteCounts: Record<string, number>; commentCountsByPhotoId: Record<string, number> }> {
    const [favoriteRows, commentRows] = await Promise.all([
      db
        .select({ printInfoItemId: orderPhotoFavorites.printInfoItemId, count: sql<number>`count(*)::int` })
        .from(orderPhotoFavorites)
        .innerJoin(printInfoItems, eq(orderPhotoFavorites.printInfoItemId, printInfoItems.id))
        .innerJoin(printInfos, eq(printInfoItems.printInfoId, printInfos.id))
        .where(eq(printInfos.orderId, orderId))
        .groupBy(orderPhotoFavorites.printInfoItemId),
      db
        .select({ photoId: orderComments.pageIndex, count: sql<number>`count(*)::int` })
        .from(orderComments)
        .where(and(eq(orderComments.orderId, orderId), isNotNull(orderComments.pageIndex)))
        .groupBy(orderComments.pageIndex),
    ]);

    const favoriteCounts: Record<string, number> = {};
    for (const row of favoriteRows) favoriteCounts[row.printInfoItemId] = row.count;
    const commentCountsByPhotoId: Record<string, number> = {};
    for (const row of commentRows) {
      // pageIndex is nullable in the column type (general, non-photo
      // comments) — isNotNull above already excludes those from this
      // query, but the column type itself still carries `| null` here.
      if (row.photoId) commentCountsByPhotoId[row.photoId] = row.count;
    }
    return { favoriteCounts, commentCountsByPhotoId };
  }

  /** This guest's own commented photo ids for one order — same shape as
   * getFavoritedItemIdsByOrderAndGuest above, but keyed by photoId (pageIndex)
   * like commentCountsByPhotoId, not printInfoItemId, since that's how the
   * shared print page already keys everything comment-related (see
   * getFeedbackCountsByOrderId's own doc comment on why favorites/comments
   * use different keys). Lets the page paint "did I comment on this print"
   * the same way it already paints "did I favorite this print" (see
   * PhotoFeedbackBadges' own isCommentedByMe). */
  async getCommentedPhotoIdsByOrderAndGuest(orderId: string, guestId: string): Promise<string[]> {
    const rows = await db
      .selectDistinct({ photoId: orderComments.pageIndex })
      .from(orderComments)
      .where(
        and(
          eq(orderComments.orderId, orderId),
          eq(orderComments.guestId, guestId),
          isNotNull(orderComments.pageIndex),
        ),
      );
    return rows.map((row) => row.photoId).filter((id): id is string => !!id);
  }
}
