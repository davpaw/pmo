import { html } from '@highered/shared-ui'
import { caseModel, docketListModel, renderCaseView, renderDocketList, renderReviewError } from '@highered/ui-review'

/**
 * The committee review section of the policy review screen (4.8.8): the shared review workspace's docket list, or one case when
 * one is open. The workspace and the viewer come from the host in `state.committeeReview` ({ workspace, viewerId, docketIds,
 * caseId, people }); with none, nothing is drawn and the existing screen is unchanged. What a person may see (blind scores,
 * the preparer's exclusion, artifact visibility) is decided by the workspace through the shared screens, never here.
 */
export const renderCommitteeReview = (state) => {
  const review = state?.committeeReview
  if (!review?.workspace || !review.viewerId) return ''
  const preferences = state.preferences ?? {}
  if (review.caseId) {
    const model = caseModel(review.workspace, review.caseId, review.viewerId, { people: review.people })
    return html`<section data-committee-review>${model ? renderCaseView(model, preferences) : renderReviewError('NOT_FOUND', preferences)}</section>`
  }
  return html`<section data-committee-review>${renderDocketList(docketListModel(review.workspace, review.docketIds ?? []), preferences)}</section>`
}
