import { TRPCError } from "@trpc/server";
import type { Queue } from "bullmq";
import type { AccountStatus, UserRole } from "@photos/shared";
import type { ProductCatalogMeta, ProviderConfig } from "@photos/db/schema";
import { AdminRepo } from "../repositories/admin.repo";
import type { UsersRepo } from "../repositories/users.repo";
import type { CreditsRepo } from "../repositories/credits.repo";
import type { OrdersRepo } from "../repositories/orders.repo";
import type { ProductsRepo } from "../repositories/products.repo";
import {
  createOrderQueue,
  createPreviewQueue,
  createCleanupQueue,
  getRedis,
} from "../jobs/queue";
import { db, sql } from "@photos/db";
import type { StorageService } from "../storage/storage";
import { storagePaths } from "../storage/paths";

const ORDER_STATUSES = [
  "CREATING",
  "CONFIRMED",
  "PROCESSING",
  "COPYING_FILES",
  "CROPPING",
  "GENERATING_PDF",
  "UPLOADING",
  "SUBMITTED",
  "PRINTING",
  "SHIPPED",
  "DELIVERED",
  "FAILED",
  "CANCELLED",
] as const;

type OrderStatus = (typeof ORDER_STATUSES)[number];

const TERMINAL_STATUSES: OrderStatus[] = ["DELIVERED", "CANCELLED"];

export class AdminService {
  private adminRepo = new AdminRepo();
  private orderQueue: Queue;
  private previewQueue: Queue;
  private cleanupQueue: Queue;

  constructor(
    private usersRepo: UsersRepo,
    private creditsRepo: CreditsRepo,
    private ordersRepo: OrdersRepo,
    private productsRepo: ProductsRepo,
    private storage: StorageService,
  ) {
    this.orderQueue = createOrderQueue();
    this.previewQueue = createPreviewQueue();
    this.cleanupQueue = createCleanupQueue();
  }

  // ─── Dashboard ─────────────────────────────────────────────────────

  getDashboard() {
    return this.adminRepo.getDashboard();
  }

  // ─── Users ─────────────────────────────────────────────────────────

  listUsers(params: {
    search?: string;
    role?: UserRole;
    accountStatus?: AccountStatus;
    limit: number;
    offset: number;
  }) {
    return this.adminRepo.listUsers(params);
  }

  async getUser(id: string) {
    const detail = await this.adminRepo.getUser(id);
    if (!detail) {
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    }
    return detail;
  }

  async revokeSession(actorId: string, userId: string, sessionId: string) {
    if (actorId === userId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Use sign out for your own current session" });
    }
    const deleted = await this.adminRepo.revokeSession(userId, sessionId);
    if (!deleted) throw new TRPCError({ code: "NOT_FOUND", message: "Session not found" });
    await this.adminRepo.insertAudit({ actorId, action: "revoke_session", targetType: "session", targetId: sessionId, metadata: { userId } });
    return { success: true };
  }

  async updateUserRole(actorId: string, userId: string, role: UserRole, proName?: string) {
    const target = await this.usersRepo.findById(userId);
    if (!target) {
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    }

    if (target.role === "admin" && role !== "admin") {
      const adminCount = await this.adminRepo.countAdmins();
      if (adminCount <= 1) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Cannot demote the last admin",
        });
      }
      if (actorId === userId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Cannot demote your own admin account",
        });
      }
    }

    const updated = await this.usersRepo.updateRole(
      userId,
      role,
      role === "pro" ? proName : role === "admin" ? undefined : "",
    );
    await this.adminRepo.insertAudit({
      actorId,
      action: "update_role",
      targetType: "user",
      targetId: userId,
      metadata: { from: target.role, to: role },
    });
    return updated;
  }

  async setAccountStatus(
    actorId: string,
    userId: string,
    accountStatus: AccountStatus,
    reason?: string,
  ) {
    if (actorId === userId) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "You cannot change your own account status",
      });
    }
    const target = await this.usersRepo.findById(userId);
    if (!target) {
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    }
    if (target.role === "admin" && accountStatus !== "active") {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Demote an admin to customer/pro before suspending or banning them",
      });
    }
    if (accountStatus !== "active" && !reason?.trim()) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "A reason is required when suspending or banning an account",
      });
    }

    const updated = await this.usersRepo.updateAccountStatus(userId, {
      accountStatus,
      statusReason: reason,
      statusChangedBy: actorId,
    });

    if (accountStatus === "banned") {
      await this.adminRepo.snapshotSessionSignOuts(userId);
      await this.usersRepo.revokeSessions(userId);
    }

    await this.adminRepo.insertAudit({
      actorId,
      action: accountStatus === "active" ? "restore_account" : `set_status_${accountStatus}`,
      targetType: "user",
      targetId: userId,
      metadata: { reason, previous: target.accountStatus },
    });

    return updated;
  }

  async setAdminNotes(actorId: string, userId: string, adminNotes: string) {
    const user = await this.usersRepo.findById(userId);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    const updated = await this.usersRepo.updateAdminNotes(userId, adminNotes);
    await this.adminRepo.insertAudit({
      actorId,
      action: "update_notes",
      targetType: "user",
      targetId: userId,
    });
    return updated;
  }

  async setSharesFrozen(actorId: string, userId: string, sharesFrozen: boolean) {
    const user = await this.usersRepo.findById(userId);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    const updated = await this.usersRepo.setSharesFrozen(userId, sharesFrozen);
    await this.adminRepo.insertAudit({
      actorId,
      action: sharesFrozen ? "freeze_shares" : "unfreeze_shares",
      targetType: "user",
      targetId: userId,
    });
    return updated;
  }

  async setEmailVerified(actorId: string, userId: string, emailVerified: boolean) {
    const user = await this.usersRepo.findById(userId);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    const updated = await this.usersRepo.setEmailVerified(userId, emailVerified);
    await this.adminRepo.insertAudit({
      actorId,
      action: emailVerified ? "verify_email" : "unverify_email",
      targetType: "user",
      targetId: userId,
    });
    return updated;
  }

  async revokeSessions(actorId: string, userId: string) {
    if (actorId === userId) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Use sign out instead of revoking your own sessions from here",
      });
    }
    const user = await this.usersRepo.findById(userId);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    await this.adminRepo.snapshotSessionSignOuts(userId);
    await this.usersRepo.revokeSessions(userId);
    await this.adminRepo.insertAudit({
      actorId,
      action: "revoke_sessions",
      targetType: "user",
      targetId: userId,
    });
    return { success: true };
  }

  async revokeAllShares(actorId: string, userId: string) {
    const user = await this.usersRepo.findById(userId);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    const result = await this.adminRepo.revokeAllSharesForUser(userId);
    await this.adminRepo.insertAudit({
      actorId,
      action: "revoke_all_shares",
      targetType: "user",
      targetId: userId,
      metadata: result,
    });
    return result;
  }

  async revokeAlbumShare(actorId: string, shareId: string) {
    await this.adminRepo.revokeAlbumShare(shareId);
    await this.adminRepo.insertAudit({
      actorId,
      action: "revoke_album_share",
      targetType: "album_share",
      targetId: shareId,
    });
    return { success: true };
  }

  listAudit(params: { search?: string; limit: number; offset: number }) {
    return this.adminRepo.listAudit(params);
  }

  async setUserCredits(
    actorId: string,
    userId: string,
    data: {
      printCredits?: number;
      bookCredits?: number;
      initialPrintCredits?: number;
      initialBookCredits?: number;
    },
  ) {
    const user = await this.usersRepo.findById(userId);
    if (!user) {
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    }
    const credits = await this.creditsRepo.setCredits(userId, data);
    await this.adminRepo.insertAudit({
      actorId,
      action: "set_credits",
      targetType: "user",
      targetId: userId,
      metadata: data,
    });
    return credits;
  }

  async renewUserCredits(actorId: string, userId: string) {
    const user = await this.usersRepo.findById(userId);
    if (!user) {
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    }
    const credits = await this.creditsRepo.renewCredits(userId);
    if (!credits) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "User has no credit balance to renew",
      });
    }
    await this.adminRepo.insertAudit({
      actorId,
      action: "renew_credits",
      targetType: "user",
      targetId: userId,
    });
    return credits;
  }

  // ─── Orders ────────────────────────────────────────────────────────

  listOrders(params: {
    search?: string;
    status?: string;
    productType?: string;
    limit: number;
    offset: number;
  }) {
    return this.adminRepo.listOrders(params);
  }

  async getOrder(id: string) {
    const order = await this.adminRepo.getOrder(id);
    if (!order) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
    }
    const assets = await Promise.all(order.assets.map(async (asset) => {
      if (!asset.ready) return asset;
      const path = asset.kind === "pdf"
        ? storagePaths.order.pdf(order.userId, order.id)
        : storagePaths.order.printReady(order.userId, order.id, String(asset.id));
      const exists = await this.storage.exists(path);
      return { ...asset, ready: exists, url: exists ? await this.storage.getSignedUrl(path, 3600) : null };
    }));
    const sourcePhotos = await Promise.all(order.assets
      .filter((asset) => asset.kind === "jpeg" && asset.photoId)
      .map(async (asset) => {
        const path = asset.storagePath || storagePaths.photo.original(order.userId, String(asset.photoId));
        return { itemId: asset.id, photoId: asset.photoId, filename: asset.filename, url: await this.storage.getSignedUrl(String(path), 3600) };
      }));
    return { ...order, assets, sourcePhotos };
  }

  listPartials(params: { search?: string; limit: number; offset: number }) {
    return this.adminRepo.listPartials(params);
  }

  listShares(params: { search?: string; limit: number; offset: number; kind?: "album" | "book" | "order" }) {
    return this.adminRepo.listShares(params);
  }

  async renewShare(actorId: string, kind: "album" | "book" | "order", shareId: string, days: number) {
    const expiresAt = new Date(Date.now() + days * 86_400_000);
    const share = await this.adminRepo.renewShare(kind, shareId, expiresAt);
    if (!share) throw new TRPCError({ code: "NOT_FOUND", message: "Share link not found" });
    await this.adminRepo.insertAudit({ actorId, action: "renew_share", targetType: `${kind}_share`, targetId: shareId, metadata: { days, expiresAt } });
    return share;
  }

  async revokeShare(actorId: string, kind: "album" | "book" | "order", shareId: string) {
    await this.adminRepo.revokeShare(kind, shareId);
    await this.adminRepo.insertAudit({ actorId, action: "revoke_share", targetType: `${kind}_share`, targetId: shareId });
    return { success: true };
  }

  async deleteFeedback(actorId: string, kind: "order_comment" | "order_like" | "album_comment" | "album_like" | "print_comment" | "print_like", id: string) {
    await this.adminRepo.deleteFeedback(kind, id);
    await this.adminRepo.insertAudit({ actorId, action: "delete_feedback", targetType: kind, targetId: id });
    return { success: true };
  }

  async updateOrderStatus(orderId: string, status: OrderStatus, note?: string) {
    const order = await this.ordersRepo.findById(orderId);
    if (!order) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
    }
    await this.ordersRepo.updateStatus(orderId, status, note);
    return this.adminRepo.getOrder(orderId);
  }

  async cancelOrder(actorId: string, orderId: string, refund = false) {
    const order = await this.ordersRepo.findByIdWithRelations(orderId);
    if (!order) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
    }
    if (TERMINAL_STATUSES.includes(order.status as OrderStatus)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Cannot cancel an order that is already ${order.status.toLowerCase()}`,
      });
    }

    let refunded = 0;
    if (refund && order.status !== "CREATING" && (order.cost ?? 0) > 0) {
      const kind = order.product?.type === "BOOK" ? "book" : "print";
      await this.creditsRepo.addCredits(order.userId, kind, order.cost ?? 0);
      refunded = order.cost ?? 0;
    }

    await this.ordersRepo.updateStatus(orderId, "CANCELLED");
    await this.adminRepo.insertAudit({
      actorId,
      action: "cancel_order",
      targetType: "order",
      targetId: orderId,
      metadata: { refunded, previousStatus: order.status },
    });
    return this.adminRepo.getOrder(orderId);
  }

  async retryOrder(orderId: string) {
    const order = await this.ordersRepo.findById(orderId);
    if (!order) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
    }
    if (order.status !== "FAILED") {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Only failed orders can be retried",
      });
    }

    await this.ordersRepo.incrementRetryCount(orderId);
    await this.ordersRepo.updateStatus(orderId, "CONFIRMED");
    await this.orderQueue.add(
      "process",
      { orderId, userId: order.userId },
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 30000 },
        priority: 1,
      },
    );
    return this.adminRepo.getOrder(orderId);
  }

  // ─── Products ──────────────────────────────────────────────────────

  listProducts() {
    return this.adminRepo.listProducts();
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
    const updated = await this.adminRepo.updateProduct(id, data);
    if (!updated) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
    }
    return updated;
  }

  // ─── Providers ─────────────────────────────────────────────────────

  listProviders() {
    return this.adminRepo.listProviders();
  }

  async updateProvider(
    id: string,
    data: { name?: string; active?: boolean; config?: ProviderConfig },
  ) {
    const updated = await this.adminRepo.updateProvider(id, data);
    if (!updated) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Provider not found" });
    }
    return updated;
  }

  upsertProviderProduct(data: {
    providerId: string;
    productId: string;
    providerSku?: string | null;
    active?: boolean;
  }) {
    return this.adminRepo.upsertProviderProduct(data);
  }

  // ─── Albums ────────────────────────────────────────────────────────

  listAlbums(params: { search?: string; limit: number; offset: number }) {
    return this.adminRepo.listAlbums(params);
  }

  async getAlbum(id: string) {
    const album = await this.adminRepo.getAlbum(id);
    if (!album) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Album not found" });
    }
    return album;
  }

  // ─── System ────────────────────────────────────────────────────────

  async getSystemHealth() {
    const [database, redis] = await Promise.all([
      db
        .execute(sql`select 1 as ok`)
        .then(() => ({ ok: true as const }))
        .catch((error: unknown) => ({
          ok: false as const,
          error: error instanceof Error ? error.message : "Database unreachable",
        })),
      getRedis()
        .ping()
        .then((pong) => ({ ok: pong === "PONG" }))
        .catch((error: unknown) => ({
          ok: false as const,
          error: error instanceof Error ? error.message : "Redis unreachable",
        })),
    ]);

    return {
      database,
      redis,
      timestamp: new Date().toISOString(),
    };
  }

  async getQueueStats() {
    const [orders, previews, cleanup] = await Promise.all([
      this.orderQueue.getJobCounts(),
      this.previewQueue.getJobCounts(),
      this.cleanupQueue.getJobCounts(),
    ]);
    return { orders, previews, cleanup };
  }

  async listFailedJobs(limit = 50) {
    const [orderJobs, previewJobs, cleanupJobs] = await Promise.all([
      this.orderQueue.getFailed(0, limit - 1),
      this.previewQueue.getFailed(0, Math.min(20, limit) - 1),
      this.cleanupQueue.getFailed(0, Math.min(20, limit) - 1),
    ]);

    const mapJobs = (
      queue: "orders" | "previews" | "cleanup",
      jobs: Awaited<ReturnType<Queue["getFailed"]>>,
    ) =>
      jobs.map((job) => ({
        queue,
        id: job.id,
        name: job.name,
        data: job.data,
        failedReason: job.failedReason,
        attemptsMade: job.attemptsMade,
        timestamp: job.timestamp,
        processedOn: job.processedOn,
        finishedOn: job.finishedOn,
      }));

    return [
      ...mapJobs("orders", orderJobs),
      ...mapJobs("previews", previewJobs),
      ...mapJobs("cleanup", cleanupJobs),
    ].sort((a, b) => (b.finishedOn ?? b.timestamp) - (a.finishedOn ?? a.timestamp));
  }

  async retryFailedJob(queueName: "orders" | "previews" | "cleanup", jobId: string) {
    const queue =
      queueName === "orders"
        ? this.orderQueue
        : queueName === "previews"
          ? this.previewQueue
          : this.cleanupQueue;
    const job = await queue.getJob(jobId);
    if (!job) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Job not found" });
    }
    await job.retry();
    return { success: true };
  }
}
