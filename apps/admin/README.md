# @photos/admin

Internal operator console for Hikaya. Separate from the customer/pro web app, and reachable only by users with the `admin` role.

## Run

```bash
pnpm dev:admin
```

Opens at http://localhost:3002 (proxies `/api` and `/trpc` to the server on 3001).

## First admin

Sign up normally in the customer app, then:

```bash
pnpm promote-admin -- you@example.com
```

Sign in on the admin app with that account.

## What it covers

| Area | Capabilities |
|---|---|
| Overview | Users, orders, credits spent, photos/albums, status breakdown |
| Users | Search, role, credits, suspend/ban/restore, freeze shares, kick sessions, notes |
| Orders | Filter, inspect shipping/fulfillment, set status, retry failed, cancel (+ optional credit refund) |
| Audit | Operator actions: bans, credits, role changes, cancelled orders, revoked shares |
| Products | Shop visibility, names, credit cost, catalog price |
| Providers | Enable/disable labs, map products and SKUs |
| Albums | Read-only gallery lookup, shares, linked orders |
| System | Postgres/Redis health, BullMQ counts, retry failed jobs |

Admin APIs live under `admin.*` tRPC procedures and reject non-admin sessions.

## Moderation

| Status | Login | Mutations | Public share links |
|---|---|---|---|
| Active | Yes | Yes | Yes (unless frozen) |
| Suspended | Yes | Blocked | 404 |
| Banned | No — sessions revoked | No | 404 |

Every ban, credit change, role change, and cancelled order is written to the audit log.

