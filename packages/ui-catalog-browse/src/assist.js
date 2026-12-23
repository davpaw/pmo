import { ASSIST_KINDS, BROWSE_ASSIST_CONTRACT_ID, PATCH_FIELDS, assistQueryKey, validateAssistResponse } from '../../../src/contracts/catalog-browse.js'

/**
 * The assistant's part of the browse state (step 8.83.5): what was asked, the server's proposal or question, and the searches the
 * assistant changed (so one can be undone). Pure: the reducer only moves state, and never decides what a request means. The server
 * reads the sentence and returns a proposal (src/contracts/catalog-browse.js, highered.catalog.browse-assist.v1); the person applies it.
 *
 * Nothing here is kept longer than it is true. A proposal belongs to the search and the catalog release it was made for: if either
 * changed, applying it is refused and the person is told. A different release, role or student clears the proposal and the undo history.
 */
export const ASSIST_HISTORY_MAX = 10
export const ASSIST_TEXT_LIMIT = 500
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/
const COURSE_ID = /^[A-Za-z0-9]{1,40}$/

export const initialAssist = () => ({ seq: 0, status: 'idle', text: '', result: null, error: null, history: [] })

/** The search as the server wants it: only the patchable fields and the name shown beside a picked instructor, empty ones left out. */
export const serverQuery = (query = {}) => {
  const out = {}
  for (const field of [...PATCH_FIELDS, 'instructorName']) {
    const value = query[field]
    // The defaults say nothing; they are not sent.
    if ((field === 'timeMatch' && value === 'within') || (field === 'meetings' && value === 'any')) continue
    if (Array.isArray(value) ? value.length : value !== '' && value !== undefined && value !== null) out[field] = value
  }
  return out
}

/** One ask, in the contract's shape. The learner and the focused courses are the screen's choices; none is read from the sentence. */
export const assistBody = ({ ui, text, choice = null, releaseKey = '' }) => ({
  contract: BROWSE_ASSIST_CONTRACT_ID,
  text: String(text ?? '').slice(0, ASSIST_TEXT_LIMIT),
  query: serverQuery(ui.query),
  ...(releaseKey ? { releaseKey } : {}),
  ...(ID.test(ui.learnerId ?? '') ? { learnerId: ui.learnerId } : {}),
  ...(choice ? { choice: { kind: String(choice.kind), id: String(choice.id) } } : {}),
  ...(() => { const focus = [...new Set([ui.courseId, ...ui.compare.map((entry) => entry.courseId)].filter((id) => COURSE_ID.test(String(id))))].slice(0, 3); return focus.length ? { focus } : {} })(),
})

/** A response the screen can show, or the reason it cannot. A malformed answer is never shown in part. */
export const assistOutcome = (response) => {
  const body = response?.body
  if (response?.status === 200) {
    const problems = validateAssistResponse(body)
    return problems.length ? { error: { code: 'ASSIST_RESPONSE_INVALID' } } : { result: body }
  }
  const error = body?.error
  return { error: { code: typeof error?.code === 'string' ? error.code.slice(0, 40) : typeof response?.code === 'string' ? response.code.slice(0, 40) : 'ASSIST_UNAVAILABLE', ...(typeof error?.details?.reason === 'string' ? { reason: error.details.reason.slice(0, 60) } : {}), ...(typeof error?.details?.handoff === 'string' ? { handoff: error.details.handoff.slice(0, 30) } : {}) } }
}

const isPlan = (result) => result?.kind === 'proposal' || result?.kind === 'undo'

/** The assistant's next state, and the query change an apply or undo makes (`query`), or a notice saying why nothing changed. */
export const reduceAssist = (ui, action, clean) => {
  const a = ui.assist
  switch (action.type) {
    case 'assistAsk': {
      const text = String(action.text ?? '').replace(/\s+/g, ' ').trim().slice(0, ASSIST_TEXT_LIMIT)
      return text ? { ...ui, assist: { ...a, seq: a.seq + 1, status: 'asking', text, result: null, error: null }, notice: null } : ui
    }
    case 'assistResult': {
      if (action.seq !== a.seq || a.status !== 'asking') return ui
      const done = assistOutcome(action.response)
      return { ...ui, assist: { ...a, status: done.result ? 'ready' : 'error', result: done.result ?? null, error: done.error ?? null } }
    }
    case 'assistDismiss': return { ...ui, assist: { ...a, status: 'idle', result: null, error: null } }
    case 'assistApply': return a.result?.kind === 'undo' ? undo(ui, action, clean) : apply(ui, action, clean)
    case 'assistUndo': return undo(ui, action, clean)
    case 'learner': {
      const id = ID.test(String(action.id ?? '')) ? String(action.id) : ''
      return id === (ui.learnerId ?? '') ? ui : { ...ui, learnerId: id, assist: { ...initialAssist(), seq: a.seq + 1, text: '' } }
    }
    default: return ui
  }
}

const stale = (ui, id) => ({ ...ui, notice: { id }, assist: { ...ui.assist, status: 'idle', result: null, error: null } })

const apply = (ui, action, clean) => {
  const proposal = ui.assist.result
  if (proposal?.kind !== 'proposal' || !proposal.changes.length) return ui
  // Applied only to the search and the release it was made for.
  if (!action.releaseKey || proposal.scope.releaseKey !== action.releaseKey || proposal.scope.baseQuery !== assistQueryKey(ui.query)) return stale(ui, 'assist.stale')
  const { query, dropped } = clean({ ...proposal.query, period: ui.query.period, sort: proposal.query.sort || ui.query.sort })
  if (dropped.length) return stale(ui, 'assist.stale')
  const history = [...ui.assist.history, { query: ui.query, releaseKey: action.releaseKey }].slice(-ASSIST_HISTORY_MAX)
  return { ...ui, query, pages: [], draft: null, notice: { id: 'assist.applied', count: proposal.changes.length }, assist: { ...ui.assist, status: 'idle', result: null, error: null, history } }
}

const undo = (ui, action, clean) => {
  const last = ui.assist.history.at(-1)
  if (!last) return { ...ui, notice: { id: 'assist.undoNone' }, assist: { ...ui.assist, status: 'idle', result: null } }
  if (!action.releaseKey || last.releaseKey !== action.releaseKey) return { ...stale(ui, 'assist.undoStale'), assist: { ...ui.assist, status: 'idle', result: null, error: null, history: [] } }
  const { query } = clean(last.query)
  return { ...ui, query, pages: [], draft: null, notice: { id: 'assist.undone' }, assist: { ...ui.assist, status: 'idle', result: null, error: null, history: ui.assist.history.slice(0, -1) } }
}

/** A manual change to the search makes an unapplied proposal out of date; an answer or a question is still true and stays. */
export const dropPlan = (assist) => (isPlan(assist.result) ? { ...assist, status: 'idle', result: null } : assist)
/** Anything the release change makes untrue: the proposal, the undo history and any answer still being waited for. */
export const resetAssist = (assist) => ({ ...initialAssist(), seq: assist.seq + 1 })

export { ASSIST_KINDS }
