import { db, eq, and, gte, sql } from "@photos/db";
import { userCredits } from "@photos/db/schema";
import { nanoid } from "../lib/id";

export class CreditsRepo {
  async findByUserId(userId: string) {
    return db.query.userCredits.findFirst({
      where: eq(userCredits.userId, userId),
    });
  }

  async create(data: {
    userId: string;
    printCredits: number;
    bookCredits: number;
  }) {
    const [credits] = await db
      .insert(userCredits)
      .values({
        id: nanoid(),
        ...data,
        initialPrintCredits: data.printCredits,
        initialBookCredits: data.bookCredits,
      })
      .returning();
    return credits;
  }

  async spendPrintCredits(userId: string, amount: number) {
    const result = await db
      .update(userCredits)
      .set({
        printCredits: sql`${userCredits.printCredits} - ${amount}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(userCredits.userId, userId),
          gte(userCredits.printCredits, amount),
        ),
      )
      .returning();
    return result[0] ?? null;
  }

  async spendBookCredits(userId: string, amount: number) {
    const result = await db
      .update(userCredits)
      .set({
        bookCredits: sql`${userCredits.bookCredits} - ${amount}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(userCredits.userId, userId),
          gte(userCredits.bookCredits, amount),
        ),
      )
      .returning();
    return result[0] ?? null;
  }

  async setCredits(
    userId: string,
    data: {
      printCredits?: number;
      bookCredits?: number;
      initialPrintCredits?: number;
      initialBookCredits?: number;
    },
  ) {
    const existing = await this.findByUserId(userId);
    if (!existing) {
      return this.create({
        userId,
        printCredits: data.printCredits ?? 0,
        bookCredits: data.bookCredits ?? 0,
      });
    }

    const [updated] = await db
      .update(userCredits)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(userCredits.userId, userId))
      .returning();
    return updated ?? null;
  }

  async renewCredits(userId: string) {
    const credits = await this.findByUserId(userId);
    if (!credits) return null;

    const [updated] = await db
      .update(userCredits)
      .set({
        printCredits: credits.initialPrintCredits,
        bookCredits: credits.initialBookCredits,
        lastRenewalAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userCredits.userId, userId))
      .returning();
    return updated;
  }

  async addCredits(userId: string, kind: "print" | "book", amount: number) {
    if (amount <= 0) return this.findByUserId(userId);
    const existing = await this.findByUserId(userId);
    if (!existing) {
      return this.create({
        userId,
        printCredits: kind === "print" ? amount : 0,
        bookCredits: kind === "book" ? amount : 0,
      });
    }
    const [updated] = await db
      .update(userCredits)
      .set({
        printCredits:
          kind === "print"
            ? sql`${userCredits.printCredits} + ${amount}`
            : userCredits.printCredits,
        bookCredits:
          kind === "book"
            ? sql`${userCredits.bookCredits} + ${amount}`
            : userCredits.bookCredits,
        updatedAt: new Date(),
      })
      .where(eq(userCredits.userId, userId))
      .returning();
    return updated ?? null;
  }
}
