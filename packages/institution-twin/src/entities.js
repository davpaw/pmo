/**
 * The institution's entity and relationship model.
 *
 * This is the vocabulary the twin speaks: what kinds of things exist and which
 * relationships are allowed between them. It is deliberately small. A relation
 * that is not listed here cannot be created, so agents and projections cannot
 * invent connections the institution has not agreed to.
 */
export const ENTITY_TYPES = Object.freeze([
  'student', 'program', 'requirement', 'course', 'section',
  'faculty', 'room', 'aid_award', 'account', 'credential', 'outcome',
])

/** relation name -> the entity types it may join, from -> to. */
export const RELATIONS = Object.freeze({
  pursues: { from: ['student'], to: ['program'] },
  requires: { from: ['program'], to: ['requirement'] },
  satisfied_by: { from: ['requirement'], to: ['course'] },
  offered_as: { from: ['course'], to: ['section'] },
  taught_by: { from: ['section'], to: ['faculty'] },
  meets_in: { from: ['section'], to: ['room'] },
  enrolled_in: { from: ['student'], to: ['section'] },
  holds_award: { from: ['student'], to: ['aid_award'] },
  owns_account: { from: ['student'], to: ['account'] },
  awards: { from: ['program'], to: ['credential'] },
  earns: { from: ['student'], to: ['credential'] },
  achieves: { from: ['student'], to: ['outcome'] },
})

const text = (value) => String(value ?? '').trim()

export const entityKey = (ref) => `${ref.type}:${ref.id}`

export const validateEntityRef = (ref = {}) => {
  const errors = []
  if (!ENTITY_TYPES.includes(ref.type)) errors.push(`unknown entity type "${text(ref.type)}"`)
  if (!text(ref.id)) errors.push('entity id is required')
  return errors
}

export const validateRelation = (from, relation, to) => {
  const errors = [...validateEntityRef(from), ...validateEntityRef(to)]
  const definition = RELATIONS[relation]
  if (!definition) {
    errors.push(`unknown relation "${text(relation)}"`)
  } else {
    if (ENTITY_TYPES.includes(from?.type) && !definition.from.includes(from.type)) errors.push(`${relation} cannot start at a ${from.type}`)
    if (ENTITY_TYPES.includes(to?.type) && !definition.to.includes(to.type)) errors.push(`${relation} cannot end at a ${to.type}`)
  }
  return errors
}
