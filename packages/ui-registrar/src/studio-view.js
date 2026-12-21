import { raw, toHtml } from '@highered/shared-ui'
import { renderStudio } from '@highered/ui-governance'

/**
 * The Policy studio on the registrar's screen (step 8.2.43). The shared studio draws each policy with a summary and its purpose, and a
 * line of what the screen is for; those paragraphs are the screen's explanation, which About this page returns, so here each policy
 * shows its name, version and figure only. Drafts, their review forms and every control are the shared studio's own and are left as
 * they are, so the review path and its approvals do not change (G-037). Only the muted explanation paragraphs above the drafts are
 * left out; a notice the person must read (a paused policy, a refusal) is not a muted paragraph and stays.
 */
const MARK = '<section aria-labelledby="draft-list-title"'

export const renderRegistrarStudio = (state, meta) => {
  const markup = toHtml(renderStudio(state, meta))
  const at = markup.indexOf(MARK)
  const head = at < 0 ? markup : markup.slice(0, at), rest = at < 0 ? '' : markup.slice(at)
  return raw(head.replace(/\s*<p class="muted">[^<]*<\/p>/g, '') + rest)
}
