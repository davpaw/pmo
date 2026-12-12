import { html } from '@highered/shared-ui'
import { caseModel, docketListModel } from './model.js'
import { renderCaseView, renderDocketCases, renderDocketList, renderReviewError } from './views.js'

/**
 * The committee review section a host draws (4.8.6, 8.75.2): the docket list, one docket's cases, or one case, from the
 * host's `state.committeeReview` ({ workspace, viewerId, docketIds, docketId, caseId, people, ui }). With no workspace or
 * viewer nothing is drawn. What a person may see is the workspace's decision, taken through the models, never made here.
 */
export const renderReviewSection = (review, preferences = {}) => {
  if (!review?.workspace || !review.viewerId) return ''
  const { workspace, viewerId } = review
  if (review.caseId) {
    const model = caseModel(workspace, review.caseId, viewerId, { people: review.people })
    return html`<section data-committee-review>${model ? renderCaseView(model, preferences, review.ui ?? {}) : renderReviewError('NOT_FOUND', preferences)}</section>`
  }
  const docket = review.docketId ? workspace.getDocket(review.docketId) : null
  if (docket) {
    const rows = workspace.listCases(docket.id).map((item) => ({ id: item.id, stage: item.stage }))
    return html`<section data-committee-review>${review.ui?.error ? renderReviewError(review.ui.error, preferences) : ''}${renderDocketCases(docket, rows, preferences)}</section>`
  }
  return html`<section data-committee-review>${review.ui?.error ? renderReviewError(review.ui.error, preferences) : ''}${renderDocketList(docketListModel(workspace, review.docketIds ?? []), preferences)}</section>`
}
