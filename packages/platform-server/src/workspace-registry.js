import { createEvent } from '../../../src/contracts/event.js'
import { PROTECTED_WORKSPACES } from './access-scope.js'
import { CROSS_SUBJECT_ROLES, PLATFORM_ROLES, WORKSPACE_ACCESS_BY_ROLE } from './auth.js'

/**
 * Which workspaces keep their events private, and how a service says which workspace an event belongs to (step 3.3.3).
 *
 * The built-in private workspaces are in access-scope.js. An institution can mark another existing workspace private
 * and name the roles that read it; that is data, not code. The additions are held in the audit ledger and nowhere else:
 * each is an entry, and the registry is rebuilt from the entries when the server starts, so what the institution decided
 * and when is the record. Only additions are possible. A workspace cannot be made public again, and a built-in one cannot
 * be given other readers, because either would reopen records that were closed.
 *
 * A workspace nobody knows is treated as every private workspace at once (event-read-access.js), so a mistyped or
 * invented name closes an event rather than opening it.
 *
 * Declaration. A service reporting an event about a student or person names the workspace in
 * `workspace` (or the older `payload.workspaceId`), validated against the known workspaces. The requirement is on by
 * default: an event about a person with no declaration is refused with a message that names the field. An administrator can
 * set it off to let a service that has not been changed keep reporting; while it is off such an event is accepted, treated
 * as unprotected, and counted (`undeclaredEvents`). Each change, and the first explicit decision, is an entry in the ledger.
 */

export const PRIVATE_WORKSPACE_ADDED = 'platform.private_workspace_added'
export const WORKSPACE_DECLARATION_SET = 'platform.event_workspace_declaration_set'

/** Every workspace the platform knows: those roles reach, and the built-in private ones. */
export const KNOWN_WORKSPACE_IDS = Object.freeze([...new Set([...Object.values(WORKSPACE_ACCESS_BY_ROLE).flat(), ...Object.keys(PROTECTED_WORKSPACES)])])

const MAX_ROLES = 20

/**
 * The reasons a workspace and its roles cannot be marked private, or null. One check for a new addition and for a ledger
 * entry read back at start, so an entry the platform would not have written is not honoured either.
 */
const problemWith = (workspaceId, roles) => {
  if (typeof workspaceId !== 'string' || !KNOWN_WORKSPACE_IDS.includes(workspaceId)) return { code: 'WORKSPACE_UNKNOWN', message: 'workspaceId must name a workspace the platform knows.', field: 'workspaceId' }
  if (Object.hasOwn(PROTECTED_WORKSPACES, workspaceId)) return { code: 'WORKSPACE_ALREADY_PRIVATE', message: 'That workspace is already private. A private workspace is never given other readers or made public here.', field: 'workspaceId', status: 409 }
  // Each reader must already work in that workspace, and the administrator is never a reader of a private workspace by being named.
  if (!Array.isArray(roles) || !roles.length || roles.length > MAX_ROLES
    || roles.some((role) => typeof role !== 'string' || role === PLATFORM_ROLES.ADMIN || !CROSS_SUBJECT_ROLES.includes(role) || !WORKSPACE_ACCESS_BY_ROLE[role]?.includes(workspaceId))) {
    return { code: 'WORKSPACE_ROLES_INVALID', message: `roles must name between 1 and ${MAX_ROLES} staff roles that already work in that workspace and may read other people's records; the administrator cannot be named.`, field: 'roles' }
  }
  return null
}

export class WorkspaceError extends Error {
  constructor(message, code = 'WORKSPACE_INVALID', status = 400, details = undefined) {
    super(message)
    this.name = 'WorkspaceError'
    this.code = code
    this.status = status
    this.details = details
  }
}

/**
 * @param {{ audit?: { entries(): object[], append(entry: object): object } | null, now?: () => string }} options
 *   `audit` is the ledger: it supplies the additions made before and records the ones made now.
 */
export const createWorkspaceRegistry = ({ audit = null, now = () => new Date().toISOString() } = {}) => {
  const known = new Set(KNOWN_WORKSPACE_IDS)
  const added = new Map()
  let required = true
  let decided = false

  for (const entry of audit?.entries?.() ?? []) {
    const event = entry?.event
    if (event?.type === PRIVATE_WORKSPACE_ADDED) {
      const { privateWorkspace, roles } = event.payload || {}
      // The first entry for a workspace stands, as the live path refuses a second; an entry that would not have been written is skipped.
      if (!added.has(privateWorkspace) && !problemWith(privateWorkspace, roles)) {
        added.set(privateWorkspace, { roles: Object.freeze([...new Set(roles)]), addedAt: event.at, addedBy: event.actor?.id ?? null })
      }
    } else if (event?.type === WORKSPACE_DECLARATION_SET) {
      required = event.payload?.required === true
      decided = true
    }
  }

  const viewersOf = (workspaceId) => (Object.hasOwn(PROTECTED_WORKSPACES, workspaceId) ? PROTECTED_WORKSPACES[workspaceId] : added.get(workspaceId)?.roles ?? null)
  const isKnown = (workspaceId) => typeof workspaceId === 'string' && known.has(workspaceId)
  const privateIds = () => [...Object.keys(PROTECTED_WORKSPACES), ...added.keys()]
  const record = (type, actor, entityRefs, payload) => audit?.append({
    event: createEvent({ type, entityRefs, actor: { kind: 'person', id: actor.subject ?? actor.id }, at: now(), payload }),
  })

  return {
    viewersOf,
    isKnown,
    /** The ids of every private workspace, built-in and added. */
    privateIds,
    declarationRequired: () => required,

    /** What an administrator or auditor may see: the built-in list, each addition with who made it and when, and whether a declaration is required. */
    describe: () => ({
      builtIn: Object.entries(PROTECTED_WORKSPACES).map(([workspaceId, roles]) => ({ workspaceId, roles: [...roles] })),
      added: [...added].map(([workspaceId, item]) => ({ workspaceId, roles: [...item.roles], addedAt: item.addedAt, addedBy: item.addedBy })),
      declarationRequired: required,
      declarationDecided: decided,
    }),

    /**
     * Mark an existing workspace private to these roles.
     * @throws {WorkspaceError}
     */
    addPrivate({ actor, workspaceId, roles } = {}) {
      if (!actor?.id) throw new WorkspaceError('A workspace is marked private by a signed-in person.')
      if (added.has(workspaceId)) throw new WorkspaceError('That workspace is already private. A private workspace is never given other readers or made public here.', 'WORKSPACE_ALREADY_PRIVATE', 409, { field: 'workspaceId' })
      const problem = problemWith(workspaceId, roles)
      if (problem) throw new WorkspaceError(problem.message, problem.code, problem.status ?? 400, { field: problem.field })
      const readers = Object.freeze([...new Set(roles)])
      record(PRIVATE_WORKSPACE_ADDED, actor, [{ type: 'workspace', id: workspaceId }], { privateWorkspace: workspaceId, roles: readers })
      const item = { roles: readers, addedAt: now(), addedBy: actor.subject ?? actor.id }
      added.set(workspaceId, item)
      return { workspaceId, roles: [...readers], addedAt: item.addedAt, addedBy: item.addedBy }
    },

    /** Turn the declaration requirement on or off. The first decision, and every change, is recorded in the ledger. */
    setDeclarationRequired({ actor, required: value } = {}) {
      if (!actor?.id) throw new WorkspaceError('The requirement is changed by a signed-in person.')
      if (typeof value !== 'boolean') throw new WorkspaceError('required must be true or false.', 'WORKSPACE_INVALID', 400, { field: 'required' })
      if (value !== required || !decided) record(WORKSPACE_DECLARATION_SET, actor, [{ type: 'platform', id: 'event-workspace' }], { required: value })
      required = value
      decided = true
      return required
    },

    /**
     * Check the workspace a service declares for an event it is reporting.
     * @param {{ workspace?: unknown, payload?: object, aboutSomeone: boolean }} input
     * @returns {{ ok: true, payload: object, undeclared: boolean } | { ok: false, code: string, message: string, fields: string[] }}
     */
    declare({ workspace, payload, aboutSomeone }) {
      const body = payload && typeof payload === 'object' ? payload : {}
      const bad = (code, message, field) => ({ ok: false, code, message, fields: [field] })
      if (workspace !== undefined && !isKnown(workspace)) return bad('EVENT_WORKSPACE_UNKNOWN', 'workspace must name a workspace the platform knows.', 'workspace')
      if (body.workspaceId !== undefined && !isKnown(body.workspaceId)) return bad('EVENT_WORKSPACE_UNKNOWN', 'payload.workspaceId must name a workspace the platform knows.', 'payload.workspaceId')
      if (body.workspaceIds !== undefined && (!Array.isArray(body.workspaceIds) || body.workspaceIds.some((value) => !isKnown(value)))) {
        return bad('EVENT_WORKSPACE_UNKNOWN', 'payload.workspaceIds must be a list of workspaces the platform knows.', 'payload.workspaceIds')
      }
      if (workspace !== undefined && body.workspaceId !== undefined && body.workspaceId !== workspace) {
        return bad('EVENT_WORKSPACE_CONFLICT', 'workspace and payload.workspaceId name different workspaces.', 'workspace')
      }
      const declared = workspace !== undefined || body.workspaceId !== undefined || Boolean(body.workspaceIds?.length)
      if (!declared && aboutSomeone && required) {
        return bad('EVENT_WORKSPACE_REQUIRED', 'An event about a student or person must name the workspace it belongs to in the workspace field.', 'workspace')
      }
      return { ok: true, payload: workspace === undefined ? body : { ...body, workspaceId: workspace }, undeclared: !declared && aboutSomeone }
    },
  }
}
