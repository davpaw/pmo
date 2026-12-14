// Calls the composed Educator makes to the server, shared by its domain and its screens (step 8.81.11).
// One call with the same body is sent once while it is in flight; the last answer is kept per signed-in person so the
// screen can say what the server decided.
export const bodyOf = (read) => read?.data?.data ?? read?.data
export const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()

const held = new WeakMap(), outcomes = new WeakMap()
export const lastOutcome = (state) => outcomes.get(state.actor)

export const once = (store, path, body, method = 'POST') => {
  const actor = store.getState().actor, key = JSON.stringify([actor.id, method, path, body])
  let calls = held.get(store)
  if (!calls) { calls = new Map(); held.set(store, calls) }
  if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body, method)).then(async (response) => {
    if (store.getState().actor === actor) { outcomes.set(actor, response); await store.load() }
    calls.delete(key)
    return response
  }))
  return calls.get(key)
}
