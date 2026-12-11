import { redactText } from '@highered/model-gateway'

/**
 * The model call behind the review case summary (4.8.14). It lives on the server because the AIRouter token is held here and
 * never by a page (G-023). `complete` takes the request the review workspace builds ({ instructions, artifacts: [{ id, label,
 * content }] }), cuts it down to exactly that, masks identifiers in the text with the gateway's own rules, sends it through the
 * gateway's relay, and returns { claims } read from the reply. Nothing but the artifacts the workspace chose to send is in the
 * request: no scores, comments, discussion, decision or names. The audit record carries counts and ids, never the text.
 * It throws on a refusal or a reply it cannot read, and the workspace turns that into ASSISTANT_FAILED.
 */
export const REVIEW_SUMMARY_OPERATION = 'review_case_summary'
export const REVIEW_SUMMARY_LIMITS = Object.freeze({ artifacts: 12, characters: 20000 })

const readClaims = (reply) => {
  const message = typeof reply === 'string' ? reply : typeof reply?.message === 'string' ? reply.message : typeof reply?.text === 'string' ? reply.text : null
  if (message === null) throw new Error('REPLY_UNREADABLE')
  const start = message.indexOf('{'), end = message.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('REPLY_UNREADABLE')
  const parsed = JSON.parse(message.slice(start, end + 1))
  if (!Array.isArray(parsed?.claims)) throw new Error('REPLY_UNREADABLE')
  return parsed.claims.map((claim) => ({ text: claim?.text, artifactId: claim?.artifactId }))
}

export const createReviewSummaryComplete = ({ modelGateway, audit = () => {} } = {}) => async (request) => {
  if (!modelGateway || typeof modelGateway.relay !== 'function') throw new Error('MODEL_NOT_CONFIGURED')
  const artifacts = (Array.isArray(request?.artifacts) ? request.artifacts : []).slice(0, REVIEW_SUMMARY_LIMITS.artifacts)
    .filter((item) => typeof item?.id === 'string' && typeof item?.content === 'string')
    .map((item) => ({ id: item.id, label: typeof item.label === 'string' ? item.label.slice(0, 120) : '', content: redactText(item.content.slice(0, REVIEW_SUMMARY_LIMITS.characters)) }))
  if (artifacts.length === 0) return { claims: [] }
  const outbound = {
    operation: REVIEW_SUMMARY_OPERATION,
    reason: 'Summarize documents in a review case for a panel member, without scores or decisions.',
    systemPrompt: typeof request?.instructions === 'string' ? request.instructions.slice(0, 600) : '',
    task: 'text_analysis',
    route: { system: 'AIRouter', operation: REVIEW_SUMMARY_OPERATION },
    history: [{ role: 'user', content: JSON.stringify({ documents: artifacts }) }],
  }
  const done = await modelGateway.relay({ request: outbound })
  audit({ action: 'platform.review_summary_model', outcome: done.ok ? 'answered' : 'failed', code: done.ok ? null : done.code, artifactIds: artifacts.map((item) => item.id), connection: done.route?.connection ?? null })
  if (!done.ok) throw new Error(done.code ?? 'MODEL_FAILED')
  return { claims: readClaims(done.data) }
}
