import "dotenv/config";
import { eq } from "@photos/db";
import { db } from "@photos/db";
import { users } from "@photos/db/schema";

const email = process.argv[2]?.trim().toLowerCase();

if (!email) {
  console.error("Usage: pnpm --filter @photos/server promote-admin -- you@example.com");
  process.exit(1);
}

const user = await db.query.users.findFirst({ where: eq(users.email, email) });
if (!user) {
  console.error(`No user found with email ${email}`);
  process.exit(1);
}

await db
  .update(users)
  .set({ role: "admin", updatedAt: new Date() })
  .where(eq(users.id, user.id));

console.log(`Promoted ${email} (${user.id}) to admin.`);
process.exit(0);
