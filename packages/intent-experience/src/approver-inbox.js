import { buildInbox, buildProposalCard } from './inbox.js'

/**
 * The approver inbox, with its state either in this browser (the local desk) or on the platform server, where every
 * session of every approver reads the same queue. One shape for both so the screen does not care which it has:
 * `inbox(actor)` and `decide({ proposalId, action, actor, rationale })` both return promises.
 *
 * Server mode:
 *   - the queue and recent decisions come from `GET /v1/platform/inbox`, which the server filters to what is waiting on
 *     this person's role, so the browser holds no copy of anyone's queue;
 *   - a decision names the revision of the proposal the approver was looking at. If somebody else has decided or
 *     revised it since, the server answers 409 and nothing is applied: the result is `{ ok: false, conflict: true,
 *     card }` carrying the proposal as it is now, and the next `inbox()` call reloads the queue;
 *   - approve and reject only. Adjusting a plan and carrying it out still happen on the local desk; the card says so.
 *
 * Local mode (no platform address, or no token source): the desk is used as it always was.
 */
const SERVER_UNSUPPORTED = 'Not available against the platform server yet.'
const fail = (code, message, extra = {}) => ({ ok: false, code, message, ...extra })

const originOf = (baseUrl) => {
  try {
    const url = new URL(baseUrl)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('protocol')
    return url.origin
  } catch {
    throw new TypeError('The platform address must be a web address, for example https://platform.college.edu.')
  }
}

// A summary (what a caller who may not read the detail receives) is shaped like a proposal with nothing in it.
const asProposal = (item) => (Array.isArray(item.steps) ? item : {
  ...item,
  steps: (item.workUnitIds || []).map((workUnitId) => ({ workUnitId })),
  approvalTasks: [],
  intent: { subject: { id: item.subjectId } },
  rationale: '',
})

const open = (enabled, reason = '') => ({ enabled, reason: enabled ? '' : reason })

export const createApproverInbox = ({ desk = null, platform = null, now = () => new Date().toISOString() } = {}) => {
  const useServer = Boolean(platform?.baseUrl && typeof platform.getToken === 'function')
  if (!useServer) {
    if (!desk) throw new TypeError('createApproverInbox needs a desk when no platform address is configured.')
    return {
      mode: 'local',
      inbox: async (actor) => desk.inbox(actor),
      decide: async (request) => desk.decide(request),
    }
  }

  const origin = originOf(platform.baseUrl)
  const fetchImpl = platform.fetchImpl || globalThis.fetch
  // The revision each proposal had the last time this approver's inbox was loaded: what a decision is made against.
  const seen = new Map()

  const call = async (method, path, body) => {
    const token = platform.getToken()
    if (!token) return { ok: false, status: 401, payload: { error: { code: 'NO_TOKEN', message: 'Sign in to the platform to see your inbox.' } } }
    let response
    try {
      response = await fetchImpl(`${origin}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'omit',
      })
    } catch {
      return { ok: false, status: 0, payload: { error: { code: 'UNREACHABLE', message: 'The platform could not be reached.' } } }
    }
    return { ok: response.ok, status: response.status, payload: await response.json().catch(() => ({})) }
  }

  const cardOf = (proposal, actor) => buildProposalCard(asProposal(proposal), { actor, now: now() })

  return {
    mode: 'server',

    async inbox(actor) {
      const got = await call('GET', '/v1/platform/inbox')
      const queue = got.ok ? got.payload.queue || [] : []
      const recent = got.ok ? got.payload.recent || [] : []
      const byId = new Map([...queue, ...recent].map((item) => [item.id, asProposal(item)]))
      const view = buildInbox({
        proposals: {
          approvalQueue: () => queue.map((item) => ({ proposalId: item.id })),
          get: (id) => byId.get(id),
          list: () => recent.map(asProposal),
        },
        actor,
        now: now(),
        recentLimit: recent.length || 1,
      })
      // The server only lists what is waiting on this person, so the decision controls are theirs; what it cannot do yet says so.
      for (const card of view.items) Object.assign(card.controls, { approve: open(true), reject: open(true) })
      for (const card of [...view.items, ...view.recent]) Object.assign(card.controls, { modify: open(false, SERVER_UNSUPPORTED), run: open(false, SERVER_UNSUPPORTED) })
      seen.clear()
      for (const item of queue) if (item.revision) seen.set(item.id, item.revision)
      return { ...view, source: 'server', ...(got.ok ? {} : { error: { code: got.payload?.error?.code || 'ERROR', message: got.payload?.error?.message || 'The inbox could not be loaded.' } }) }
    },

    async decide({ proposalId, action, actor, rationale = '', baseRevision } = {}) {
      if (!['approve', 'reject', 'modify', 'run'].includes(action)) return fail('UNKNOWN_ACTION', `Unknown action ${action}.`)
      if (action === 'modify' || action === 'run') return fail('NOT_AVAILABLE_ON_SERVER', SERVER_UNSUPPORTED)
      if (!String(rationale).trim()) return fail('RATIONALE_REQUIRED', `Record a rationale to ${action}.`)
      const revision = baseRevision || seen.get(proposalId)
      if (!revision) return fail('REVISION_UNKNOWN', 'Open the inbox before deciding, so the decision is made on what you saw.')

      const got = await call('POST', `/v1/platform/proposals/${encodeURIComponent(proposalId)}/${action}`, { rationale: String(rationale), baseRevision: revision })
      if (got.ok) {
        seen.delete(proposalId)
        return { ok: true, action, proposal: got.payload.proposal, card: cardOf(got.payload.proposal, actor) }
      }
      const error = got.payload?.error || {}
      if (error.code === 'PROPOSAL_CHANGED') {
        return fail('PROPOSAL_CHANGED', 'This changed after you opened it. The inbox has been refreshed; review it again before deciding.', {
          conflict: true, status: 409, ...(error.details?.current ? { card: cardOf(error.details.current, actor) } : {}),
        })
      }
      return fail(error.code || 'ERROR', error.message || 'The decision could not be recorded.', { status: got.status })
    },
  }
}
