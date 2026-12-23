import { definePart } from '@highered/ui-kernel'
import { bindings, settle } from './controller.js'
import { assistBody } from './assist.js'
import { RESOURCE_IDS, browseOf, currentReleaseKey, recordOf } from './model.js'
import { allowsBrowsePath, capabilitiesPath, cursorOf, initialBrowse, instructorsPath, reduceBrowse, searchPath } from './query.js'

/**
 * The browse screens on a page with no platform (the standalone development page and tests): the same choices, the same
 * reads and the same screens, with a `source(path)` that answers as the platform would. Without a source nothing is read and
 * the screens say browsing is not connected.
 */
const NOT_CONNECTED = { status: 501, body: { error: { code: 'NOT_IMPLEMENTED', message: 'No catalog source is connected.' } } }
const invalid = { status: 400, body: { error: { code: 'QUERY_INVALID', message: 'That read is not allowed.' } } }

const readOne = (source, path) => recordOf(!source ? NOT_CONNECTED : allowsBrowsePath(path) ? source(path) : invalid)

/** Every read the current choices need, then the follow-up the choices imply (the first course, the release check). */
export const readAll = (source, ui) => {
  let current = ui
  let reads = {}
  for (let pass = 0; pass < 3; pass += 1) {
    reads = {
      capabilities: readOne(source, capabilitiesPath(current.query.period)),
      results: readOne(source, searchPath(current.query, cursorOf(current))),
      instructors: readOne(source, instructorsPath(current.instructorText, current.query.period)),
    }
    const settled = settle(current, reads)
    const reread = JSON.stringify(settled.ui.pages) !== JSON.stringify(current.pages) || settled.ui.query !== current.query
    current = settled.ui
    if (!reread) { if (settled.detailPath) reads.detail = readOne(source, settled.detailPath); break }
  }
  return { ui: current, reads }
}

/** `assist(body)` answers as the platform's assistant route would, with `{ status, body }`; without one the screens say help is not connected. */
export const createCatalogBrowsePart = ({ source = null, assist = null } = {}) => {
  const fresh = (ui = initialBrowse()) => { const { ui: settled, reads } = readAll(source, ui); return { catalogBrowse: settled, catalogBrowseReads: reads } }
  return definePart({
    id: 'catalog-browse-state',
    state: () => ({ ...fresh(), catalogBrowseFixture: Boolean(source?.fixture) }),
    // A different person or role never sees the previous person's page, picked course or comparison.
    onRoleChange: () => fresh(),
    actions: (ctx) => ({
      browseAct(action) {
        if (!ctx.can('catalog.browse')) return ctx.denied()
        const state = ctx.get()
        const ui = browseOf(state)
        const next = reduceBrowse(ui, action)
        if (action.type === 'open') ctx.set({ route: 'browse' })
        if (action.type === 'assistAsk') {
          const asking = reduceBrowse(ui, action)
          if (asking.assist.status !== 'asking') return { ok: true }
          let response = { status: 501, body: { error: { code: 'NOT_IMPLEMENTED' } } }
          if (typeof assist === 'function') { try { response = assist(assistBody({ ui: asking, text: action.text, choice: action.choice, releaseKey: currentReleaseKey(state) })) } catch { response = { status: 0 } } }
          ctx.set({ catalogBrowse: reduceBrowse(asking, { type: 'assistResult', seq: asking.assist.seq, response }) })
          return { ok: true }
        }
        const reads = ['search', 'patch', 'remove', 'clear', 'sort', 'next', 'previous', 'first', 'restart', 'retry', 'restore', 'select', 'open', 'assistApply', 'assistUndo'].includes(action.type)
        if (!reads) { ctx.set({ catalogBrowse: next }); return { ok: true } }
        if (action.type === 'select' || action.type === 'open') {
          const known = state.catalogBrowseReads ?? {}
          const { ui: settled, reads: fresher } = readAll(source, next)
          ctx.set({ catalogBrowse: settled, catalogBrowseReads: { ...known, ...fresher } })
          return { ok: true }
        }
        ctx.set(fresh(next))
        return { ok: true }
      },
      /** The page address names a state: take it, read again, and show it. */
      browseRestore(restored) {
        if (!ctx.can('catalog.browse')) return ctx.denied()
        ctx.set(fresh({ ...initialBrowse(), ...restored }))
        return { ok: true }
      },
    }),
    bindings,
  })
}

export { RESOURCE_IDS }
