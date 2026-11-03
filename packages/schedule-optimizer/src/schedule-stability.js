/** Prior assignments are per offering: { slotId, roomId, instructorId }; pinned fixes all three.
 * changeCostWeight defaults to 1 when a prior exists. Zero preserves the legacy objective.
 * Costs are in option-score units and are independent of the normalized objective weights.
 */
export const DEFAULT_CHANGE_COSTS = Object.freeze({ time: 3, instructor: 2, room: 1 })
export const assignmentMatches = (prior, option) => !prior || (prior.slotId === option.slot.id && prior.roomId === option.room.id && prior.instructorId === option.instructor.id)
export const assignmentChangeCost = (offering, option, input) => {
  if (!offering.priorAssignment) return 0
  const prior = offering.priorAssignment
  const costs = { ...DEFAULT_CHANGE_COSTS, ...input.changeCosts }
  return Number(input.changeCostWeight ?? 1) * (
    (prior.slotId !== option.slot.id ? costs.time : 0)
    + (prior.instructorId !== option.instructor.id ? costs.instructor : 0)
    + (prior.roomId !== option.room.id ? costs.room : 0))
}
export const validateStabilityInput = (input) => {
  const errors = []
  for (const [key, value] of Object.entries({ changeCostWeight: input.changeCostWeight, ...input.changeCosts })) {
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) errors.push(`${key} must be a finite nonnegative number`)
  }
  for (const offering of input.offerings ?? []) {
    if (offering.pinned !== undefined && typeof offering.pinned !== 'boolean') errors.push(`${offering.id}: pinned must be boolean`)
    if (offering.pinned && !offering.priorAssignment) errors.push(`${offering.id}: a pin requires a priorAssignment`)
    if (offering.priorAssignment && ['slotId', 'roomId', 'instructorId'].some((key) => typeof offering.priorAssignment[key] !== 'string' || !offering.priorAssignment[key].trim())) errors.push(`${offering.id}: priorAssignment requires slotId, roomId and instructorId`)
  }
  return errors
}
