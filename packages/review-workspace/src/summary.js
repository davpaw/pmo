import { REVIEW_ADVICE_PATTERN, artifactsMayReachModel } from '../../../src/contracts/review-workspace.js'

/**
 * The server side of the assistant's case summary (4.8.14). The model is reached only here, through a `complete` function the
 * platform server provides, never from a page. A case is summarized for one signed-in viewer and only if its docket opted in
 * (artifactsMayReachModel, G-006); with no opt-in nothing is opened and nothing is sent. What is sent is the artifacts that the
 * viewer's own role may open, read through the workspace so each open is logged, and nothing else: no scores, comments,
 * discussion, decision or the name of who prepared the case. Each claim must name a sent artifact and must not read as a score
 * or a decision suggestion. Each use goes to `audit` with counts and ids and never with content.
 */
export const SUMMARY_ACTION = 'review.assistant-summary'
export const CLAIM_LIMIT = 400
export const SUMMARY_INSTRUCTIONS = 'Summarize the documents neutrally. Reply with JSON only: {"claims":[{"text":"...","artifactId":"..."}]}. Each claim names the id of the one document it comes from. Do not suggest a score, a rating or a decision.'

const refuse = (code) => ({ ok: false, code })

export const createCaseSummary = (workspace, { complete, audit = () => {} } = {}) => ({
  async summarize({ caseId, viewerId }) {
    if (typeof viewerId !== 'string' || !viewerId.trim()) return refuse('ACTOR_REQUIRED')
    if (typeof complete !== 'function') return refuse('ASSISTANT_OFFLINE')
    const read = workspace.readCase(caseId, viewerId)
    if (!read.ok) { audit({ action: SUMMARY_ACTION, caseId, viewerId, outcome: 'refused', code: read.code }); return refuse(read.code === 'NOT_FOUND' ? 'NOT_FOUND' : 'NOT_ALLOWED') }
    if (!read.case.eligible) { audit({ action: SUMMARY_ACTION, caseId, viewerId, outcome: 'refused', code: 'NOT_ELIGIBLE' }); return refuse('NOT_ELIGIBLE') }
    if (!artifactsMayReachModel(workspace.getDocket(read.case.docketId))) { audit({ action: SUMMARY_ACTION, caseId, viewerId, outcome: 'not-permitted', sent: 0 }); return refuse('MODEL_NOT_PERMITTED') }
    const sent = []
    for (const artifact of read.case.artifacts.filter((item) => item.canOpen)) {
      const opened = workspace.openArtifact(caseId, artifact.id, viewerId)
      if (opened.ok) sent.push(opened.artifact)
    }
    const unavailable = read.case.artifacts.length - sent.length
    let outcome = 'summarized', claims = [], dropped = 0
    try {
      const reply = await complete({ kind: 'review-summary', instructions: SUMMARY_INSTRUCTIONS, artifacts: sent.map((artifact) => ({ id: artifact.id, label: artifact.label, content: artifact.content })) })
      const byId = new Map(sent.map((artifact) => [artifact.id, artifact]))
      for (const claim of Array.isArray(reply?.claims) ? reply.claims : []) {
        const text = typeof claim?.text === 'string' ? claim.text.trim() : ''
        if (!text || text.length > CLAIM_LIMIT || !byId.has(claim.artifactId) || REVIEW_ADVICE_PATTERN.test(text)) { dropped += 1; continue }
        claims.push({ text, artifactId: claim.artifactId, artifactLabel: byId.get(claim.artifactId).label })
      }
    } catch {
      outcome = 'failed'
    }
    audit({ action: SUMMARY_ACTION, caseId, viewerId, outcome, sent: sent.length, artifactIds: sent.map((artifact) => artifact.id), claims: claims.length, dropped })
    return outcome === 'failed' ? refuse('ASSISTANT_FAILED') : { ok: true, claims, dropped, unavailable }
  },
})
