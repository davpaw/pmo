/**
 * The few pages of linking an LMS person to their record (lti-links.js). Every value put in a page goes through `escapeHtml`; the
 * pages hold no script, no style and no external address, and the server sends them with a content-security policy that allows nothing
 * but a form back to this site on the confirming page.
 */
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

export const LINK_PATH = '/v1/platform/lti/link'
export const CONFIRM_PATH = '/v1/platform/lti/link/confirm'

/** What a person who could not be matched is shown on the launch refusal page: the code to type later and the way to link. */
export const offerHtml = ({ ticket, code, minutes }) => `<hr><h2>Link your college account</h2>`
  + `<p>Your course sent us who you are, but not an address we can match to your college record. You can link the two once.</p>`
  + `<ol><li>Keep this code: <strong>${escapeHtml(code)}</strong> (good for ${escapeHtml(minutes)} minutes).</li>`
  + `<li><a href="${LINK_PATH}?ticket=${encodeURIComponent(ticket)}" target="_blank" rel="noopener noreferrer">Sign in with your college account in a new window</a>.</li>`
  + `<li>There, type the code. Only link an account you are signing in to yourself.</li></ol>`

export const noticeHtml = (title, message) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></body></html>`

/** The page a signed-in person sees before anything is linked: whose LMS account, which record, and the code to type. */
export const confirmHtml = ({ lms, displayName, kind, id, ticket, csrf, error = '' }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Link your accounts</title></head><body>`
  + `<h1>Link your accounts</h1>`
  + (error ? `<p><strong>${escapeHtml(error)}</strong></p>` : '')
  + `<p>You are about to link the ${escapeHtml(lms)} account${displayName ? ` named “${escapeHtml(displayName)}”` : ''} to your college ${escapeHtml(kind)} record <strong>${escapeHtml(id)}</strong>.</p>`
  + `<p>If that is not your course account, or you did not start this from your own course, close this page. Linking someone else's account gives them your records.</p>`
  + `<form method="post" action="${CONFIRM_PATH}"><input type="hidden" name="ticket" value="${escapeHtml(ticket)}"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">`
  + `<p><label>Code shown in your course <input name="code" autocomplete="off" maxlength="16" required></label></p><p><button type="submit">Link my accounts</button></p></form></body></html>`
