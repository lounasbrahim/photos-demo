import { db, eq } from "@photos/db";
import { users, sessions } from "@photos/db/schema";
import { areSharesBlocked, type AccountStatus, type UserRole } from "@photos/shared";
import { TRPCError } from "@trpc/server";

export class UsersRepo {
  async findById(id: string) {
    return db.query.users.findFirst({ where: eq(users.id, id) });
  }

  async updateRole(userId: string, role: UserRole, proName?: string) {
    const [updated] = await db
      .update(users)
      .set({
        role,
        ...(proName !== undefined ? { proName } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  }

  async updateProName(userId: string, proName: string) {
    const [updated] = await db
      .update(users)
      .set({ proName, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  }

  async updateAccountStatus(
    userId: string,
    data: {
      accountStatus: AccountStatus;
      statusReason?: string | null;
      statusChangedBy: string;
    },
  ) {
    const [updated] = await db
      .update(users)
      .set({
        accountStatus: data.accountStatus,
        statusReason: data.accountStatus === "active" ? null : (data.statusReason ?? null),
        statusChangedAt: new Date(),
        statusChangedBy: data.statusChangedBy,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  }

  async updateAdminNotes(userId: string, adminNotes: string) {
    const [updated] = await db
      .update(users)
      .set({ adminNotes: adminNotes || null, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  }

  async setSharesFrozen(userId: string, sharesFrozen: boolean) {
    const [updated] = await db
      .update(users)
      .set({ sharesFrozen, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  }

  async setEmailVerified(userId: string, emailVerified: boolean) {
    const [updated] = await db
      .update(users)
      .set({ emailVerified, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  }

  async revokeSessions(userId: string) {
    await db.delete(sessions).where(eq(sessions.userId, userId));
  }

  async countSessions(userId: string) {
    const rows = await db.query.sessions.findMany({
      where: eq(sessions.userId, userId),
      columns: { id: true },
    });
    return rows.length;
  }

  async assertSharesAllowed(userId: string) {
    const user = await this.findById(userId);
    if (!user || areSharesBlocked(user.accountStatus, user.sharesFrozen)) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Share not found or has been revoked",
      });
    }
  }
}
