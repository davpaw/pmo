/** What the review controls say and how a form is read: shared by the local actions and the platform port, so neither imports the other. */
/** The selector the kernel moves focus to after an action: the opened artifact, the refusal, or the first score error. */
export const REVIEW_FOCUS = '[data-artifact-content], [data-review-error], [id^="score-error-"]'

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

export const CLICKS = { 'review-open-rollup': 'open-rollup', 'review-rollup-go': 'rollup-go', 'review-rollup-docket': 'rollup-docket', 'review-rollup-close': 'rollup-close', 'review-assistant-ask': 'assistant-ask', 'review-open-docket': 'open-docket', 'review-open-case': 'open-case', 'review-back': 'back', 'review-open-artifact': 'open-artifact', 'review-advance': 'advance' }
export const SUBMITS = { 'review-score': 'score', 'review-post': 'post', 'review-vote': 'vote', 'review-decision': 'decide' }

