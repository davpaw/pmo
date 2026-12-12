import { artifactsMayReachModel } from '../../../src/contracts/review-workspace.js'
import { assistCase } from './assistant.js'
import { artifactModel, caseModel, scoresFromForm } from './model.js'

/**
 * What a person does in the review screens, as one function a host calls (step 8.75.2). Every action goes through the review
 * workspace, which decides and logs; this file only reads the form, calls the workspace as the host's viewer and returns the
 * screen state to show next. The viewer is the host's, never anything from the page. A refusal keeps what the person typed
 * (`draft`) and carries the domain's code (`error`), which the view turns into words. Nothing here reads the DOM or the clock.
 */
const BLANK = Object.freeze({})
/** The selector the kernel moves focus to after an action: the opened artifact, the refusal, or the first score error. */
export const REVIEW_FOCUS = '[data-artifact-content], [data-review-error], [id^="score-error-"]'

const failed = (code, draft = {}) => ({ ui: { error: code, draft } })

/** The form's own named fields as plain strings; the page never supplies a person or a case. */
export const valuesOfForm = (form) => {
  const values = {}
  for (const element of form?.elements ?? []) {
    if (!element.name || element.type === 'submit' || element.type === 'button') continue
    if (element.type === 'radio' && !element.checked) continue
    values[element.name] = String(element.value ?? '')
  }
  return values
}

/**
 * Run one action. `review` is the host's { workspace, viewerId, docketIds, docketId, caseId, people }. The result is
 * { patch } to merge into it (docketId, caseId and the screen state `ui`), or a refusal as the same shape with `ui.error`.
 */
export const runReviewAction = (review, action, input = {}) => {
  const { workspace, viewerId } = review ?? {}
  if (!workspace || !viewerId) return failed('NOT_FOUND')
  const caseId = input.case || review.caseId
  switch (action) {
    case 'open-docket':
      return workspace.getDocket(input.docket) ? { patch: { docketId: input.docket, caseId: null, ui: BLANK } } : failed('NOT_FOUND')
    case 'open-case':
      return workspace.getCase(input.case) ? { patch: { caseId: input.case, ui: BLANK } } : failed('NOT_FOUND')
    case 'back':
      return { patch: review.caseId ? { caseId: null, ui: BLANK, assistant: null } : review.docketId ? { docketId: null, ui: BLANK } : { rollup: null, ui: BLANK } }
    case 'open-rollup':
      return review.authorities?.length ? { patch: { rollup: { path: [], docketId: null }, docketId: null, caseId: null, ui: BLANK } } : failed('NO_SCOPE')
    case 'rollup-go':
    case 'rollup-docket': {
      let path
      try { path = JSON.parse(input.path ?? '[]') } catch { return failed('PATH_INVALID') }
      if (!Array.isArray(path)) return failed('PATH_INVALID')
      return { patch: { rollup: { path, docketId: action === 'rollup-docket' ? input.docket : null }, ui: BLANK } }
    }
    case 'rollup-close':
      return { patch: { rollup: null, ui: BLANK } }
    case 'open-artifact': {
      const opened = artifactModel(workspace, caseId, input.artifact, viewerId)
      return { patch: { ui: opened.ok ? { opened: { id: opened.id, label: opened.label, content: opened.content } } : { opened: { refused: true, id: input.artifact }, error: opened.code } } }
    }
    case 'score': {
      const model = caseModel(workspace, caseId, viewerId, { people: review.people })
      if (!model) return failed('NOT_FOUND', input.values)
      const checked = scoresFromForm(model.score.criteria, input.values)
      if (!checked.ok) return { patch: { ui: { draft: input.values, errors: checked.errors } } }
      const result = workspace.submitScore(caseId, { reviewerId: viewerId, scores: checked.scores, comment: input.values?.comment ?? '' })
      return result.ok ? { patch: { ui: BLANK } } : failed(result.code, input.values)
    }
    case 'post': {
      const result = workspace.post(caseId, { authorId: viewerId, text: input.values?.text ?? '' })
      return result.ok ? { patch: { ui: BLANK } } : failed(result.code, input.values)
    }
    case 'vote': {
      const result = workspace.castVote(caseId, { voterId: viewerId, vote: input.values?.vote ?? '' })
      return result.ok ? { patch: { ui: BLANK } } : failed(result.code, input.values)
    }
    case 'decide': {
      const result = workspace.decide(caseId, { actorId: viewerId, outcome: input.values?.outcome ?? '', reason: input.values?.reason ?? '' })
      return result.ok ? { patch: { ui: BLANK } } : failed(result.code, input.values)
    }
    case 'advance': {
      const result = workspace.advance(caseId, input.to, { actorId: viewerId, chairOverride: input.override === 'true' })
      return result.ok ? { patch: { ui: BLANK } } : failed(result.code)
    }
    case 'assistant-ask': {
      const docket = caseId ? workspace.getDocket(workspace.getCase(caseId)?.docketId) : null
      if (!docket) return failed('NOT_FOUND')
      // Asked only when the person acts; the answer arrives as a promise the store method resolves into `assistant`.
      return {
        patch: { assistant: null },
        later: assistCase({ workspace, caseId, viewerId, criteria: docket.rubric.criteria, expected: review.expected ?? [], ask: review.ask, audit: review.audit, allowRestricted: artifactsMayReachModel(docket) }),
      }
    }
    default:
      return failed('NOT_FOUND')
  }
}

/** The store method a host exposes: it runs the action against `state.committeeReview` and keeps the result there. */
export const reviewActions = (ctx) => ({
  /** The host hands over the workspace and the viewer; the person's screen state starts blank. */
  setCommitteeReview({ workspace, viewerId, docketIds = [], people = {}, authorities = [], expected = [], ask, audit, read = null } = {}) {
    if (!workspace || !viewerId) return { ok: false, code: 'NOT_FOUND' }
    ctx.set({ committeeReview: { workspace, viewerId, docketIds, people, authorities, expected, ask, audit, read, docketId: null, caseId: null, rollup: null, assistant: null, ui: {} } })
    return { ok: true }
  },
  /** The host says how the platform read is going: { status: 'loading' | 'refused' | 'expired' | 'ready' }. Anything but ready hides the content. */
  setReviewRead(read) {
    const review = ctx.get().committeeReview
    if (!review) return { ok: false, code: 'NOT_FOUND' }
    ctx.set({ committeeReview: { ...review, read: read ?? null } })
    return { ok: true }
  },
  reviewAct(action, input) {
    const review = ctx.get().committeeReview
    const result = runReviewAction(review, action, input)
    const patch = result.patch ?? { ui: result.ui }
    if (review) ctx.set({ committeeReview: { ...review, ...patch } })
    if (result.later) {
      // The assistant answers later; the answer lands on the same case only, and a person who moved on is not interrupted.
      const asked = review.caseId
      result.later.then((answer) => {
        const now = ctx.get().committeeReview
        if (now && now.caseId === asked) ctx.set({ committeeReview: { ...now, assistant: answer } })
      })
    }
    return { ok: !patch.ui?.error }
  },
})

const CLICKS = { 'review-open-rollup': 'open-rollup', 'review-rollup-go': 'rollup-go', 'review-rollup-docket': 'rollup-docket', 'review-rollup-close': 'rollup-close', 'review-assistant-ask': 'assistant-ask', 'review-open-docket': 'open-docket', 'review-open-case': 'open-case', 'review-back': 'back', 'review-open-artifact': 'open-artifact', 'review-advance': 'advance' }
const SUBMITS = { 'review-score': 'score', 'review-post': 'post', 'review-vote': 'vote', 'review-decision': 'decide' }

/** Click and submit bindings for the kernel; the dataset names a case or artifact but never a person. */
export const reviewBindings = {
  click: Object.fromEntries(Object.entries(CLICKS).map(([name, action]) => [name, (store, el, ui) => {
    ui?.focusAfter?.(REVIEW_FOCUS)
    store.reviewAct(action, { ...el.dataset })
  }])),
  submit: Object.fromEntries(Object.entries(SUBMITS).map(([name, action]) => [name, (store, form, event, ui) => {
    ui?.focusAfter?.(REVIEW_FOCUS)
    store.reviewAct(action, { case: form.dataset.case, values: valuesOfForm(form) })
  }])),
}

/**
 * The part a host requires to get the review actions: its state slot, the store methods and the click and submit bindings.
 * One part for every host, so a screen that composes several of them declares the state and the bindings once. It has the
 * shape the kernel's definePart makes, and this package does not import a role or the kernel.
 */
export const reviewPart = Object.freeze({
  id: 'review', requires: [], errors: {},
  state: () => ({ committeeReview: null }),
  actions: reviewActions,
  bindings: reviewBindings,
})
