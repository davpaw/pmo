/** Public deployment identity. It never selects a tenant or grants a role. */
export const INSTITUTION_IDENTITY_VERSION = 1
export const INSTITUTION_ENV = Object.freeze({ id: 'HIGHERED_INSTITUTION_ID', displayName: 'HIGHERED_INSTITUTION_NAME' })
export const validateInstitutionIdentity = identity => {
 const errors = []
 if (!identity || typeof identity !== 'object' || Array.isArray(identity)) return ['Institution identity must be an object.']
 if (typeof identity.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(identity.id)) errors.push('Institution id must be 1–80 lower-case letters, digits, dots, dashes or underscores, starting with a letter or digit.')
 if (typeof identity.displayName !== 'string' || !identity.displayName.trim() || identity.displayName !== identity.displayName.trim() || identity.displayName.length > 120 || /[\u0000-\u001f\u007f]/.test(identity.displayName)) errors.push('Institution display name must be 1–120 characters without surrounding whitespace or control characters.')
 return errors
}
export const institutionIdentity = input => {
 const identity = { id: typeof input?.id === 'string' ? input.id.trim() : input?.id ?? '', displayName: typeof input?.displayName === 'string' ? input.displayName.trim() : input?.displayName ?? '' }
 const errors = validateInstitutionIdentity(identity)
 return { identity: errors.length ? null : Object.freeze(identity), errors }
}
