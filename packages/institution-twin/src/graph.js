import { entityKey, validateEntityRef, validateRelation } from './entities.js'

const clone = (value) => JSON.parse(JSON.stringify(value))

/**
 * A small typed graph of entities and relationships. Nothing outside the twin
 * mutates one: it is rebuilt from a seed and the event log every time.
 */
export const createGraph = () => {
  const entities = new Map()
  const edges = new Map()
  const out = new Map()
  const into = new Map()

  const view = (entity) => (entity ? { type: entity.type, id: entity.id, attributes: clone(entity.attributes) } : null)
  const add = (index, key, other) => {
    if (!index.has(key)) index.set(key, new Map())
    index.get(key).set(other.relation, [...(index.get(key).get(other.relation) || []), other.key])
  }

  return {
    /** Create an entity, or merge attributes into an existing one. */
    upsertEntity({ type, id, attributes = {} }) {
      const errors = validateEntityRef({ type, id })
      if (errors.length) throw new Error(`Entity rejected: ${errors.join('; ')}`)
      const key = entityKey({ type, id })
      const current = entities.get(key)
      entities.set(key, { type, id: String(id), attributes: { ...(current?.attributes || {}), ...clone(attributes) } })
    },
    has: (ref) => entities.has(entityKey(ref)),
    get: (ref) => view(entities.get(entityKey(ref))),
    entities: (type) => [...entities.values()].filter((entity) => !type || entity.type === type).map(view),
    /** Join two existing entities. The relation and both endpoint types must be allowed. */
    link(from, relation, to) {
      const errors = validateRelation(from, relation, to)
      if (errors.length) throw new Error(`Relation rejected: ${errors.join('; ')}`)
      const fromKey = entityKey(from)
      const toKey = entityKey(to)
      if (!entities.has(fromKey) || !entities.has(toKey)) throw new Error(`Relation rejected: ${fromKey} and ${toKey} must both exist`)
      const edgeKey = `${fromKey}|${relation}|${toKey}`
      if (edges.has(edgeKey)) return
      edges.set(edgeKey, true)
      add(out, fromKey, { relation, key: toKey })
      add(into, toKey, { relation, key: fromKey })
    },
    /** Entities joined to `ref` by `relation`, following the edge forward (`out`) or backward (`in`). */
    related(ref, relation, { direction = 'out' } = {}) {
      const index = direction === 'in' ? into : out
      return (index.get(entityKey(ref))?.get(relation) || []).map((key) => view(entities.get(key)))
    },
  }
}
