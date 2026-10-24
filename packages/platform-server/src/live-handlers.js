import { notLoadedHandlers } from './demonstration-mode.js'

/**
 * Wraps a set of read handlers so they are built from the published data, rebuilt when it changes.
 * `getImports` is called per request because the platform API that owns the store is created after the handlers.
 * `build(null)` gives the handlers before anything is published; it fixes which handlers exist and who may call them.
 * With `demonstration` off, a module none of whose `loadedWhen` entities is published answers "not loaded" (and says so to the
 * work-unit report through `loaded()`), except the `always` units, which are the product's own; whatever the builder would have fallen back to; `build` also gets `{ demonstration }`.
 */
export const liveReadHandlers = ({ getImports, entities, build, demonstration = true, loadedWhen = null, always = [] }) => {
  if (!demonstration && !loadedWhen?.length) throw new TypeError('liveReadHandlers needs loadedWhen, the entities whose publication means this module is loaded, when demonstration data is off.')
  const template = build(null, { demonstration })
  const isLoaded = () => demonstration || loadedWhen.some((entity) => (getImports?.()?.datasetRows(entity).length ?? 0) > 0)
  // Units that answer from the product's own data (a policy) and not the college's are never "not loaded".
  const own = (name) => always.includes(name)
  const unloaded = { ...notLoadedHandlers(template, { loaded: isLoaded }), ...Object.fromEntries(always.filter((name) => template[name]).map((name) => [name, template[name]])) }
  let held = { version: null, handlers: null }
  const current = () => {
    if (!isLoaded()) return unloaded
    const imports = getImports?.()
    const version = imports ? imports.datasetVersion(...entities) : 'none'
    if (version !== held.version) held = { version, handlers: build(imports, { demonstration }) }
    return held.handlers
  }
  return Object.freeze(Object.fromEntries(Object.keys(template).map((name) => {
    const entry = template[name]
    const run = (context) => {
      const target = current()[name]
      return (typeof target === 'function' ? target : target.run)(context)
    }
    const loaded = () => own(name) || isLoaded()
    run.loaded = loaded
    return [name, typeof entry === 'function' ? run : { ...entry, run, loaded }]
  })))
}
