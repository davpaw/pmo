import { residencesOf } from './housing-model.js'
import { WIZARD_ACTIONS, canSkip, focusTitle, nextWizard, submitWizard, wizardEvent } from './housing-wizard.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { HOUSING_PURPOSE, MOBILE, WORDING_VERSION, checkHousing, checkSms, housingValues } from './acceptance-model.js'
import { emptyUi } from './acceptance-view.js'
import { FOCUS_STOPS } from './journey-model.js'

/**
 * The acceptance actions on the connected Home. Each one proposes a request to the platform (the same gate every other
 * request uses) and the student confirms it under "Your requests"; nothing here records anything itself. Drafts and
 * errors live in the host's view state, which holds no record data and is cleared with the session.
 */
export const OFFER_UNIT = 'highered.enrollment.offer'
export const HOUSING_UNIT = 'highered.housing.housing-request'
export const CATALOG_UNIT = 'highered.dining.plan-catalog'
const pathOf = (id) => GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.id === id).api.path
export const ACTION_PATHS = Object.freeze({
  acceptance: pathOf('highered.enrollment.acceptance'), housing: pathOf('highered.housing.housing-preference'), card: pathOf('highered.identity.first-card'),
  plan: pathOf('highered.dining.plan-choice'), task: pathOf('highered.enrollment.onboarding-task'), appointment: pathOf('highered.support.appointment'),
  academicPlan: pathOf('highered.academics.academic-plan'), payment: pathOf('highered.finances.payment'), paymentPlan: pathOf('highered.finances.payment-plan'), schedulePlan: pathOf('highered.registration.schedule-plan'),
})
const PHOTO_REF = /^[A-Za-z0-9][A-Za-z0-9:_./-]{2,199}$/

export const dataOf = (state, id) => { const held = state.resources?.[id]; return held?.status === 'loaded' || held?.data ? (held.data?.data ?? held.data) : null }
const uiOf = (store) => store.getState().viewState?.acceptanceUi ?? emptyUi()
const setUi = (store, patch) => store.setViewState({ acceptanceUi: { ...emptyUi(), ...patch } })

/** Why a request came back unaccepted, as a code the copy knows. */
const codeOf = (response) => response?.body?.error?.code ?? response?.code ?? 'other'
const sentOk = (response) => response?.status === 202

/** One proposal. Returns { ok, code }; the screen shows the result in the student's language. */
const send = async (store, path, payload, goal) => {
  const response = await store.change(path, { payload, goal })
  return sentOk(response) ? { ok: true } : { ok: false, code: codeOf(response) }
}
const conclude = (store, results, notice, extra = {}) => {
  const failed = results.find((result) => !result.ok)
  setUi(store, { ...extra, notice: failed ? { kind: 'refused', code: failed.code } : notice })
  return failed ? { ok: false, code: failed.code } : { ok: true }
}
const housingOnFile = (store) => dataOf(store.getState(), HOUSING_UNIT)?.found === true && dataOf(store.getState(), HOUSING_UNIT)?.status === 'requested'

export const connectedActions = {
  offerAsk(store, { decision, smsOn, smsNumber }) {
    if (!['accept', 'decline'].includes(decision)) return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
    const draft = { smsOn: smsOn === true, smsNumber: String(smsNumber ?? '').slice(0, 20) }
    const checked = decision === 'accept' ? checkSms({ on: draft.smsOn, number: draft.smsNumber }) : { ok: true }
    setUi(store, checked.ok ? { draft, confirm: decision } : { draft, errors: checked.errors })
    return checked.ok ? { ok: true } : { ok: false, code: checked.code }
  },
  offerBack(store) { setUi(store, { draft: uiOf(store).draft }); return { ok: true } },
  async offerConfirm(store) {
    const ui = uiOf(store), offer = dataOf(store.getState(), OFFER_UNIT)
    if (!ui.confirm || !offer?.found) return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
    const accept = ui.confirm === 'accept'
    const payload = { decision: ui.confirm, expectedRevision: offer.revision, ...(accept && ui.draft?.smsOn && MOBILE.test(ui.draft.smsNumber ?? '') ? { smsOptIn: { optIn: true, number: ui.draft.smsNumber, wordingVersion: WORDING_VERSION } } : {}) }
    const results = [await send(store, ACTION_PATHS.acceptance, payload, accept ? 'Accept my enrollment offer' : 'Decline my enrollment offer')]
    // Declining takes any saved housing request with it, as one step the student sees and confirms.
    const withdraws = !accept && results[0].ok && housingOnFile(store)
    if (withdraws) results.push(await send(store, ACTION_PATHS.housing, { withdraw: true }, 'Withdraw my housing request'))
    if (withdraws && results[0].ok && !results[1].ok) { setUi(store, { notice: { kind: 'partial' } }); return { ok: false, code: results[1].code } }
    return conclude(store, results, { kind: withdraws ? 'declineHousing' : 'sent' })
  },
  async saveHousing(store, form) {
    const values = housingValues(form), errors = checkHousing(values, residencesOf(store.getState()))
    if (Object.keys(errors).length) { setUi(store, { errors, housing: values, editHousing: true }); return { ok: false, code: 'PREFERENCE_INVALID' } }
    const payload = { purpose: HOUSING_PURPOSE, sleep: values.sleep, guests: values.guests, cleanliness: Number(values.cleanliness), smokes: values.smokes === 'yes', needsAccessibleRoom: values.needsAccessibleRoom, ...(values.needsAccessibleRoom ? { accessibleRoomConsent: values.accessibleRoomConsent === true } : {}), residenceRanks: values.ranks }
    return conclude(store, [await send(store, ACTION_PATHS.housing, payload, 'Save my housing preferences')], { kind: 'sent' })
  },
  // The Housing wizard: a button changes only the wizard's own view state; nothing is sent until Submit on Review.
  housingWizard(store, event) {
    const state = store.getState(), ui = uiOf(store)
    setUi(store, { ...ui, wizard: nextWizard(state, ui, event) })
    return { ok: true }
  },
  submitHousingWizard(store) {
    const state = store.getState(), ui = uiOf(store), submitted = submitWizard(state, ui)
    if (!submitted.ok) { setUi(store, { ...ui, wizard: submitted.wizard }); return { ok: false, code: 'PREFERENCE_INVALID' } }
    const { values } = submitted
    return connectedActions.saveHousing(store, { get: (name) => (name === 'needsAccessibleRoom' || name === 'accessibleRoomConsent' ? (values[name] ? 'on' : null) : name.startsWith('rank') ? values.ranks[Number(name.slice(4)) - 1] ?? null : values[name]) })
  },
  cancelHousingEdit(store) { setUi(store, {}); return { ok: true } },
  skipHousing(store) { setUi(store, { skipHousing: true }); return { ok: true } },
  editHousing(store) {
    const request = dataOf(store.getState(), HOUSING_UNIT)
    const housing = request?.found ? { sleep: request.sleep, guests: request.guests, cleanliness: request.cleanliness, smokes: request.smokes ? 'yes' : 'no', needsAccessibleRoom: request.needsAccessibleRoom, accessibleRoomConsent: false, ranks: request.residenceRanks ?? [] } : undefined
    setUi(store, { editHousing: true, housing })
    return { ok: true }
  },
  async requestId(store, photoRef) {
    const ref = String(photoRef ?? '').trim()
    if (!PHOTO_REF.test(ref) || /:\/\/|^data:/i.test(ref)) { setUi(store, { draft: { photoRef: ref.slice(0, 200) }, errors: { photo: 'photo' } }); return { ok: false, code: 'FIRST_CARD_INVALID' } }
    return conclude(store, [await send(store, ACTION_PATHS.card, { photoRef: ref }, 'Request my first student ID')], { kind: 'sent' })
  },
  async choosePlan(store, planId) {
    const payload = { planId: String(planId ?? ''), housingStatus: housingOnFile(store) ? 'housed' : 'unknown' }
    return conclude(store, [await send(store, ACTION_PATHS.plan, payload, 'Choose my meal plan')], { kind: 'sent' })
  },
  async finishTask(store, taskId) {
    if (!['housing', 'student-id', 'meal-plan'].includes(taskId)) return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
    // The platform fills in the owning office's own reference; nothing about the evidence comes from this screen.
    return conclude(store, [await send(store, ACTION_PATHS.task, { taskId }, 'Finish my onboarding task')], { kind: 'finish' })
  },
  async smsOff(store) {
    const offer = dataOf(store.getState(), OFFER_UNIT)
    if (!offer?.found) return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
    return conclude(store, [await send(store, ACTION_PATHS.task, { taskId: 'sms-stop', evidenceRef: 'sms-stop:student-request', expectedRevision: offer.revision }, 'Turn off text reminders')], { kind: 'sent' })
  },
}

/** The submit and click bindings the connected Home adds; the demo's own bindings are untouched. */
const smsOf = (form) => ({ smsOn: form.elements.smsOn?.checked === true, smsNumber: form.elements.smsNumber?.value ?? '' })
export const connectedBindings = {
  click: {
    'offer-ask': (store, el) => connectedActions.offerAsk(store, { decision: el.dataset.decision, ...smsOf(el.closest('form')) }),
    'offer-confirm': (store) => connectedActions.offerConfirm(store),
    'offer-back': (store) => connectedActions.offerBack(store),
    'journey-go': (store, el) => (FOCUS_STOPS.includes(el.dataset.stop) ? (setUi(store, { ...uiOf(store), focus: el.dataset.stop, confirm: null, errors: {} }), { ok: true }) : { ok: false, code: 'UNKNOWN_STOP' }),
    'housing-skip': (store) => connectedActions.skipHousing(store),
    ...Object.fromEntries(WIZARD_ACTIONS.map((action) => [action, (store, el, ui) => { const event = wizardEvent(el); focusTitle(ui, event); return connectedActions.housingWizard(store, event) }])),
    'housing-wz-later': (store, el) => (canSkip(el) ? connectedActions.skipHousing(store) : connectedActions.cancelHousingEdit(store)),
    'housing-wz-submit': (store, el, ui) => { ui?.focusMain?.(); return connectedActions.submitHousingWizard(store) },
    'housing-edit': (store) => connectedActions.editHousing(store),
    'sms-off': (store) => connectedActions.smsOff(store),
    'plan-choose': (store, el) => connectedActions.choosePlan(store, el.dataset.plan),
    'task-finish': (store, el) => connectedActions.finishTask(store, el.dataset.task),
  },
  submit: {
    'connected-id': (store, form) => connectedActions.requestId(store, new FormData(form).get('photoRef')),
  },
}
