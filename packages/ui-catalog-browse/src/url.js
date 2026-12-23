import { browseFromParams, toSearchParams } from './query.js'
import { browseOf } from './model.js'

/**
 * Keeps the page address and the screen in step (step 8.83.4). The address holds only the query, the page cursor and the
 * course id, never a person, a degree audit or any context. The address is read once when the page opens (and again on
 * Back and Forward), and a new entry is added when the query, page or course changes so Back returns to what was there.
 *
 * `env` is { location, history, addEventListener, removeEventListener } (the window, or a stand-in in tests).
 */
export const connectBrowseUrl = (store, env = globalThis.window) => {
  if (!env?.location || !env?.history) return { stop() {} }
  const signature = (ui) => toSearchParams(ui).toString()
  let last = signature(browseOf(store.getState()))
  let restoring = false
  const apply = async (search) => {
    const ui = browseFromParams(search)
    restoring = true
    try {
      if (typeof store.browseRestore === 'function') store.browseRestore(ui)
      else { await store.ready; const saved = store.setViewState({ catalogBrowse: ui }); if (saved?.ok !== false) await store.load() }
    } finally { restoring = false }
    last = signature(browseOf(store.getState()))
  }
  const write = (state) => {
    if (restoring) return
    const params = signature(browseOf(state))
    if (params === last) return
    last = params
    // A development page may carry ?fixture=...; it is not part of the browse state, so it is kept as it was.
    const fixture = new URLSearchParams(env.location.search).get('fixture')
    const next = new URLSearchParams(params)
    if (fixture) next.set('fixture', fixture)
    const url = `${env.location.pathname}${next.toString() ? `?${next.toString()}` : ''}`
    env.history.pushState({ catalogBrowse: true }, '', url)
  }
  const onPop = () => { void apply(env.location.search) }
  if (env.location.search) void apply(env.location.search)
  const off = store.subscribe(write)
  env.addEventListener?.('popstate', onPop)
  return { stop() { off(); env.removeEventListener?.('popstate', onPop) } }
}
