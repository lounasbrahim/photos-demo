# @photos/server

Backend API server built with Hono + tRPC.

## Running

```bash
# Development (hot reload)
pnpm dev

# Build
pnpm build

# Production
pnpm start

# Typecheck
pnpm typecheck
```

The server starts at `http://localhost:3001`.

## Endpoints

| Path | Method | Description |
|---|---|---|
| `/health` | GET | Health check |
| `/api/auth/**` | GET/POST | Better-Auth (sign-up, sign-in, sessions) |
| `/trpc/*` | GET/POST | tRPC API routes |
| `/webhooks/:providerId` | POST | Print provider status callbacks |

## tRPC Routers

| Router | Procedures | Description |
|---|---|---|
| `photos` | `list`, `getById`, `getSignedUrl`, `delete` | Photo CRUD and signed URL generation |
| `albums` | `list`, `getById`, `create`, `update`, `delete`, `addPhoto`, `removePhoto`, `createShare`, `getShared` | Album management and sharing |
| `books` | `getByOrderId`, `getById`, `create`, `updatePage`, `updateAllPages` | Book CRUD and page editing |
| `orders` | `list`, `getById`, `create`, `setShipTo`, `confirm` | Order lifecycle |
| `products` | `list`, `getById` | Product catalog (public) |
| `credits` | `get` | Credit balance (auto-initializes) |
| `admin` | `dashboard`, `users.*`, `orders.*`, `products.*`, `providers.*`, `albums.*`, `system.*` | Admin-only platform console |

## Architecture

```
src/
├── index.ts                 ← Entry point — wires everything together
│
├── auth/
│   └── auth.ts              ← Better-Auth config (email/password, sessions)
│
├── trpc/
│   ├── trpc.ts              ← tRPC instance, publicProcedure, protectedProcedure
│   ├── context.ts           ← Request context (user session, DB, services)
│   └── router.ts            ← Root router combining all sub-routers
│
├── routes/                  ← tRPC routers — input validation, call services
│   ├── photos.ts
│   ├── albums.ts
│   ├── books.ts
│   ├── orders.ts
│   ├── products.ts
│   └── credits.ts
│
├── services/                ← Business logic — no DB, no HTTP
│   ├── index.ts             ← Service factory (createServices)
│   ├── photos.service.ts    ← Upload, signed URLs, delete
│   ├── albums.service.ts    ← CRUD, sharing, photo management
│   ├── books.service.ts     ← Create from template, page updates
│   ├── orders.service.ts    ← Confirm, credit spending, provider submission
│   └── credits.service.ts   ← Initialize, balance, renewal
│
├── repositories/            ← Database queries (Drizzle)
│   ├── photos.repo.ts
│   ├── albums.repo.ts
│   ├── books.repo.ts
│   ├── orders.repo.ts
│   ├── products.repo.ts
│   ├── credits.repo.ts
│   └── sources.repo.ts
│
├── jobs/                    ← BullMQ async processing
│   ├── queue.ts             ← Queue definitions + Redis connection
│   ├── process-order.job.ts ← Order pipeline (copy → crop → PDF → submit)
│   └── workers.ts           ← Worker startup
│
├── providers/               ← Print provider adapters
│   ├── print-provider.ts    ← PrintProvider interface
│   ├── self-print.provider.ts ← PDF-only provider (no external API)
│   └── registry.ts          ← Provider lookup by ID
│
├── storage/                 ← S3-compatible file storage
│   ├── storage.ts           ← StorageService interface
│   ├── s3.storage.ts        ← AWS S3 / MinIO implementation
│   └── paths.ts             ← Storage path conventions
│
├── webhooks/
│   └── provider-callback.ts ← Inbound provider status updates
│
└── lib/
    ├── env.ts               ← Environment variable validation
    └── id.ts                ← ID generation (re-exports nanoid)
```

## Layered Architecture Rules

1. **Routes** call **services**, never repositories directly
2. **Services** call **repositories**, never the database directly
3. **Services** never access other services' repositories
4. **Jobs** are services triggered by a queue
5. **Providers** implement interfaces — services don't know which provider is used

## Auth Flow

```
POST /api/auth/sign-up   → Creates user + hashed password + session
POST /api/auth/sign-in   → Validates credentials → sets httpOnly cookie
GET  /trpc/*             → Cookie read → session lookup → ctx.user populated
```

Protected tRPC procedures check `ctx.user` — if null, returns `UNAUTHORIZED`.

## Order Processing Flow

```
1. User creates order       → orders.create (status: CREATING)
2. User sets shipping       → orders.setShipTo
3. User confirms            → orders.confirm
   ├── Spends credits
   ├── Chooses provider
   ├── Creates fulfillment record
   └── Enqueues BullMQ job
4. Worker processes order:
   ├── COPYING_FILES   → Copy originals to working dir
   ├── CROPPING        → Apply crop settings with Sharp
   ├── GENERATING_PDF  → HTML → PDF (books only)
   ├── UPLOADING       → Submit to print provider
   └── SUBMITTED       → Done (or FAILED on error)
5. Provider webhook         → Updates order status (PRINTING → SHIPPED → DELIVERED)
```

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |
| `REDIS_URL` | Yes | — | Redis connection string |
| `S3_ENDPOINT` | Yes | — | S3-compatible endpoint |
| `S3_REGION` | No | `us-east-1` | S3 region |
| `S3_BUCKET` | Yes | — | S3 bucket name |
| `S3_ACCESS_KEY` | Yes | — | S3 access key |
| `S3_SECRET_KEY` | Yes | — | S3 secret key |
| `PORT` | No | `3001` | Server port |
| `NODE_ENV` | No | `development` | Environment |
| `BETTER_AUTH_SECRET` | Yes | — | Auth signing secret |
| `BETTER_AUTH_URL` | Yes | — | Public app URL used by Better Auth (e.g. `http://localhost:3000` in dev with Vite proxy) |
