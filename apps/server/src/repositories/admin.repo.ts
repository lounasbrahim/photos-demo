import {
  db,
  eq,
  and,
  or,
  desc,
  sql,
  ilike,
  inArray,
} from "@photos/db";
import {
  users,
  userCredits,
  orders,
  products,
  albums,
  albumPhotos,
  albumShares,
  photos,
  printProviders,
  providerProducts,
  adminAuditLog,
  books,
  bookShares,
  orderShares,
  sessions,
  authEvents,
  bookPages,
  orderComments,
  orderFavorites,
  photoFavorites,
  photoComments,
  printInfos,
  printInfoItems,
  orderPhotoFavorites,
  orderPhotoComments,
  type ProductCatalogMeta,
  type ProductSpecs,
  type ProviderConfig,
} from "@photos/db/schema";
import type { AccountStatus, UserRole } from "@photos/shared";
import { nanoid } from "../lib/id";

export type AdminListParams = {
  search?: string;
  limit: number;
  offset: number;
};

const REDACTED = "••••••••";

function redactProviderConfig(config: ProviderConfig | null | undefined) {
  if (!config) return config ?? null;
  return {
    ...config,
    apiKey: config.apiKey ? REDACTED : config.apiKey,
    apiSecret: config.apiSecret ? REDACTED : config.apiSecret,
  };
}

export class AdminRepo {
  // ─── Dashboard ─────────────────────────────────────────────────────

  async getDashboard() {
    const [
      [userCounts],
      [orderCounts],
      [albumCount],
      [photoCount],
      [productCount],
      [creditSums],
      ordersByStatus,
      recentOrders,
      recentUsers,
    ] = await Promise.all([
      db
        .select({
          total: sql<number>`count(*)::int`,
          customers: sql<number>`count(*) filter (where ${users.role} = 'customer')::int`,
          pros: sql<number>`count(*) filter (where ${users.role} = 'pro')::int`,
          admins: sql<number>`count(*) filter (where ${users.role} = 'admin')::int`,
          suspended: sql<number>`count(*) filter (where ${users.accountStatus} = 'suspended')::int`,
          banned: sql<number>`count(*) filter (where ${users.accountStatus} = 'banned')::int`,
        })
        .from(users),
      db
        .select({
          total: sql<number>`count(*)::int`,
          drafts: sql<number>`count(*) filter (where ${orders.status} = 'CREATING')::int`,
          active: sql<number>`count(*) filter (where ${orders.status} not in ('CREATING', 'DELIVERED', 'FAILED', 'CANCELLED'))::int`,
          delivered: sql<number>`count(*) filter (where ${orders.status} = 'DELIVERED')::int`,
          failed: sql<number>`count(*) filter (where ${orders.status} = 'FAILED')::int`,
          cancelled: sql<number>`count(*) filter (where ${orders.status} = 'CANCELLED')::int`,
          revenue: sql<number>`coalesce(sum(${orders.cost}) filter (where ${orders.status} not in ('CREATING', 'CANCELLED')), 0)::int`,
        })
        .from(orders),
      db.select({ count: sql<number>`count(*)::int` }).from(albums),
      db.select({ count: sql<number>`count(*)::int` }).from(photos),
      db.select({ count: sql<number>`count(*)::int` }).from(products),
      db
        .select({
          printCredits: sql<number>`coalesce(sum(${userCredits.printCredits}), 0)::int`,
          bookCredits: sql<number>`coalesce(sum(${userCredits.bookCredits}), 0)::int`,
        })
        .from(userCredits),
      db
        .select({
          status: orders.status,
          count: sql<number>`count(*)::int`,
        })
        .from(orders)
        .groupBy(orders.status),
      db
        .select({
          id: orders.id,
          title: orders.title,
          status: orders.status,
          cost: orders.cost,
          createdAt: orders.createdAt,
          userName: users.name,
          userEmail: users.email,
          productName: products.name,
          productType: products.type,
        })
        .from(orders)
        .leftJoin(users, eq(orders.userId, users.id))
        .leftJoin(products, eq(orders.productId, products.id))
        .orderBy(desc(orders.createdAt))
        .limit(8),
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(8),
    ]);

    return {
      users: {
        total: userCounts?.total ?? 0,
        customers: userCounts?.customers ?? 0,
        pros: userCounts?.pros ?? 0,
        admins: userCounts?.admins ?? 0,
        suspended: userCounts?.suspended ?? 0,
        banned: userCounts?.banned ?? 0,
      },
      orders: {
        total: orderCounts?.total ?? 0,
        drafts: orderCounts?.drafts ?? 0,
        active: orderCounts?.active ?? 0,
        delivered: orderCounts?.delivered ?? 0,
        failed: orderCounts?.failed ?? 0,
        cancelled: orderCounts?.cancelled ?? 0,
        revenue: orderCounts?.revenue ?? 0,
      },
      content: {
        albums: albumCount?.count ?? 0,
        photos: photoCount?.count ?? 0,
        products: productCount?.count ?? 0,
        printCredits: creditSums?.printCredits ?? 0,
        bookCredits: creditSums?.bookCredits ?? 0,
      },
      ordersByStatus,
      recentOrders,
      recentUsers,
    };
  }

  // ─── Users ─────────────────────────────────────────────────────────

  async listUsers(params: AdminListParams & { role?: UserRole; accountStatus?: AccountStatus }) {
    const conditions = [];
    if (params.role) conditions.push(eq(users.role, params.role));
    if (params.accountStatus) conditions.push(eq(users.accountStatus, params.accountStatus));
    if (params.search?.trim()) {
      const q = `%${params.search.trim()}%`;
      conditions.push(
        or(ilike(users.email, q), ilike(users.name, q), ilike(users.proName, q)),
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(where);

    const items = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        proName: users.proName,
        emailVerified: users.emailVerified,
        accountStatus: users.accountStatus,
        sharesFrozen: users.sharesFrozen,
        createdAt: users.createdAt,
        printCredits: userCredits.printCredits,
        bookCredits: userCredits.bookCredits,
      })
      .from(users)
      .leftJoin(userCredits, eq(userCredits.userId, users.id))
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(params.limit)
      .offset(params.offset);

    return { items, total: countRow?.count ?? 0 };
  }

  async getUser(id: string) {
    const user = await db.query.users.findFirst({ where: eq(users.id, id) });
    if (!user) return null;

    const [credits, [orderStats], [albumCount], [photoCount], recentOrders, activeSessions, authenticationLog] =
      await Promise.all([
        db.query.userCredits.findFirst({
          where: eq(userCredits.userId, id),
        }),
        db
          .select({
            total: sql<number>`count(*)::int`,
            delivered: sql<number>`count(*) filter (where ${orders.status} = 'DELIVERED')::int`,
            failed: sql<number>`count(*) filter (where ${orders.status} = 'FAILED')::int`,
            spend: sql<number>`coalesce(sum(${orders.cost}) filter (where ${orders.status} not in ('CREATING', 'CANCELLED')), 0)::int`,
          })
          .from(orders)
          .where(eq(orders.userId, id)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(albums)
          .where(eq(albums.userId, id)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(photos)
          .where(eq(photos.userId, id)),
        db
          .select({
            id: orders.id,
            title: orders.title,
            status: orders.status,
            cost: orders.cost,
            createdAt: orders.createdAt,
            productName: products.name,
            productType: products.type,
          })
          .from(orders)
          .leftJoin(products, eq(orders.productId, products.id))
          .where(eq(orders.userId, id))
          .orderBy(desc(orders.createdAt))
          .limit(20),
        db
          .select({
            id: sessions.id,
            ipAddress: sessions.ipAddress,
            userAgent: sessions.userAgent,
            createdAt: sessions.createdAt,
            updatedAt: sessions.updatedAt,
            expiresAt: sessions.expiresAt,
          })
          .from(sessions)
          .where(eq(sessions.userId, id))
          .orderBy(desc(sessions.updatedAt)),
        db
          .select()
          .from(authEvents)
          .where(eq(authEvents.userId, id))
          .orderBy(desc(authEvents.createdAt))
          .limit(100),
      ]);

    return {
      user,
      credits: credits ?? null,
      stats: {
        orders: orderStats?.total ?? 0,
        delivered: orderStats?.delivered ?? 0,
        failed: orderStats?.failed ?? 0,
        spend: orderStats?.spend ?? 0,
        albums: albumCount?.count ?? 0,
        photos: photoCount?.count ?? 0,
      },
      recentOrders,
      sessions: activeSessions,
      authEvents: authenticationLog,
    };
  }

  async revokeSession(userId: string, sessionId: string) {
    const [deleted] = await db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), eq(sessions.id, sessionId)))
      .returning();
    if (deleted) {
      await db.insert(authEvents).values({
        id: nanoid(), userId, sessionId: deleted.id, type: "sign_out",
        ipAddress: deleted.ipAddress, userAgent: deleted.userAgent,
      });
    }
    return deleted ?? null;
  }

  async snapshotSessionSignOuts(userId: string) {
    const rows = await db.select().from(sessions).where(eq(sessions.userId, userId));
    if (rows.length) {
      await db.insert(authEvents).values(rows.map((session) => ({
        id: nanoid(), userId, sessionId: session.id, type: "sign_out",
        ipAddress: session.ipAddress, userAgent: session.userAgent,
      })));
    }
  }

  async countAdmins() {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, "admin"));
    return row?.count ?? 0;
  }

  // ─── Orders ────────────────────────────────────────────────────────

  async listOrders(
    params: AdminListParams & { status?: string; productType?: string },
  ) {
    const conditions = [];
    if (params.status) {
      conditions.push(eq(orders.status, params.status as (typeof orders.$inferSelect)["status"]));
    }
    if (params.productType) {
      conditions.push(eq(products.type, params.productType));
    }
    if (params.search?.trim()) {
      const q = `%${params.search.trim()}%`;
      conditions.push(
        or(
          ilike(orders.id, q),
          ilike(orders.title, q),
          ilike(users.email, q),
          ilike(users.name, q),
        ),
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .leftJoin(users, eq(orders.userId, users.id))
      .leftJoin(products, eq(orders.productId, products.id))
      .where(where);

    const items = await db
      .select({
        id: orders.id,
        title: orders.title,
        status: orders.status,
        cost: orders.cost,
        quantity: orders.quantity,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
        errorMessage: orders.errorMessage,
        userId: users.id,
        userName: users.name,
        userEmail: users.email,
        productId: products.id,
        productName: products.name,
        productType: products.type,
      })
      .from(orders)
      .leftJoin(users, eq(orders.userId, users.id))
      .leftJoin(products, eq(orders.productId, products.id))
      .where(where)
      .orderBy(desc(orders.createdAt))
      .limit(params.limit)
      .offset(params.offset);

    return { items, total: countRow?.count ?? 0 };
  }

  async getOrder(id: string) {
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, id),
      with: {
        user: true,
        product: true,
        album: true,
        client: true,
        fulfillment: { with: { provider: true } },
      },
    });
    if (!order) return null;

    const [directShares, comments, likes] = await Promise.all([
      db.select({
        id: orderShares.id,
        orderId: orderShares.orderId,
        token: orderShares.token,
        permission: orderShares.permission,
        canComment: orderShares.canComment,
        passwordHash: orderShares.passwordHash,
        expiresAt: orderShares.expiresAt,
        createdAt: orderShares.createdAt,
      }).from(orderShares).where(eq(orderShares.orderId, id)).orderBy(desc(orderShares.createdAt)),
      db.select().from(orderComments).where(eq(orderComments.orderId, id)).orderBy(desc(orderComments.createdAt)),
      db.select().from(orderFavorites).where(eq(orderFavorites.orderId, id)).orderBy(desc(orderFavorites.createdAt)),
    ]);

    let shares: Array<Record<string, unknown>> = directShares.map((share) => ({ ...share, kind: "order", channel: "direct" }));
    let assets: Array<Record<string, unknown>> = [];
    let feedbackLikes: Array<Record<string, unknown>> = likes;
    let feedbackComments: Array<Record<string, unknown>> = comments;

    if (order.product?.type === "BOOK") {
      const book = await db.query.books.findFirst({ where: eq(books.orderId, id) });
      if (book) {
        const [bookLinkRows, [pageStats]] = await Promise.all([
          db.select({
            id: bookShares.id,
            bookId: bookShares.bookId,
            token: bookShares.token,
            permission: bookShares.permission,
            canComment: bookShares.canComment,
            passwordHash: bookShares.passwordHash,
            expiresAt: bookShares.expiresAt,
            createdAt: bookShares.createdAt,
          }).from(bookShares).where(eq(bookShares.bookId, book.id)).orderBy(desc(bookShares.createdAt)),
          db.select({ count: sql<number>`count(*)::int` }).from(bookPages).where(eq(bookPages.bookId, book.id)),
        ]);
        shares = [...shares, ...bookLinkRows.map((share) => ({ ...share, kind: "book", channel: "direct" }))];
        assets = [{ kind: "pdf", filename: "book.pdf", ready: order.status !== "CREATING", pageCount: pageStats?.count ?? 0 }];
      }
    } else if (order.product?.type === "PHOTO_PRINT") {
      const printInfo = await db.query.printInfos.findFirst({ where: eq(printInfos.orderId, id) });
      if (printInfo) {
        const items = await db
          .select({
            id: printInfoItems.id,
            photoId: printInfoItems.photoId,
            position: printInfoItems.position,
            quantity: printInfoItems.quantity,
            filename: photos.filename,
            storagePath: photos.storagePath,
          })
          .from(printInfoItems)
          .leftJoin(photos, eq(printInfoItems.photoId, photos.id))
          .where(eq(printInfoItems.printInfoId, printInfo.id))
          .orderBy(printInfoItems.position);
        assets = items.map((item) => ({ ...item, kind: "jpeg", ready: order.status !== "CREATING" }));
        const itemIds = items.map((item) => item.id);
        if (itemIds.length) {
          const [printLikes, printComments] = await Promise.all([
            db.select().from(orderPhotoFavorites).where(inArray(orderPhotoFavorites.printInfoItemId, itemIds)).orderBy(desc(orderPhotoFavorites.createdAt)),
            db.select().from(orderPhotoComments).where(inArray(orderPhotoComments.printInfoItemId, itemIds)).orderBy(desc(orderPhotoComments.createdAt)),
          ]);
          feedbackLikes = printLikes;
          feedbackComments = printComments;
        }
      }
    }

    return { ...order, shares, assets, feedback: { comments: feedbackComments, likes: feedbackLikes } };
  }

  async listPartials(params: AdminListParams) {
    const conditions = [eq(orders.status, "CREATING"), eq(products.type, "BOOK"), eq(books.paperFinishConfirmed, true)];
    if (params.search?.trim()) {
      const q = `%${params.search.trim()}%`;
      conditions.push(or(ilike(orders.title, q), ilike(users.email, q), ilike(users.name, q))!);
    }
    const where = and(...conditions);
    const base = db
      .select({
        id: orders.id,
        title: orders.title,
        updatedAt: orders.updatedAt,
        createdAt: orders.createdAt,
        userId: users.id,
        userName: users.name,
        userEmail: users.email,
        productName: products.name,
        pageCount: sql<number>`(select count(*)::int from ${bookPages} where ${bookPages.bookId} = ${books.id})`,
      })
      .from(orders)
      .innerJoin(books, eq(books.orderId, orders.id))
      .innerJoin(products, eq(products.id, orders.productId))
      .leftJoin(users, eq(users.id, orders.userId))
      .where(where);
    const [[countRow], items] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(base.as("partials")),
      base.orderBy(desc(orders.updatedAt)).limit(params.limit).offset(params.offset),
    ]);
    return { items, total: countRow?.count ?? 0 };
  }

  async listShares(params: AdminListParams & { kind?: "album" | "book" | "order" }) {
    const search = params.search?.trim();
    const q = search ? `%${search}%` : null;
    const kind = params.kind ?? null;
    const shareRows = sql`
      select
        'album'::text as kind,
        s.id,
        s.token,
        s.permission::text as permission,
        s.can_comment as "canComment",
        s.can_remove as "canRemove",
        (s.password_hash is not null) as "passwordProtected",
        s.expires_at as "expiresAt",
        s.created_at as "createdAt",
        a.id as "targetId",
        null::text as "orderId",
        a.title as "targetTitle",
        null::text as "productName",
        null::text as "productType",
        u.id as "userId",
        u.name as "userName",
        u.email as "userEmail"
      from ${albumShares} s
      join ${albums} a on a.id = s.album_id
      left join ${users} u on u.id = a.user_id
      union all
      select
        'book'::text,
        s.id,
        s.token,
        s.permission::text,
        s.can_comment,
        null::boolean,
        (s.password_hash is not null),
        s.expires_at,
        s.created_at,
        b.id,
        o.id,
        o.title,
        p.name,
        'BOOK'::text,
        u.id,
        u.name,
        u.email
      from ${bookShares} s
      join ${books} b on b.id = s.book_id
      join ${orders} o on o.id = b.order_id
      left join ${products} p on p.id = o.product_id
      left join ${users} u on u.id = b.user_id
      union all
      select
        'order'::text,
        s.id,
        s.token,
        s.permission::text,
        s.can_comment,
        null::boolean,
        (s.password_hash is not null),
        s.expires_at,
        s.created_at,
        o.id,
        o.id,
        o.title,
        p.name,
        p.type,
        u.id,
        u.name,
        u.email
      from ${orderShares} s
      join ${orders} o on o.id = s.order_id
      left join ${products} p on p.id = o.product_id
      left join ${users} u on u.id = o.user_id
    `;
    const filters = sql`
      (${kind}::text is null or kind = ${kind})
      and (
        ${q}::text is null
        or "targetTitle" ilike ${q}
        or "productName" ilike ${q}
        or "userName" ilike ${q}
        or "userEmail" ilike ${q}
        or token ilike ${q}
      )
    `;

    const [items, [countRow], [summary]] = await Promise.all([
      db.execute(sql`
        with shares as (${shareRows})
        select * from shares
        where ${filters}
        order by "createdAt" desc
        limit ${params.limit} offset ${params.offset}
      `),
      db.execute(sql`
        with shares as (${shareRows})
        select count(*)::int as total from shares where ${filters}
      `),
      db.execute(sql`
        with shares as (${shareRows})
        select
          count(*)::int as total,
          count(*) filter (where "expiresAt" is null or "expiresAt" >= now())::int as active,
          count(*) filter (where "expiresAt" < now())::int as expired,
          count(*) filter (where "expiresAt" >= now() and "expiresAt" <= now() + interval '7 days')::int as "expiringSoon",
          count(*) filter (where kind = 'album')::int as albums,
          count(*) filter (where kind = 'book')::int as books,
          count(*) filter (where kind = 'order')::int as orders
        from shares
      `),
    ]);

    return {
      items: Array.from(items) as Array<{
        kind: "album" | "book" | "order";
        id: string;
        token: string;
        permission: "preview" | "edit" | "add_photos";
        canComment: boolean;
        canRemove: boolean | null;
        passwordProtected: boolean;
        expiresAt: Date | null;
        createdAt: Date;
        targetId: string;
        orderId: string | null;
        targetTitle: string | null;
        productName: string | null;
        productType: string | null;
        userId: string | null;
        userName: string | null;
        userEmail: string | null;
      }>,
      total: Number(countRow?.total ?? 0),
      summary: {
        total: Number(summary?.total ?? 0),
        active: Number(summary?.active ?? 0),
        expired: Number(summary?.expired ?? 0),
        expiringSoon: Number(summary?.expiringSoon ?? 0),
        albums: Number(summary?.albums ?? 0),
        books: Number(summary?.books ?? 0),
        orders: Number(summary?.orders ?? 0),
      },
    };
  }

  async renewShare(kind: "album" | "book" | "order", shareId: string, expiresAt: Date) {
    const table = kind === "album" ? albumShares : kind === "book" ? bookShares : orderShares;
    const [updated] = await db
      .update(table)
      .set({ expiresAt })
      .where(eq(table.id, shareId))
      .returning({ id: table.id, expiresAt: table.expiresAt });
    return updated ?? null;
  }

  async revokeShare(kind: "album" | "book" | "order", shareId: string) {
    const table = kind === "album" ? albumShares : kind === "book" ? bookShares : orderShares;
    await db.delete(table).where(eq(table.id, shareId));
  }

  async deleteFeedback(kind: "order_comment" | "order_like" | "album_comment" | "album_like" | "print_comment" | "print_like", id: string) {
    const table = kind === "order_comment" ? orderComments
      : kind === "order_like" ? orderFavorites
        : kind === "album_comment" ? photoComments
          : kind === "album_like" ? photoFavorites
            : kind === "print_comment" ? orderPhotoComments
              : orderPhotoFavorites;
    await db.delete(table).where(eq(table.id, id));
  }

  // ─── Products ──────────────────────────────────────────────────────

  async listProducts() {
    return db.query.products.findMany({
      orderBy: (table, { asc }) => [asc(table.type), asc(table.name)],
    });
  }

  async updateProduct(
    id: string,
    data: {
      name?: string;
      description?: string | null;
      baseCost?: number;
      active?: boolean;
      catalog?: Partial<ProductCatalogMeta>;
    },
  ) {
    const product = await db.query.products.findFirst({
      where: eq(products.id, id),
    });
    if (!product) return null;

    const nextSpecs: ProductSpecs = { ...product.specs };
    if (data.catalog) {
      nextSpecs.catalog = {
        shortName: product.specs.catalog?.shortName ?? product.name,
        sizeLabel: product.specs.catalog?.sizeLabel ?? "",
        priceDA: product.specs.catalog?.priceDA ?? 0,
        binding: product.specs.catalog?.binding ?? "",
        aspectRatio: product.specs.catalog?.aspectRatio ?? "1 / 1",
        ...product.specs.catalog,
        ...data.catalog,
      };
    }

    const [updated] = await db
      .update(products)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.baseCost !== undefined ? { baseCost: data.baseCost } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        ...(data.catalog ? { specs: nextSpecs } : {}),
        updatedAt: new Date(),
      })
      .where(eq(products.id, id))
      .returning();
    return updated ?? null;
  }

  // ─── Providers ─────────────────────────────────────────────────────

  async listProviders() {
    const rows = await db.query.printProviders.findMany({
      with: { providerProducts: { with: { product: true } } },
      orderBy: (table, { asc }) => [asc(table.name)],
    });
    return rows.map((row) => ({
      ...row,
      config: redactProviderConfig(row.config),
    }));
  }

  async updateProvider(
    id: string,
    data: {
      name?: string;
      active?: boolean;
      config?: ProviderConfig;
    },
  ) {
    const existing = await db.query.printProviders.findFirst({
      where: eq(printProviders.id, id),
    });
    if (!existing) return null;

    let nextConfig = existing.config ?? {};
    if (data.config) {
      nextConfig = { ...nextConfig };
      for (const [key, value] of Object.entries(data.config)) {
        if (value === REDACTED) continue;
        nextConfig[key] = value;
      }
    }

    const [updated] = await db
      .update(printProviders)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        ...(data.config ? { config: nextConfig } : {}),
        updatedAt: new Date(),
      })
      .where(eq(printProviders.id, id))
      .returning();

    return updated
      ? { ...updated, config: redactProviderConfig(updated.config) }
      : null;
  }

  async upsertProviderProduct(data: {
    providerId: string;
    productId: string;
    providerSku?: string | null;
    active?: boolean;
  }) {
    const existing = await db.query.providerProducts.findFirst({
      where: and(
        eq(providerProducts.providerId, data.providerId),
        eq(providerProducts.productId, data.productId),
      ),
    });

    if (existing) {
      const [updated] = await db
        .update(providerProducts)
        .set({
          ...(data.providerSku !== undefined ? { providerSku: data.providerSku } : {}),
          ...(data.active !== undefined ? { active: data.active } : {}),
        })
        .where(eq(providerProducts.id, existing.id))
        .returning();
      return updated ?? null;
    }

    const [created] = await db
      .insert(providerProducts)
      .values({
        id: nanoid(),
        providerId: data.providerId,
        productId: data.productId,
        providerSku: data.providerSku ?? null,
        active: data.active ?? true,
      })
      .returning();
    return created ?? null;
  }

  // ─── Albums ────────────────────────────────────────────────────────

  async listAlbums(params: AdminListParams) {
    const conditions = [];
    if (params.search?.trim()) {
      const q = `%${params.search.trim()}%`;
      conditions.push(
        or(ilike(albums.title, q), ilike(users.email, q), ilike(users.name, q)),
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(albums)
      .leftJoin(users, eq(albums.userId, users.id))
      .where(where);

    const items = await db
      .select({
        id: albums.id,
        title: albums.title,
        createdAt: albums.createdAt,
        updatedAt: albums.updatedAt,
        userId: users.id,
        userName: users.name,
        userEmail: users.email,
        photoCount: sql<number>`(
          select count(*)::int from ${albumPhotos}
          where ${albumPhotos.albumId} = ${albums.id}
        )`,
        shareCount: sql<number>`(
          select count(*)::int from ${albumShares}
          where ${albumShares.albumId} = ${albums.id}
        )`,
      })
      .from(albums)
      .leftJoin(users, eq(albums.userId, users.id))
      .where(where)
      .orderBy(desc(albums.updatedAt))
      .limit(params.limit)
      .offset(params.offset);

    return { items, total: countRow?.count ?? 0 };
  }

  async getAlbum(id: string) {
    const album = await db.query.albums.findFirst({
      where: eq(albums.id, id),
      with: {
        user: true,
        shares: true,
      },
    });
    if (!album) return null;

    const [[photoCount], favorites, comments] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(albumPhotos).where(eq(albumPhotos.albumId, id)),
      db.select().from(photoFavorites).where(eq(photoFavorites.albumId, id)).orderBy(desc(photoFavorites.createdAt)),
      db.select().from(photoComments).where(eq(photoComments.albumId, id)).orderBy(desc(photoComments.createdAt)),
    ]);

    const linkedOrders = await db.query.orders.findMany({
      where: eq(orders.albumId, id),
      columns: { id: true, title: true, status: true, createdAt: true },
      with: { product: { columns: { name: true, type: true } } },
      orderBy: [desc(orders.createdAt)],
      limit: 20,
    });

    return {
      ...album,
      photoCount: photoCount?.count ?? 0,
      linkedOrders,
      feedback: { likes: favorites, comments },
    };
  }

  async revokeAlbumShare(shareId: string) {
    await db.delete(albumShares).where(eq(albumShares.id, shareId));
  }

  async revokeAllSharesForUser(userId: string) {
    const userAlbums = await db
      .select({ id: albums.id })
      .from(albums)
      .where(eq(albums.userId, userId));
    const userBooks = await db
      .select({ id: books.id })
      .from(books)
      .where(eq(books.userId, userId));
    const userOrders = await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.userId, userId));

    const albumIds = userAlbums.map((row) => row.id);
    const bookIds = userBooks.map((row) => row.id);
    const orderIds = userOrders.map((row) => row.id);

    if (albumIds.length) {
      await db.delete(albumShares).where(inArray(albumShares.albumId, albumIds));
    }
    if (bookIds.length) {
      await db.delete(bookShares).where(inArray(bookShares.bookId, bookIds));
    }
    if (orderIds.length) {
      await db.delete(orderShares).where(inArray(orderShares.orderId, orderIds));
    }

    return {
      albums: albumIds.length,
      books: bookIds.length,
      orders: orderIds.length,
    };
  }

  async insertAudit(data: {
    actorId: string;
    action: string;
    targetType: string;
    targetId?: string;
    metadata?: unknown;
  }) {
    await db.insert(adminAuditLog).values({
      id: nanoid(),
      actorId: data.actorId,
      action: data.action,
      targetType: data.targetType,
      targetId: data.targetId ?? null,
      metadata: data.metadata ? JSON.stringify(data.metadata) : null,
    });
  }

  async listAudit(params: { search?: string; limit: number; offset: number }) {
    const conditions = [];
    if (params.search?.trim()) {
      const q = `%${params.search.trim()}%`;
      conditions.push(
        or(
          ilike(adminAuditLog.action, q),
          ilike(adminAuditLog.targetType, q),
          ilike(adminAuditLog.targetId, q),
          ilike(users.email, q),
        ),
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(adminAuditLog)
      .leftJoin(users, eq(adminAuditLog.actorId, users.id))
      .where(where);

    const items = await db
      .select({
        id: adminAuditLog.id,
        action: adminAuditLog.action,
        targetType: adminAuditLog.targetType,
        targetId: adminAuditLog.targetId,
        metadata: adminAuditLog.metadata,
        createdAt: adminAuditLog.createdAt,
        actorId: users.id,
        actorEmail: users.email,
        actorName: users.name,
      })
      .from(adminAuditLog)
      .leftJoin(users, eq(adminAuditLog.actorId, users.id))
      .where(where)
      .orderBy(desc(adminAuditLog.createdAt))
      .limit(params.limit)
      .offset(params.offset);

    return { items, total: countRow?.count ?? 0 };
  }
}
