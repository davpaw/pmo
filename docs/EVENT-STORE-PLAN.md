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
