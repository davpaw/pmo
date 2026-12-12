import { renderReviewSection } from '@highered/ui-review'

/**
 * The committee review section of this screen: the shared review workspace's docket list, a docket's cases, or one case.
 * The workspace and the viewer come from the host in `state.committeeReview` (set with `store.setCommitteeReview`); with none,
 * nothing is drawn and the existing screen is unchanged. The actions are bound by the shared review bindings, and what a
 * person may see is decided by the workspace, never here.
 */
export const renderCommitteeReview = (state) => renderReviewSection(state?.committeeReview, state?.preferences ?? {})
