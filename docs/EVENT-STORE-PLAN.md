# Event store plan

The event backbone in `packages/demo-state/src/event-backbone.js` is a browser stand-in. This is the interface a server event store must keep, so the twin, projections and subscribers do not change when it arrives (Phase 7).

## Interface to preserve

| Operation | Today | Server store |
| --- | --- | --- |
| `append(event)` | Validates the envelope, writes to `localStorage`, returns `{ seq, event }` | Same contract, durable, `seq` assigned by the store |
| `all({ type, entity, until })` | Reads the whole log and filters | Indexed query by type, entity ref and time |
| `subscribe(pattern, listener)` | In-process bus plus a `BroadcastChannel` for other tabs | Server push (SSE or WebSocket) with the same patterns: exact type, `prefix.*`, `*` |
| `count()` | Length of the log | Head sequence number |

The envelope is `src/contracts/event.js` and does not change.

## Durable store decision (step 3.2.2)

**Decision.** Managed Postgres, with the platform server hosted on Vercel.

**Why.**

- Vercel functions have no persistent local disk and run as many short-lived instances. The file store (`packages/platform-server/src/file-storage.js`) assumes one host with a writable directory, so it cannot back a Vercel deployment.
- `seq` assignment, idempotent append, and the audit hash chain need transactions and a single writer per key. Postgres gives these natively: a sequence or `SELECT ... FOR UPDATE` for ordering, a unique constraint on event `id` for idempotence, and advisory locks for per-key exclusion.
- Managed Postgres supplies backup, point-in-time recovery and encryption at rest, which the student-record claims need.
- Indexed reads by type, entity and time (the `all` row above) are ordinary indexes.

**Rejected.**

| Option | Why not |
| --- | --- |
| Keep file storage | No durable disk on Vercel; lock files do not work across instances. |
| SQLite (file, or a hosted variant such as Turso) | A local file has the same disk problem on Vercel. A hosted variant adds a second vendor and weaker locking guarantees than Postgres for concurrent writers. |
| Document or key-value store | Gives up multi-row transactions and the unique-constraint idempotence that append relies on. |
| Blob storage | Whole-object rewrites cannot give atomic append or per-key locks. |

**Provider.** Any standard managed Postgres reachable from Vercel (the Vercel Marketplace Postgres providers are the default). Use only standard SQL and the `pg` wire protocol, so the provider can change. The connection string is read by the platform server only and lives in `.env.local` and the Vercel project settings (G-023).

**Consequences.**

- Drivers are asynchronous, but `getItem` and `setItem` are synchronous today. The adapter step (3.2.4) must either introduce an async storage interface across callers or load and flush through a per-request in-memory cache. Decide there; do not widen the interface in the meantime.
- Serverless instances hold no state between requests, so any cache is per request.
- Pooled connections are required (serverless connection limits).
- Migrations are versioned SQL files applied before deploy.
- OIDC options are limited to those that work with stateless functions (3.3.2).

### Interface requirements for any durable store

The adapter must meet these before it replaces `createFileStorage`:

1. **Atomic append.** An event is stored whole with its store-assigned `seq` in one transaction, or not at all.
2. **Gap-free, monotonic `seq`.** Concurrent appends are serialized so readers never observe `seq` N+1 before N is committed.
3. **Idempotent append.** A repeated event `id` returns the existing entry and writes nothing (unique constraint).
4. **Per-key lock.** The equivalent of `withLock(key, fn)`: a read-modify-write on one key (for example the audit chain head) is exclusive across all instances, with a bounded wait and release on failure. Use a transaction-scoped advisory lock or row lock, not process memory.
5. **Read filtering.** `all` and `subscribe` apply the role and student-visibility rule in the store, not only in the caller. Restricted fields are never returned to a role that may not see them.
6. **Append-only.** The application role cannot update or delete event rows; the audit chain can be re-verified from the table.
7. **Failure is visible.** A failed write sets the same `failed` state the file store exposes, and the server stops accepting changes rather than act without a record. `recover()` proves the database is writable again.
8. **Safe keys.** Keys keep the existing restricted alphabet and are bound as parameters, never concatenated into SQL.
9. **Least privilege.** The application role has only the rights it needs; data and backups are encrypted.
10. **Same interface.** `getItem`, `setItem`, `removeItem`, `keys`, `withLock` and `failed` keep their meaning, so the event store, audit log, proposals and policies do not change.

## What the server adds

- **Authoritative ordering.** `seq` is assigned once, by the store. Clients stop trusting `at` for order; `asOf` should filter on `seq` or a server-stamped time.
- **Authentication.** The server sets `actor` from the session. A client can no longer claim to be a person or an agent.
- **Tamper evidence that holds.** The audit log's hash chain moves server-side, where a client cannot replace it wholesale.
- **Access control on read.** Events about a student are visible only to roles allowed to see that student. The twin, not the store, is where this is enforced for projections; the store must still filter `all` and `subscribe`.
- **Idempotent append.** Appending an event whose `id` already exists returns the existing entry. The twin already ignores a repeated id.
- **Compaction.** Projections are rebuilt from the log, so the log is the source of truth. Add periodic snapshots of projection state keyed by `seq`, so a rebuild replays only the tail.

## Migration

1. Implement the interface above behind `createEventBackbone({ log, bus })`, which already takes both as parameters.
2. Run the server store beside the browser log and compare projections for the same scenarios.
3. Switch `getEventBackbone()` to the server-backed one and keep the browser log only as an offline demo mode.

## Known gaps until then

- The browser log is uncapped and held in `localStorage`, so a long session can fill it. The store then falls back to memory and the log stops surviving a reload.
- Events from another tab arrive over `BroadcastChannel` in arrival order, not `seq` order.
- Anyone with the browser can append events. Nothing here is a security boundary.
