import { button, html, statusPill } from '@highered/shared-ui'
import { rollupFrom } from '@highered/review-workspace'
import { renderAssistant } from './assistant-view.js'
import { messagesFor, plainOf } from './copy.js'
import { renderRollup, rollupModel } from './rollup.js'
import { caseModel, docketListModel } from './model.js'
import { renderCaseView, renderDocketCases, renderDocketList, renderReviewError } from './views.js'

/**
 * The committee review section a host draws (4.8.6, 8.75.2): the docket list, one docket's cases, or one case, from the
 * host's `state.committeeReview` ({ workspace, viewerId, docketIds, docketId, caseId, people, ui }). With no workspace or
 * viewer nothing is drawn. What a person may see is the workspace's decision, taken through the models, never made here.
 */
const READ_TONE = { loading: 'info', refused: 'warn', expired: 'warn' }

export const renderReviewSection = (review, preferences = {}) => {
  if (!review?.workspace || !review.viewerId) return ''
  const { workspace, viewerId } = review
  const status = review.read?.status
  // A read that is not ready replaces the section: no docket, case, count or answer is drawn from what may be out of date or refused.
  if (status && status !== 'ready') {
    const label = plainOf(messagesFor(preferences).message(`read.${READ_TONE[status] ? status : 'refused'}`))
    return html`<section data-committee-review data-review-read="${status}" role="status">${statusPill({ label, tone: READ_TONE[status] ?? 'warn' })}</section>`
  }
  const plain = (id) => plainOf(messagesFor(preferences).message(id))
  if (review.rollup && !review.caseId) {
    const model = rollupModel(rollupFrom(workspace, { docketIds: review.docketIds ?? [], authorities: review.authorities ?? [], path: review.rollup.path, docketId: review.rollup.docketId, viewerId }))
    return html`<section data-committee-review>${renderRollup(model, preferences)}${button({ label: plain('rollup.close'), data: { action: 'review-rollup-close' } })}</section>`
  }
  if (review.caseId) {
    const model = caseModel(workspace, review.caseId, viewerId, { people: review.people })
    return html`<section data-committee-review>${model ? html`${renderCaseView(model, preferences, review.ui ?? {})}${renderAssistant(review.assistant ?? null, preferences, { caseId: model.id })}` : renderReviewError('NOT_FOUND', preferences)}</section>`
  }
  const docket = review.docketId ? workspace.getDocket(review.docketId) : null
  if (docket) {
    const rows = workspace.listCases(docket.id).map((item) => ({ id: item.id, stage: item.stage }))
    return html`<section data-committee-review>${review.ui?.error ? renderReviewError(review.ui.error, preferences) : ''}${renderDocketCases(docket, rows, preferences)}</section>`
  }
  return html`<section data-committee-review>${review.ui?.error ? renderReviewError(review.ui.error, preferences) : ''}${review.authorities?.length ? button({ label: plain('rollup.open'), data: { action: 'review-open-rollup' } }) : ''}${renderDocketList(docketListModel(workspace, review.docketIds ?? []), preferences)}</section>`
}
