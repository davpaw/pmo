import { WIZARD_MESSAGES, html, wizardActionType, wizardView } from '@highered/shared-ui'
import { proposalLocale, proposalMessages, proposalText as t } from './proposal-copy.js'
import {
  PROPOSAL_NAMESPACE, PROPOSAL_WIZARD_ACTIONS, PROPOSAL_WIZARD_ID, buildProposalWizard, fixedFieldOf, helpKeyOf, keptProposalWizard, nextProposalWizard, submitProposalWizard,
} from './proposal-wizard.js'

const slug = (value) => String(value).replace(/[^A-Za-z0-9_-]/g, '-')
const storedOf = (state) => state?.viewState?.lifecycleWizard ?? null
/** One form per record: the action and the record the form acts on. */
export const proposalKey = (action, resource) => `${action.id}:${action.record?.applicationId ?? action.record?.id ?? resource}`
const refusalText = (state, code) => {
  const messages = proposalMessages(state)
  return typeof messages[code] === 'string' && code !== 'refused' ? messages[code] : messages.refused.replace('{code}', String(code))
}

const wizardPage = (state, action, key, stored) => {
  const locale = proposalLocale(state), wizard = buildProposalWizard(state, action.id, stored), step = wizard.current()
  const messages = { ...WIZARD_MESSAGES[locale], ...(stored.errorKey ? { errRequired: t(state, stored.errorKey) } : {}) }
  const help = stored.help && step ? html`<p>${t(state, helpKeyOf(state, action.id, step.id))}</p>` : ''
  const fixed = fixedFieldOf(action.id)
  const reviewNote = wizard.isReview()
    ? html`${fixed ? html`<p>${t(state, 'record')}: <strong>${action.record?.applicationId ?? action.record?.id ?? ''}</strong></p>` : ''}<p role="note">${t(state, 'reviewNote')}</p>${stored.refusal ? html`<p role="alert" data-lifecycle-refusal="${stored.refusal}">${refusalText(state, stored.refusal)}</p>` : ''}`
    : ''
  return wizardView({ wizard, locale, messages, heading: action.title, error: stored.error, help, id: PROPOSAL_WIZARD_ID, headingLevel: 3, reviewNote })
}

/**
 * The proposal form of one action on one record, as a short card that starts the wizard, or the wizard itself once started. The
 * record's revision (and, for a hold or an application, its own reference) stay hidden values in the panel, as in the old form, and are
 * read from it when Submit is pressed, so they are always the ones the page last rendered.
 */
export const proposalPanel = ({ state, action, title, resource, context }) => {
  const key = proposalKey(action, resource), stored = keptProposalWizard(state, storedOf(state), key)
  const fixed = fixedFieldOf(action.id), titleId = `lifecycle-intro-${slug(key)}`
  const seed = action.subject && context ? context : {}
  return html`<section class="card" style="--space-5:var(--space-1);--space-3:var(--space-1)" data-lifecycle-wizard data-key="${key}" data-operation="${action.id}" aria-labelledby="${titleId}">
    <h3 id="${titleId}">${title}</h3>
    ${action.id === 'register' ? '' : html`<input type="hidden" name="expectedRevision" value="${action.record.revision}" />`}
    ${fixed ? html`<input type="hidden" name="${fixed}" value="${action.record.applicationId || action.record.id}" />` : ''}
    ${stored?.open
    ? html`<div data-lifecycle-wizard-open>${wizardPage(state, { ...action, title }, key, stored)}</div>`
    : html`<p>${t(state, 'intro')}</p>${stored ? html`<p class="muted" data-lifecycle-draft-kept>${t(state, 'kept')}</p>` : ''}<div class="row"><button type="button" class="btn btn--primary" data-action="lifecycle-wizard-start" data-subject="${seed.subject ?? ''}" data-access-reason="${seed.accessReason ?? ''}">${t(state, stored ? 'continue' : 'start')}</button></div>`}
  </section>`
}

const FOCUS_AFTER = ['start', 'next', 'back', 'skip', 'edit']
const codeOf = (response) => response?.body?.error?.code || response?.code || 'NOT_CONFIRMED'
/**
 * The click handler for the wizard's buttons. A button changes only the wizard's own view state; nothing is sent until Submit on Review,
 * and then through `send` (the same observed, once-only request the old form used). The wizard is cleared only when the server accepted it.
 */
export const proposalClick = ({ actions, send }) => async (store, el, ui) => {
  const root = el.closest?.('[data-lifecycle-wizard]')
  const operation = root?.dataset?.operation, key = root?.dataset?.key
  if (!root || !actions.includes(operation)) return { ok: false, code: 'NOT_AVAILABLE' }
  const state = store.getState()
  const type = el.dataset.action === 'lifecycle-wizard-start' ? 'start' : wizardActionType(el.dataset.action, PROPOSAL_NAMESPACE)
  const stored = storedOf(state), input = root.querySelector('[data-wizard-input]')
  const text = input ? { id: input.dataset.wizardInput, value: input.value } : undefined
  if (type === 'submit') {
    const hidden = Object.fromEntries([...root.querySelectorAll('input[type=hidden]')].map((field) => [field.name, field.value]))
    const submitted = submitProposalWizard(state, operation, key, stored, hidden)
    if (!submitted.ok) { store.setViewState({ lifecycleWizard: submitted.wizard }); return { ok: false, code: 'INVALID_INPUT' } }
    ui?.focusMain?.()
    const response = await send(store, operation, submitted.values)
    const accepted = response?.status >= 200 && response.status < 300
    const now = storedOf(store.getState())
    if (accepted) { if (now?.key === key) store.setViewState({ lifecycleWizard: null }) }
    else if (now?.key === key) store.setViewState({ lifecycleWizard: { ...now, open: true, step: 'review', refusal: codeOf(response) } })
    return response
  }
  if (FOCUS_AFTER.includes(type)) ui?.focusAfter?.(`#${PROPOSAL_WIZARD_ID}-title`)
  const initial = type === 'start' ? Object.fromEntries([['subject', el.dataset.subject], ['accessReason', el.dataset.accessReason]].filter(([, value]) => value)) : undefined
  return store.setViewState({ lifecycleWizard: nextProposalWizard(state, operation, key, stored, { type, value: el.dataset.value, id: el.dataset.id, text, initial }) })
}
export const proposalClicks = (handler) => Object.fromEntries(PROPOSAL_WIZARD_ACTIONS.map((action) => [action, handler]))
