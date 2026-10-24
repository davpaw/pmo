/**
 * Whether the server may answer from the demonstration dataset.
 *
 * Off unless `PLATFORM_DEMONSTRATION_DATA=true`, and refused in production (NODE_ENV) and whenever a database is set,
 * because both mean a real college's data is, or is about to be, here. With it off a module that has nothing published
 * says it is not loaded; it never answers with made-up records.
 */
const set = (value) => typeof value === 'string' && value.trim() !== ''

export const demonstrationMode = ({ env = process.env } = {}) => {
  const asked = String(env.PLATFORM_DEMONSTRATION_DATA ?? '').trim().toLowerCase() === 'true'
  const problems = []
  if (asked && env.NODE_ENV === 'production') problems.push('PLATFORM_DEMONSTRATION_DATA=true is refused when NODE_ENV is production: a real college must never be answered from demonstration data.')
  if (asked && set(env.HIGHERED_DATABASE_URL)) problems.push('PLATFORM_DEMONSTRATION_DATA=true is refused when HIGHERED_DATABASE_URL is set: a database means real data. Unset one of them.')
  return Object.freeze({ on: asked && !problems.length, asked, problems })
}

export const NOT_LOADED_MESSAGE = 'This is not loaded yet: the college has not published the data it needs.'

const stub = (loaded = () => false) => {
  const run = () => ({ found: false, notLoaded: true, message: NOT_LOADED_MESSAGE })
  run.loaded = loaded
  return run
}

/**
 * Handlers that answer "not loaded", with the same names and the same roles as the ones they stand in for.
 * `loaded` is what the work-unit report asks, so it can say which units are not loaded.
 */
export const notLoadedHandlers = (handlers, { loaded = () => false } = {}) => Object.freeze(Object.fromEntries(Object.entries(handlers).map(([id, entry]) => {
  const run = stub(loaded)
  return [id, typeof entry === 'function' ? run : Object.assign({ ...entry, run }, { loaded })]
})))
