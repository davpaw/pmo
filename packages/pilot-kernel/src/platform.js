import { BASE_ERRORS } from './errors.js'
import { appendEntry, seedLedger, tamperLedger, verifyLedger } from './ledger.js'
import { definePart } from './part.js'

/**
 * Platform part: the audit ledger and its degraded mode. Every host includes
 * it. What a role may do with it is decided by grants a module declares:
 *   ledger.verify         run the integrity check
 *   platform.inject-fault break the ledger to rehearse an outage
 *   platform.recover      restore the ledger from backup
 */
export const platformPart = definePart({
  id: 'platform',
  errors: BASE_ERRORS,
  state: (ctx) => ({
    ledger: seedLedger(ctx.clock, ctx.ledgerSeed),
    ledgerBackup: null,
    platform: { mode: 'normal', brokenAt: null, recoveredAt: null },
    verification: null,
  }),
  actions: (ctx) => ({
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
