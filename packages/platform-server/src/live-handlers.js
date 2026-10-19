/**
 * Wraps a set of read handlers so they are built from the published data, rebuilt when it changes.
 * `getImports` is called per request because the platform API that owns the store is created after the handlers.
 * `build(null)` gives the handlers before anything is published; it fixes which handlers exist and who may call them.
 */
export const liveReadHandlers = ({ getImports, entities, build }) => {
  const template = build(null)
  let held = { version: null, handlers: null }
  const current = () => {
    const imports = getImports?.()
    const version = imports ? imports.datasetVersion(...entities) : 'none'
    if (version !== held.version) held = { version, handlers: build(imports) }
    return held.handlers
  }
  return Object.freeze(Object.fromEntries(Object.keys(template).map((name) => {
    const entry = template[name]
    const run = (context) => {
      const target = current()[name]
      return (typeof target === 'function' ? target : target.run)(context)
    }
    return [name, typeof entry === 'function' ? run : { ...entry, run }]
  })))
}
