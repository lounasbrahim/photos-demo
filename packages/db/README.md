# @photos/db

Database package — Drizzle ORM schema, connection, migrations, and seed data.

## Tables

| Table | Description |
|---|---|
| `users` | User accounts |
| `sessions` | Auth sessions (Better-Auth managed) |
| `accounts` | OAuth + credential accounts |
| `verifications` | Email verification & password reset tokens |
| `user_credits` | Print and book credit balances |
| `photos` | Photo metadata and storage references |
| `photo_sources` | Photo import sources (upload, Google Photos) |
| `photo_cleanup_queue` | Queued photo deletions |
| `albums` | Photo albums |
| `album_photos` | Album ↔ Photo join table |
| `album_shares` | Public album share tokens |
| `products` | Product catalog (book formats, print types) |
| `orders` | Order lifecycle and status tracking |
| `order_fulfillment` | Print provider submission details |
| `album_orders` | Album ↔ Order join table |
| `books` | Book metadata (linked to order + product) |
| `book_pages` | Individual book pages (layout, photos, texts, colors) |
| `print_infos` | Photo print order details |
| `print_info_items` | Individual photos in a print order |
| `print_providers` | Registered print providers (self, prodigi, etc.) |
| `provider_products` | Which products each provider supports |

## Entity Relationships

```
users
  ├── 1:N → photos
  ├── 1:N → albums
  │           ├── N:M → photos (via album_photos)
  │           └── 1:N → album_shares
  ├── 1:N → photo_sources
  ├── 1:1 → user_credits
  └── 1:N → orders
              ├── 1:1 → books → 1:N → book_pages
              ├── 1:1 → print_infos → 1:N → print_info_items
              ├── 1:1 → order_fulfillment → print_providers
              └── N:M → albums (via album_orders)

products ← N:M → print_providers (via provider_products)
```

## Usage

```typescript
// Import connection + query helpers
import { db, eq, and, asc } from "@photos/db";

// Import schema tables
import { photos, albums, books, bookPages } from "@photos/db/schema";

// Query example
const userPhotos = await db.query.photos.findMany({
  where: eq(photos.userId, "user-123"),
  orderBy: [asc(photos.createdAt)],
});

// Relational query
const bookWithPages = await db.query.books.findFirst({
  where: eq(books.id, "book-123"),
  with: {
    pages: { orderBy: [asc(bookPages.pageIndex)] },
    product: true,
  },
});
```

## Schema Files

```
schema/
├── auth.ts          ← users, sessions, accounts, verifications
├── credits.ts       ← user_credits
├── photos.ts        ← photos, photo_sources, photo_cleanup_queue
├── albums.ts        ← albums, album_photos, album_shares
├── products.ts      ← products (specs, layouts, fonts as JSONB)
├── orders.ts        ← orders, order_fulfillment, album_orders
├── books.ts         ← books, book_pages
├── print-info.ts    ← print_infos, print_info_items
├── providers.ts     ← print_providers, provider_products
└── index.ts         ← Re-exports everything
```

## Scripts

```bash
pnpm push        # Push schema to DB (dev — no migration files)
pnpm generate    # Generate SQL migration files
pnpm migrate     # Run migrations (production)
pnpm seed        # Seed products + providers
pnpm studio      # Open Drizzle Studio (visual DB browser)
```

## Design Decisions

**Why JSONB for book page content?**
Photos, texts, colors, and backgrounds arrays per page are always read/written together, are small (max 4 items), and position matters. Normalizing into separate tables would add JOIN complexity without benefit.

**Why products in the database?**
Product specs (dimensions, layouts, fonts) are stored as JSONB in the `products` table instead of code constants. This allows adding new book formats without code deploys and enables an admin UI.

**Why separate `order_fulfillment` table?**
Provider-specific data (external order IDs, API responses, webhook state) is isolated from the core order model. The `orders` table stays clean and provider-agnostic.
