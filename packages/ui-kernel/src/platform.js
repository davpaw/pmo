import { BASE_ERRORS } from './errors.js'
import { appendEntry, seedLedger, tamperLedger, verifyLedger } from './ledger.js'
import { definePart } from './part.js'
import { SESSION_STATUSES, READ_STATUS, classifyRead } from './reads.js'

/**
 * Platform part: the audit ledger and its degraded mode. Every host includes
 * it. What a role may do with it is decided by grants a module declares:
 *   ledger.verify         run the integrity check
 *   platform.inject-fault break the ledger to rehearse an outage
 *   platform.recover      restore the ledger from backup
 * It also records what each read from the platform returned (see reads.js) and
 * whether the person's session ended or a step-up is needed.
 */
export const platformPart = definePart({
  id: 'platform',
  errors: BASE_ERRORS,
  state: (ctx) => ({
    ledger: seedLedger(ctx.clock, ctx.ledgerSeed),
    ledgerBackup: null,
    platform: { mode: 'normal', brokenAt: null, recoveredAt: null },
    verification: null,
    reads: {},
    session: null,
  }),
  actions: (ctx) => ({
    /** A screen has asked the platform for a read unit and is waiting. */
    requestRead(unitId) {
      if (!ctx.isReadUnit(unitId)) return { ok: false, code: 'UNKNOWN_READ' }
      ctx.set({ reads: { ...ctx.get().reads, [unitId]: { status: READ_STATUS.LOADING, at: ctx.nowIso() } } })
      return { ok: true }
    },

    /**
     * Records what the platform answered, `{ status, body }`. The route and
     * drawer are left as they are, so an ended session or a step-up never moves
     * the person off the screen they were on.
     */
    receiveRead(unitId, response) {
      if (!ctx.isReadUnit(unitId)) return { ok: false, code: 'UNKNOWN_READ' }
      const state = ctx.get()
      const classified = classifyRead(response)
      const readMeta = ctx.readMeta?.(unitId)
      const read = { ...classified, at: ctx.nowIso() }
      if (readMeta?.retainData && response?.status >= 200 && response.status < 300) {
        const body = response.body
        const data = body?.data && typeof body.data === 'object' ? body.data : body
        if (data && typeof data === 'object') read.data = data
      }
      const patch = { reads: { ...state.reads, [unitId]: read } }
      const kind = SESSION_STATUSES[read.status]
      // An ended session outranks a step-up: signing in again comes first.
      if (kind && state.session?.kind !== 'expired') patch.session = { kind, place: { role: state.role, route: state.route }, at: read.at }
      ctx.set(patch)
      return { ok: true, status: read.status }
    },

    /**
     * The person has signed in again or confirmed. The reads the interruption
     * stopped go back to loading, and their ids are returned so the caller can
     * ask again.
     */
    resumeSession() {
      const state = ctx.get()
      if (!state.session) return { ok: false, code: 'NOT_READY' }
      const stopped = Object.keys(state.reads).filter((id) => SESSION_STATUSES[state.reads[id].status])
      const reads = { ...state.reads }
      for (const id of stopped) reads[id] = { status: READ_STATUS.LOADING, at: ctx.nowIso() }
      ctx.set({ reads, session: null })
      return { ok: true, retry: stopped }
    },

    verifyLedger() {
      if (!ctx.can('ledger.verify')) return ctx.denied()
      const state = ctx.get()
      const result = verifyLedger(state.ledger)
      const patch = { verification: { ...result, at: ctx.nowIso() } }
      if (!result.ok && !ctx.degraded()) {
        patch.platform = { ...state.platform, mode: 'degraded', brokenAt: result.brokenAt }
        Object.assign(patch, ctx.flash(`Integrity check failed at entry ${result.brokenAt}. Changes are paused.`, 'warn'))
      } else {
        Object.assign(patch, ctx.flash(result.ok ? `Chain verified: ${result.length} entries.` : `Still failing at entry ${result.brokenAt}.`, result.ok ? 'ok' : 'warn'))
      }
      ctx.set(patch)
      return { ok: result.ok, code: result.ok ? undefined : 'LEDGER_INTEGRITY', brokenAt: result.brokenAt }
    },

    injectFault() {
      if (!ctx.can('platform.inject-fault')) return ctx.denied()
      if (ctx.degraded()) return { ok: false, code: 'NOT_READY' }
      const state = ctx.get()
      const tampered = tamperLedger(state.ledger)
      const result = verifyLedger(tampered)
      ctx.set({
        ledgerBackup: state.ledger, ledger: tampered,
        platform: { ...state.platform, mode: 'degraded', brokenAt: result.brokenAt },
        verification: { ...result, at: ctx.nowIso() },
        ...ctx.flash(`Demo fault injected. The integrity check failed at entry ${result.brokenAt}.`, 'warn'),
      })
      return { ok: true }
    },

    recover(reason) {
      if (!ctx.can('platform.recover')) return ctx.denied()
      if (!ctx.degraded()) return { ok: false, code: 'NOT_READY' }
      const why = ctx.reasonOf(reason)
      if (why.length < 3) return ctx.fail('ACCESS_REASON_REQUIRED', { flash: ctx.flash('A reason is required to recover.', 'warn').flash })
      const state = ctx.get()
      const restored = state.ledgerBackup || state.ledger
      const ledger = appendEntry(restored, { at: ctx.nowIso(), actor: ctx.actor(), action: 'platform.recovered', subject: 'ledger', summary: `Recovered from backup: ${why}` })
      const result = verifyLedger(ledger)
      ctx.set({
        ledger, ledgerBackup: null,
        platform: { mode: result.ok ? 'normal' : 'degraded', brokenAt: result.brokenAt, recoveredAt: ctx.nowIso() },
        verification: { ...result, at: ctx.nowIso() },
        ...ctx.flash(result.ok ? 'Recovered. Changes are allowed again.' : 'Recovery failed. The chain is still broken.', result.ok ? 'ok' : 'warn'),
      })
      return { ok: result.ok }
    },
  }),
})
