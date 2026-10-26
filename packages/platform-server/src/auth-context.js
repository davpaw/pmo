import { createHash } from 'node:crypto'

/** Authentication-only metadata: non-enumerable so it never enters an API actor, proposal or audit payload. */
export const AUTH_CONTEXT = Symbol('credential-context')
export const credentialHash = (kind, value) => createHash('sha256').update(`${kind}:${value}`).digest('hex')
export const withAuthContext = (actor, context) => Object.defineProperty(actor, AUTH_CONTEXT, { value: Object.freeze(context) })
export const safePersonId = (id) => String(id).includes('@') ? `principal-${credentialHash('person', id)}` : String(id)
