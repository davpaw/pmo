import { html, raw, toHtml } from '@highered/shared-ui'
import { renderDecisionInbox } from '@highered/ui-requests'
import { askMessage } from './asks-copy.js'
import { plainOf } from './gate-copy.js'

/**
 * The registrar's Decisions screen is the shared inbox of ui-requests. Two sentences it draws are prose the text budget moves to the
 * page explanation (step 8.2.41): the line that opening a student plan is logged, and the longer empty-detail line. They are replaced
 * here, in this package's copy of the view, by a three-word prompt; the explanation (About this page) and the Decisions box carry the
 * rest. The test compares the markup with the shared view, so a change to its wording fails there instead of silently leaving the long text.
 */
const LONG = [
  /<p class="muted">Select a request to review it\. Opening a student(?:’|&#39;|&#x27;)s plan is logged and the student can see it\.<\/p>/g,
  /<p class="muted">Opening a student plan is logged and the student can see it\.<\/p>/g,
  /<p class="muted">Abrir el plan de un estudiante queda registrado y el estudiante puede verlo\.<\/p>/g,
]

export const renderInbox = (state) => {
  const [select, ...rest] = LONG
  const prompt = `<p class="muted">${toHtml(html`${plainOf(askMessage(state, 'inbox.select'))}`)}</p>`
  let out = toHtml(renderDecisionInbox(state)).replace(select, prompt)
  for (const pattern of rest) out = out.replace(pattern, '')
  return raw(out)
}
