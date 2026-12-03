# Photos Platform v2

Modern rewrite of the Photos Platform — a photo management and book creation system.

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20+ |
| Language | TypeScript 5.x |
| Database | PostgreSQL 16 (Drizzle ORM) |
| API | tRPC v11 + Hono |
| Auth | Better-Auth (self-hosted) |
| File Storage | S3-compatible (MinIO for dev) |
| Job Queue | BullMQ (Redis) |
| Monorepo | pnpm + Turborepo |
| Deployment | Docker containers |

## Project Structure

```
my-photos-v2/
├── apps/
│   ├── web/                 ← Customer / pro app (port 3000)
│   ├── admin/               ← Admin console (port 3002, admin role only)
│   ├── server/              ← Hono + tRPC backend (port 3001)
│   └── mobile/              ← Capacitor wrapper around web
├── packages/
│   ├── db/                  ← Drizzle schema, migrations, seed
│   └── shared/              ← Types, utilities (nanoid)
├── docker-compose.yml       ← PostgreSQL (5433), Redis (6380), MinIO (9000)
├── turbo.json               ← Turborepo task config
└── .env                     ← Environment variables
```

## Quick Start

### Prerequisites

- Node.js 20+
- pnpm 9+
- Docker & Docker Compose

### Setup

```bash
# 1. Install dependencies
pnpm install

# 2. Start infrastructure
docker compose up -d

# 3. Push database schema
pnpm db:push

# 4. Seed products and providers
pnpm db:seed

# 5. Start the server
pnpm --filter @photos/server dev
```

### Verify

- **Health check:** http://localhost:3001/health
- **tRPC endpoint:** http://localhost:3001/trpc
- **Auth endpoint:** http://localhost:3001/api/auth
- **MinIO console:** http://localhost:9001 (minioadmin / minioadmin)

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Start all apps in dev mode |
| `pnpm dev:web` | Customer / pro web app (port 3000) |
| `pnpm dev:admin` | Admin console (port 3002) |
| `pnpm dev:server` | API server (port 3001) |
| `pnpm promote-admin -- you@example.com` | Grant the admin role to an existing user |
| `pnpm build` | Build all packages |
| `pnpm typecheck` | TypeScript check across all packages |
| `pnpm db:push` | Push schema to database (dev) |
| `pnpm db:generate` | Generate SQL migration files |
| `pnpm db:migrate` | Run migrations (production) |
| `pnpm db:seed` | Seed products and providers |
| `pnpm db:studio` | Open Drizzle Studio (DB browser) |

## Infrastructure Ports

| Service | Host Port | Internal Port |
|---|---|---|
| PostgreSQL | 5433 | 5432 |
| Redis | 6380 | 6379 |
| MinIO (S3) | 9000 | 9000 |
| MinIO Console | 9001 | 9001 |
| Server | 3001 | 3001 |

Native bundles must set `VITE_PUBLIC_WEB_URL` to the browser-facing web app
origin used in copied share links. `VITE_API_BASE_URL` is only the backend
origin and must not be used for share URLs. A native development build loaded
from a non-local HTTP(S) Capacitor server URL may use that server's origin.

## Architecture Overview

```
Client (Next.js - future)
    │
    ▼
┌─────────────────────────────┐
│  Hono Server (port 3001)    │
│  ├── /api/auth/** (Better-Auth)
│  ├── /trpc/* (tRPC routes)  │
│  └── /webhooks/:providerId  │
└─────────────┬───────────────┘
              │
    ┌─────────┼─────────┐
    ▼         ▼         ▼
 Services  BullMQ    Storage
 (logic)   (jobs)    (S3)
    │         │
    ▼         ▼
 Repositories
    │
    ▼
 PostgreSQL (Drizzle ORM)
```

The server follows a **layered architecture**:

1. **Routes** (tRPC) — Input validation (Zod), auth, call services
2. **Services** — Business logic, orchestration
3. **Repositories** — Database queries (Drizzle)
4. **Jobs** — Async processing (BullMQ workers)
5. **Providers** — External print service adapters

## Note

Copie de démonstration, destinée à présenter la structure du code. Les secrets, médias, fichiers de design et une dépendance privée ont été retirés : le projet n’est pas exécutable tel quel.
