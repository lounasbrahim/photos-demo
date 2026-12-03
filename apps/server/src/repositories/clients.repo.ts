import { db, eq, and, desc } from "@photos/db";
import { clients } from "@photos/db/schema";
import { nanoid } from "../lib/id";

export class ClientsRepo {
  async findByProUserId(proUserId: string) {
    return db.query.clients.findMany({
      where: eq(clients.proUserId, proUserId),
      orderBy: [desc(clients.updatedAt)],
    });
  }

  async findByIdForPro(proUserId: string, clientId: string) {
    return db.query.clients.findFirst({
      where: and(eq(clients.id, clientId), eq(clients.proUserId, proUserId)),
    });
  }

  async create(data: {
    proUserId: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    notes?: string | null;
  }) {
    const [client] = await db
      .insert(clients)
      .values({
        id: nanoid(),
        proUserId: data.proUserId,
        name: data.name,
        email: data.email ?? null,
        phone: data.phone ?? null,
        notes: data.notes ?? null,
      })
      .returning();
    return client;
  }

  async update(
    proUserId: string,
    clientId: string,
    data: { name?: string; email?: string | null; phone?: string | null; notes?: string | null },
  ) {
    const [client] = await db
      .update(clients)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(clients.id, clientId), eq(clients.proUserId, proUserId)))
      .returning();
    return client ?? null;
  }

  async delete(proUserId: string, clientId: string) {
    const [deleted] = await db
      .delete(clients)
      .where(and(eq(clients.id, clientId), eq(clients.proUserId, proUserId)))
      .returning();
    return deleted ?? null;
  }
}
