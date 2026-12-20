import { createEvent } from '../../../src/contracts/event.js'

/**
 * Answering an ask type at once from its source (step 8.10.18).
 *
 * An ask is a question the college answers from a record or feed it names (for example What's for dinner). The answer comes from the
 * read work unit the type's source names (`dining.menu` is `highered.dining.menu`), through the same gateway, policy and role checks as
 * every read. It creates no request and keeps nothing about the student: the audit says that an ask was answered, which type and the
 * outcome, and names no person. The answer says which source it came from and when it was read. A feed the college has not connected,
 * a source with no service behind it, or a read that fails is said plainly and nothing is made up. A feed counts as connected when its setup reference names an environment variable that is set (or the launcher lists it in
 * `connectedFeeds`); the values are never read here and never sent to a browser.
 */
export const ASK_OUTCOMES = Object.freeze(['answered', 'nothing-found', 'not-connected', 'unavailable'])

const unitIdOf = (source) => (/^highered\./.test(source) ? source : `highered.${source}`)

/** Flattens what a read returned into labelled lines a student can read: no record shapes reach the screen. */
const factsOf = (data) => {
  if (Array.isArray(data?.menus)) return data.menus.map((menu) => ({ label: [menu.location, menu.meal].filter(Boolean).join(' · '), text: (menu.items ?? []).map((item) => item.name).filter(Boolean).join(', ') })).filter((fact) => fact.text)
  return []
}

export const createAskAnswers = ({ requestTypes, performRead, workUnits, connectedFeeds = [], env = {}, audit = null, now = () => new Date().toISOString() } = {}) => {
  if (!requestTypes || typeof performRead !== 'function') throw new TypeError('createAskAnswers needs the request types and a read.')
  const connected = (reference) => new Set(connectedFeeds).has(reference) || (typeof env[reference] === 'string' && env[reference].trim() !== '')
  const record = (type, outcome) => audit?.append({ event: createEvent({ type: 'ask.answered', entityRefs: [{ type: 'request-type', id: type.id }], actor: { kind: 'system', id: 'ask-answers' }, at: now(), payload: { source: type.source, outcome } }) })
  const shape = (type, outcome, extra = {}) => ({ typeId: type.id, source: { id: type.source, kind: type.feed ? 'feed' : 'record', ...(type.feed ? { reference: type.feed } : {}) }, outcome, readAt: outcome === 'answered' || outcome === 'nothing-found' ? now() : null, ...extra })

  return {
    /** The answer for one ask type, as { status, body }. Never throws for a source that is missing or failing. */
    async answer({ actor, channel, typeId, query = {} }) {
      const type = requestTypes.active().find((item) => item.id === typeId && item.kind === 'ask')
      if (!type) return { status: 404, body: { code: 'ASK_UNKNOWN', message: 'The college has no ask with that name.' } }
      const unit = workUnits.find((item) => item.id === unitIdOf(type.source) && item.effect === 'read')
      let result
      if (!unit || (type.feed && !connected(type.feed))) result = shape(type, 'not-connected')
      else {
        let response
        try { response = await performRead(unit, { actor, channel, query, body: {} }) } catch { response = null }
        if (response?.status === 403) return response
        if (response?.status === 501) result = shape(type, 'not-connected')
        else if (!response || response.status !== 200) result = shape(type, 'unavailable')
        else {
          const data = response.body?.data
          const facts = factsOf(data)
          result = data?.found === false || !facts.length ? shape(type, 'nothing-found', { message: typeof data?.message === 'string' ? data.message : '' }) : shape(type, 'answered', { facts, notice: typeof data?.notice === 'string' ? data.notice : '' })
        }
      }
      record(type, result.outcome)
      return { status: 200, body: { answer: result } }
    },
  }
}
