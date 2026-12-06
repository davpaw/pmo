/**
 * A host view is a destination that belongs to no role: it has no routes, grants or assistant, and opening it
 * changes no role's grants. Shape: { id, label, view(state, meta), part?, audience?, stateLabel? } where `stateLabel` is optional text the shell shows with the view's entry and in the header, and `part` (definePart) owns the
 * view's state, actions, bindings and drawers, and `audience` lists the platform roles that may open it when the host
 * runs against the platform API. Ids are shared with the hash (#/<id>), so they may not be role ids.
 */
export const checkHostViews = (hostViews, roleIds) => {
  const seen = new Set()
  for (const view of hostViews) {
    if (!view?.id || typeof view.view !== 'function' || !view.label) throw new Error('A host view needs an id, a label and a view')
    if (seen.has(view.id)) throw new Error(`Two host views share the id ${view.id}`)
    if (roleIds.includes(view.id)) throw new Error(`Host view ${view.id} has the id of a role`)
    if (view.part?.role) throw new Error(`Host view ${view.id} may not own a role`)
    seen.add(view.id)
  }
  return hostViews
}
