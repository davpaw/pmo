import { CASE_STAGES, REVIEW_FIELD_CLASSES } from '../../../src/contracts/review-workspace.js'

/**
 * The assistant inside a review case (4.8.9, G-037). It is a contextual answer, not a screen of its own: a neutral summary
 * with each claim linked to an artifact, the documents that are missing, and, for the chair after the reveal, where the
 * reviewers' scores differ. It reads only through the workspace's own read for the viewer, so a role sees to the assistant
 * what it sees on screen, and an artifact the role may not open is never opened or sent. It never scores, recommends or
 * decides; a claim that does is dropped. It records and sends nothing by itself: the person asks, and sees the answer.
 *
 * Gaps and score disagreement are worked out here from the workspace's data and need no model. The summary is a model answer and
 * needs the host's `ask` (the platform server's AIRouter path; the browser holds no model key, G-023). Artifact content is a
 * restricted field (G-006), so the summary is refused unless the host states `allowRestricted: true` for this docket, and the
 * case works the same without it.
 */
export const ASSISTANT_ACTION = 'review.assistant-used'
export const DISAGREEMENT_SPREAD = 2
export const CLAIM_LIMIT = 400
export const SUMMARY_INSTRUCTIONS = 'Summarize the documents neutrally. Give each claim with the id of the one document it comes from. Do not suggest a score, a rating or a decision.'

// A claim that reads as a score or a decision suggestion is not shown. This is a guard on the answer; the request also forbids it.
const SUGGESTION = /\b(recommend|i suggest|should (be )?(admit|admitted|approve|approved|accept|accepted|decline|declined|deny|denied|reject|rejected|waitlist)|(rate|score|grade)[sd]?\b[^.]{0,30}\b\d|\b\d+\s*(\/|out of)\s*\d+\b|(strong|weak) (candidate|admit)|(admit|approve|decline|deny|reject)\b[^.]{0,20}\b(this|the) (applicant|candidate|change|proposal))/i

const refuse = (code) => ({ ok: false, code })
const stageAtLeast = (stage, target) => CASE_STAGES.indexOf(stage) >= CASE_STAGES.indexOf(target)
const norm = (value) => String(value ?? '').trim().toLowerCase()

/** What this viewer may bring to the assistant: the case as the workspace gives it to them, and nothing hidden. */
export const assistantInput = (workspace, caseId, viewerId) => {
  const read = workspace.readCase(caseId, viewerId)
  if (!read.ok) return refuse(read.code === 'NOT_FOUND' ? 'NOT_FOUND' : 'NOT_ALLOWED')
  const record = read.case
  if (!record.eligible) return refuse('NOT_ELIGIBLE')
  return { ok: true, record, chair: record.role === 'chair', revealed: stageAtLeast(record.stage, 'reveal') }
}

/** Documents the docket expects that this case does not hold, by label. */
const missingDocuments = (record, expected) => {
  const have = new Set(record.artifacts.map((artifact) => norm(artifact.label)))
  return expected.filter((label) => !have.has(norm(label)))
}

/** Criteria on which the reviewers' scores are at least DISAGREEMENT_SPREAD apart. For the chair, once the scores are revealed. */
const disagreement = (record, criteria) => {
  const sheets = [record.myScoreSheet, ...record.scoreSheets].filter(Boolean)
  if (sheets.length < 2) return []
  return criteria.flatMap((criterion) => {
    const scores = sheets.map((sheet) => sheet.scores?.[criterion.id]).filter(Number.isInteger)
    const low = Math.min(...scores), high = Math.max(...scores)
    return scores.length >= 2 && high - low >= DISAGREEMENT_SPREAD ? [{ id: criterion.id, label: criterion.label, low, high }] : []
  })
}

/**
 * The answer inside a case. `criteria` is the docket rubric's criteria (labels for the disagreement list); `expected` lists the
 * document labels the docket requires; `ask` answers a request with { claims: [{ text, artifactId }] }; `audit` receives a record
 * of each use with no case content. Nothing here throws.
 */
export const assistCase = async ({ workspace, caseId, viewerId, criteria = [], expected = [], ask, audit = () => {}, allowRestricted = false, summarize = true } = {}) => {
  const input = assistantInput(workspace, caseId, viewerId)
  if (!input.ok) { audit({ action: ASSISTANT_ACTION, caseId, viewerId, outcome: 'refused', code: input.code }); return input }
  const { record, chair, revealed } = input
  const answer = {
    ok: true, label: 'assistant',
    gaps: missingDocuments(record, expected),
    unavailable: record.artifacts.filter((artifact) => !artifact.canOpen).length,
    disagreement: chair && revealed ? disagreement(record, criteria) : null,
    summary: null,
  }
  if (!summarize) { audit({ action: ASSISTANT_ACTION, caseId, viewerId, outcome: 'checks-only', sent: 0 }); return answer }
  if (typeof ask !== 'function') { answer.summary = refuse('ASSISTANT_OFFLINE'); audit({ action: ASSISTANT_ACTION, caseId, viewerId, outcome: 'offline', sent: 0 }); return answer }
  if (allowRestricted !== true || REVIEW_FIELD_CLASSES['artifact.content'] !== 'restricted') {
    // Artifact content is a restricted field: without the host's explicit permission nothing is opened and nothing is sent.
    answer.summary = refuse('MODEL_NOT_PERMITTED'); audit({ action: ASSISTANT_ACTION, caseId, viewerId, outcome: 'not-permitted', sent: 0 }); return answer
  }
  const sent = []
  for (const artifact of record.artifacts.filter((item) => item.canOpen)) {
    const opened = workspace.openArtifact(caseId, artifact.id, viewerId) // logged by the workspace, like any open
    if (opened.ok) sent.push(opened.artifact)
  }
  let outcome = 'summarized', claims = [], dropped = 0
  try {
    const response = await ask({ kind: 'review-summary', instructions: SUMMARY_INSTRUCTIONS, artifacts: sent.map((artifact) => ({ id: artifact.id, label: artifact.label, content: artifact.content })) })
    const byId = new Map(sent.map((artifact) => [artifact.id, artifact]))
    for (const claim of Array.isArray(response?.claims) ? response.claims : []) {
      const text = typeof claim?.text === 'string' ? claim.text.trim() : ''
      if (!text || text.length > CLAIM_LIMIT || !byId.has(claim.artifactId) || SUGGESTION.test(text)) { dropped += 1; continue }
      claims.push({ text, artifactId: claim.artifactId, artifactLabel: byId.get(claim.artifactId).label })
    }
    answer.summary = { ok: true, claims, dropped }
  } catch {
    outcome = 'failed'; answer.summary = refuse('ASSISTANT_FAILED')
  }
  audit({ action: ASSISTANT_ACTION, caseId, viewerId, outcome, sent: sent.length, artifactIds: sent.map((artifact) => artifact.id), claims: claims.length, dropped })
  return answer
}
