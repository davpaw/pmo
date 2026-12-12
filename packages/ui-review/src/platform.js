import { CASE_STAGES, SCOPE_ATTRIBUTES, scopeChain } from '../../../src/contracts/review-workspace.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { SMALL_COUNT } from '@highered/review-workspace'
import { button, html, statusPill } from '@highered/shared-ui'
import { messagesFor, plainOf } from './copy.js'
import { countOf, scoresFromForm } from './model.js'
import { renderAssistant } from './assistant-view.js'
import { renderRollup, rollupModel } from './rollup.js'
import { CLICKS, REVIEW_FOCUS, SUBMITS, valuesOfForm } from './form.js'
import { renderCaseView, renderDocketList, renderReviewError } from './views.js'

/**
 * The platform port (step 4.8.17): the review screens in the connected shell. The workspace is on the server there, so nothing
 * here holds a record: the reads (dockets, roll-up, case, artifact, summary) come from the platform units, the actions go back
 * as proposals the server decides, as the signed-in session, and the answers are turned into the same plain data the screens
 * already take. What is typed (a draft) and the page of the review the person is on live in the host's view state, which holds
 * no record. A refusal is shown in words and keeps the draft. Hosts add the reads and paths with `reviewPlatform`.
 */
export const REVIEW_UNITS = Object.freeze({
  dockets: 'highered.review.dockets', rollup: 'highered.review.rollup', case: 'highered.review.case', artifact: 'highered.review.artifact', summary: 'highered.review.case-summary',
  score: 'highered.review.score-sheet', post: 'highered.review.discussion-post', vote: 'highered.review.vote', advance: 'highered.review.advance', decision: 'highered.review.decision',
})
const unitOf = (id) => GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.id === id)
export const REVIEW_PATHS = Object.freeze(Object.fromEntries(Object.entries(REVIEW_UNITS).map(([name, id]) => [name, unitOf(id).api.path])))
const READS = ['dockets', 'rollup', 'case', 'artifact', 'summary']
const PROPOSALS = ['score', 'post', 'vote', 'advance', 'decision']
// `quiet`: the kernel loads these reads but draws no card for them; the review section draws from them.
const resource = (name) => Object.freeze({ id: REVIEW_UNITS[name], label: unitOf(REVIEW_UNITS[name]).label, path: REVIEW_PATHS[name], quiet: true })
/** The reads a route loads for the review section; the artifact and the summary are asked for on the person's action. */
export const reviewResources = Object.freeze(['dockets', 'rollup', 'case'].map(resource))

const isReviewResource = (id) => Object.values(REVIEW_UNITS).includes(id)
export const reviewView = (state) => state?.viewState?.review ?? {}

/** The query a read needs from what the person is looking at. */
export const reviewReadPath = (item, state) => {
  const view = reviewView(state)
  if (item.id === REVIEW_UNITS.case && view.caseId) return `${item.path}?${new URLSearchParams({ caseId: view.caseId })}`
  if (item.id === REVIEW_UNITS.rollup && view.rollup) {
    const query = new URLSearchParams({ path: JSON.stringify(view.rollup.path ?? []) })
    if (view.rollup.docketId) query.set('docketId', view.rollup.docketId)
    return `${item.path}?${query}`
  }
  return item.path
}
/** The paths a review control may use: GET for the reads, POST for the five proposals, nothing else. */
export const reviewAllows = (path, method = 'GET') => {
  const base = String(path).split('?')[0]
  if (method === 'GET') return READS.some((name) => REVIEW_PATHS[name] === base)
  if (method === 'POST') return PROPOSALS.some((name) => REVIEW_PATHS[name] === base)
  return false
}
/**
 * A host's platform config with the review reads, the section and the allowed paths added on one route, keeping everything the host
 * had. The kernel draws the section (`sections`) after the route's other reads and leaves the review reads out of the generic cards.
 */
export const reviewPlatform = (platform, route) => {
  const domain = platform.domain ?? {}
  const own = platform.sections?.[route]
  return {
    ...platform,
    routes: { ...platform.routes, [route]: [...(platform.routes?.[route] ?? []), ...reviewResources] },
    sections: {
      ...platform.sections,
      [route]: {
        render: (state, meta) => html`${own?.render?.(state, meta) ?? ''}${renderPlatformReviewSection(state, state?.preferences ?? {})}`,
        ownsDetail: (state) => own?.ownsDetail?.(state) === true || reviewView(state).detail === true,
      },
    },
    domain: {
      ...domain, viewState: true,
      bindings: { ...domain.bindings, click: { ...domain.bindings?.click, ...platformReviewBindings.click }, submit: { ...domain.bindings?.submit, ...platformReviewBindings.submit } },
      allows: (path, method) => reviewAllows(path, method) || Boolean(domain.allows?.(path, method)),
      readPath: (item, state) => (isReviewResource(item.id) ? reviewReadPath(item, state) : domain.readPath?.(item, state)),
    },
  }
}

const bodyOf = (held) => (held?.data?.data ?? held?.data ?? null)
const statusOf = (held) => held?.status ?? 'loading'
/** How a read is going, as the section's read state: ready, loading, refused or expired. */
export const readStateOf = (held) => {
  const status = statusOf(held)
  if (['loaded', 'partial', 'no-result'].includes(status)) return 'ready'
  if (status === 'loading') return 'loading'
  if (status === 'session-expired') return 'expired'
  return 'refused'
}

const stageIndexOf = (stage) => CASE_STAGES.indexOf(stage)
/** One row per docket the person sits on, as the docket list takes it. */
export const platformDocketRows = (data) => (Array.isArray(data?.dockets) ? data.dockets : []).map((docket) => ({
  id: docket.id, title: docket.title, scope: scopeChain(docket.scope), limit: SMALL_COUNT,
  total: countOf(docket.total), stages: CASE_STAGES.map((stage) => ({ stage, ...countOf(docket.byStage?.[stage]) })),
}))

/** The case as the screens take it, from the platform read (its docket block carries the rubric, outcomes and quorum). */
export const platformCaseModel = (data, viewerId, { people = {} } = {}) => {
  if (!data?.found || !data.docket) return null
  const docket = data.docket, name = (id) => people[id] ?? id
  const eligible = data.eligible === true, stageIndex = stageIndexOf(data.stage)
  const panel = data.panel ?? [], self = panel.find((member) => member.personId === viewerId)
  const chair = eligible && data.role === 'chair'
  const counts = data.votes?.counts ?? {}
  const cast = Object.values(counts).reduce((sum, value) => sum + (Number.isInteger(value) ? value : 0), 0)
  const discussing = data.stage === 'discussion', next = CASE_STAGES[stageIndex + 1] ?? null
  return {
    id: data.id, docketId: data.docketId, docketTitle: docket.title, stage: data.stage, stageIndex,
    stages: CASE_STAGES.map((stage, index) => ({ stage, state: index < stageIndex ? 'done' : index === stageIndex ? 'current' : 'todo' })),
    subject: { type: data.subject?.type ?? '' },
    viewer: { id: viewerId, role: data.role ?? null, onPanel: true, eligible, recused: self?.recused === true, preparer: data.preparer === true, chair },
    panel: { members: panel.map((member) => ({ personId: member.personId, name: name(member.personId), role: member.role, recused: member.recused === true, preparer: false })) },
    quorum: { required: docket.quorum?.required ?? 0, cast, eligible: docket.quorum?.eligible ?? 0, met: cast >= (docket.quorum?.required ?? 0) },
    artifacts: (data.artifacts ?? []).map((artifact) => ({ id: artifact.id, label: artifact.label, canOpen: artifact.canOpen === true })),
    score: {
      canSubmit: eligible && data.stage === 'scoring',
      criteria: (docket.rubric?.criteria ?? []).map((criterion) => ({ id: criterion.id, label: criterion.label, weight: criterion.weight, min: criterion.scale.min, max: criterion.scale.max })),
      mine: data.myScoreSheet ? { scores: { ...data.myScoreSheet.scores }, comment: data.myScoreSheet.comment ?? '' } : null,
      revealed: stageIndex >= stageIndexOf('reveal'),
      others: (data.scoreSheets ?? []).map((sheet) => ({ reviewerId: sheet.reviewerId, name: name(sheet.reviewerId), scores: { ...sheet.scores }, comment: sheet.comment ?? '' })),
      hidden: data.hiddenScoreSheets ?? 0,
    },
    discussion: { open: discussing, canPost: eligible && discussing, posts: (data.discussion ?? []).map((post) => ({ id: post.id, authorId: post.authorId, name: name(post.authorId), text: post.text, at: post.at })) },
    votes: { outcomes: [...(docket.outcomes ?? [])], counts, cast, canVote: eligible && discussing && data.role !== 'advisory', mine: data.votes?.mine ?? null },
    decision: { recorded: data.decision ? { outcome: data.decision.outcome, reason: data.decision.reason, at: data.decision.at } : null, canDecide: chair && discussing, outcomes: [...(docket.outcomes ?? [])], suggested: null },
    advance: { chair, next: next && next !== 'decision' ? next : null },
  }
}

/** The roll-up the screen takes, from the unit's answer (a refusal reaches the screen as the domain's own code). */
export const platformRollup = (data) => {
  if (!data?.found) return rollupModel({ ok: false, code: data?.code })
  const { found, ...result } = data
  return rollupModel({ ok: true, ...result })
}

/** The assistant section's answer from the platform summary unit: the documents' summary, with no gap check (the server holds the docket's list). */
export const platformAssistantAnswer = (detail) => {
  if (!detail) return null
  const data = bodyOf(detail)
  if (detail.status === 'loaded' && data?.found && data.ok !== false) return { ok: true, label: 'assistant', gaps: [], unavailable: data.unavailable ?? 0, disagreement: null, summary: { ok: true, claims: data.claims ?? [], dropped: data.dropped ?? 0 } }
  const code = ['ASSISTANT_OFFLINE', 'MODEL_NOT_PERMITTED', 'ASSISTANT_FAILED', 'NOT_ELIGIBLE', 'NOT_ALLOWED', 'NOT_FOUND'].includes(detail.code ?? data?.code) ? (detail.code ?? data?.code) : 'ASSISTANT_OFFLINE'
  return { ok: true, label: 'assistant', gaps: [], unavailable: 0, disagreement: null, summary: { ok: false, code } }
}

/** The section drawn from the platform data in the host's state; nothing is drawn from content that is loading, refused or out of date. */
export const renderPlatformReviewSection = (state, preferences = {}) => {
  const resources = state?.resources ?? {}
  const view = reviewView(state)
  const states = [REVIEW_UNITS.dockets, ...(view.caseId ? [REVIEW_UNITS.case] : []), ...(view.rollup ? [REVIEW_UNITS.rollup] : [])].map((id) => readStateOf(resources[id]))
  const worst = ['expired', 'loading', 'refused'].find((value) => states.includes(value))
  const messages = messagesFor(preferences)
  const plain = (id) => plainOf(messages.message(id))
  if (worst) return html`<section data-committee-review data-review-read="${worst}" role="status">${statusPill({ label: plain(`read.${worst}`), tone: worst === 'loading' ? 'info' : 'warn' })}</section>`
  const notice = view.ui?.notice ? html`<p role="status" data-review-sent>${statusPill({ label: plain(`platform.${view.ui.notice}`), tone: 'ok' })}</p>` : ''
  const error = view.ui?.error ? renderReviewError(view.ui.error, preferences) : ''
  if (view.caseId) {
    const model = platformCaseModel(bodyOf(resources[REVIEW_UNITS.case]), state.actor?.id, {})
    if (!model) return html`<section data-committee-review>${renderReviewError('NOT_FOUND', preferences)}</section>`
    return html`<section data-committee-review>${notice}${renderCaseView(model, preferences, view.ui ?? {})}${renderAssistant(platformAssistantAnswer(view.assistant ? state.detail : null), preferences, { caseId: model.id })}</section>`
  }
  if (view.rollup) {
    return html`<section data-committee-review>${error}${renderRollup(platformRollup(bodyOf(resources[REVIEW_UNITS.rollup])), preferences)}${button({ label: plain('rollup.close'), data: { action: 'review-rollup-close' } })}</section>`
  }
  const rows = platformDocketRows(bodyOf(resources[REVIEW_UNITS.dockets]))
  const rollupOk = readStateOf(resources[REVIEW_UNITS.rollup]) === 'ready' && bodyOf(resources[REVIEW_UNITS.rollup])?.found === true
  return html`<section data-committee-review>${notice}${error}${rollupOk ? button({ label: plain('rollup.open'), data: { action: 'review-open-rollup' } }) : ''}${renderDocketList(rows, preferences)}</section>`
}

const codeOf = (response) => response?.body?.error?.code ?? response?.code ?? 'other'
const PROPOSAL_GOALS = { score: 'Submit my score sheet', post: 'Post in the review discussion', vote: 'Cast my vote', advance: 'Move the case to its next stage', decision: 'Propose the decision on this case' }
const setView = (store, patch) => store.setViewState({ review: { ...reviewView(store.getState()), ...patch } })

/**
 * One action in the connected shell. Moving about sets the view state and reads again; a score, post, vote, decision or stage
 * advance is a proposal with the case as the subject and the typed content as the payload (never a person: the server takes
 * the person from the session); an artifact and the summary are reads. A refusal keeps the draft.
 */
export const platformReviewAct = async (store, action, input = {}) => {
  const state = store.getState()
  const view = reviewView(state)
  const reload = async (patch) => { const set = setView(store, { detail: false, ...patch }); if (set?.ok === false) return { ok: false, code: set.code }; await store.load(); return { ok: true } }
  switch (action) {
    case 'open-docket': {
      const docket = (bodyOf(state.resources?.[REVIEW_UNITS.dockets])?.dockets ?? []).find((item) => item.id === input.docket)
      if (!docket) return reload({ ui: { error: 'NOT_FOUND' } })
      return reload({ rollup: { path: scopeChain(docket.scope).map(([, value]) => value), docketId: docket.id }, caseId: null, ui: {} })
    }
    case 'open-case': return reload({ caseId: input.case, ui: {}, assistant: false })
    case 'back': return reload(view.caseId ? { caseId: null, ui: {}, assistant: false } : { rollup: null, ui: {} })
    case 'open-rollup': return reload({ rollup: { path: [], docketId: null }, caseId: null, ui: {} })
    case 'rollup-go': case 'rollup-docket': {
      let path
      try { path = JSON.parse(input.path ?? '[]') } catch { return reload({ ui: { error: 'PATH_INVALID' } }) }
      if (!Array.isArray(path) || path.length > SCOPE_ATTRIBUTES.length) return reload({ ui: { error: 'PATH_INVALID' } })
      return reload({ rollup: { path, docketId: action === 'rollup-docket' ? input.docket : null }, ui: {} })
    }
    case 'rollup-close': return reload({ rollup: null, ui: {} })
    case 'open-artifact': {
      const query = new URLSearchParams({ caseId: input.case || view.caseId, artifactId: input.artifact })
      setView(store, { detail: true })
      await store.loadDetail(`${REVIEW_PATHS.artifact}?${query}`)
      const detail = store.getState().detail, data = bodyOf(detail)
      const opened = detail?.status === 'loaded' && data?.found ? { id: data.artifact.id, label: data.artifact.label, content: data.artifact.content } : { refused: true, id: input.artifact }
      return reload({ detail: true, ui: { opened, ...(opened.refused ? { error: detail?.code === 'NOT_FOUND' ? 'NOT_FOUND' : 'NOT_ALLOWED' } : {}) } })
    }
    case 'assistant-ask': {
      setView(store, { detail: true })
      await store.loadDetail(`${REVIEW_PATHS.summary}?${new URLSearchParams({ caseId: input.case || view.caseId })}`)
      return setView(store, { assistant: true, detail: true })
    }
    case 'score': case 'post': case 'vote': case 'decide': case 'advance': {
      const kind = action === 'decide' ? 'decision' : action
      const caseId = input.case || view.caseId, values = input.values ?? {}
      let payload
      if (kind === 'score') {
        const model = platformCaseModel(bodyOf(state.resources?.[REVIEW_UNITS.case]), state.actor?.id, {})
        const checked = scoresFromForm(model?.score.criteria ?? [], values)
        if (!checked.ok) return reload({ ui: { draft: values, errors: checked.errors } })
        payload = { caseId, scores: checked.scores, comment: values.comment ?? '' }
      } else if (kind === 'post') payload = { caseId, text: values.text ?? '' }
      else if (kind === 'vote') payload = { caseId, vote: values.vote ?? '' }
      else if (kind === 'decision') payload = { caseId, outcome: values.outcome ?? '', reason: values.reason ?? '' }
      else payload = { caseId, to: input.to, ...(input.override === 'true' ? { override: true } : {}) }
      const response = await store.change(REVIEW_PATHS[kind], { subject: caseId, accessReason: 'Committee review.', goal: PROPOSAL_GOALS[kind], payload })
      if (response?.status === 202) return reload({ ui: { notice: 'sent' } })
      return reload({ ui: { error: codeOf(response), draft: values } })
    }
    default: return { ok: false, code: 'NOT_FOUND' }
  }
}

/** The click and submit bindings of the connected shell: the same controls as the local ones, sent through the port. */
export const platformReviewBindings = Object.freeze({
  click: Object.fromEntries(Object.entries(CLICKS).map(([name, action]) => [name, (store, el, ui) => { ui?.focusAfter?.(REVIEW_FOCUS); return platformReviewAct(store, action, { ...el.dataset }) }])),
  submit: Object.fromEntries(Object.entries(SUBMITS).map(([name, action]) => [name, (store, form, _event, ui) => { ui?.focusAfter?.(REVIEW_FOCUS); return platformReviewAct(store, action, { case: form.dataset.case, values: valuesOfForm(form) }) }])),
})

/** The store method the bindings call (`store.reviewAct`), for a host whose store is the connected one. */
export const platformReviewActions = (store) => ({ reviewAct: (action, input) => platformReviewAct(store, action, input) })

