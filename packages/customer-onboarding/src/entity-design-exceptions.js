/**
 * Existing entities that cannot meet the entity design standard yet (step 3.9.5), by entity id:
 *   { reason: 'why, and the step that fixes it', fingerprint: fingerprintEntity(template, descriptor) }
 * An exception holds only while the entity is unchanged; any change to its template or design voids it. All 22
 * onboarding entities meet the standard (step 3.9.3), so this list is empty and should stay empty.
 */
export const ENTITY_DESIGN_EXCEPTIONS = Object.freeze({})
