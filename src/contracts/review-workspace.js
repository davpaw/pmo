/**
 * Review workspace contract (step 4.8.1). One shared vocabulary and one set of rules for any work that needs a
 * committee: admissions applicants, curriculum changes and class submissions, policy changes and more. Adopting
 * workspaces (4.8.6 to 4.8.8) and the domain package (4.8.2) read this file; none keeps its own copy (G-001).
 *
 * The model:
 *  - A REVIEW CASE is one subject going through review: independent scoring, discussion and a decision.
 *  - A DOCKET groups cases handled together (an incoming-class cohort, a curriculum meeting). It is the only container
 *    of cases. A case holds no cases and a project is not used: a project is effort over time, a case is a judgment.
 *  - A PANEL (members, chair, quorum) and a versioned RUBRIC apply to a docket. One case may override the panel.
 *  - Term, school, campus and major are SCOPE attributes. They route work and decide who may see it; they do not nest work.
 *
 * Rules fixed here, enforced by the domain package and the platform, never left to a screen:
 *  - Scores stay hidden from everyone but their author until the reveal stage.
 *  - The person who prepared the subject cannot be on the panel for it, score it or vote on it.
 *  - A reviewer with a conflict recuses; a recused person cannot score or vote and is not counted for the quorum.
 *  - A decision needs a quorum of the eligible voters and a written reason.
 * This file holds shapes and pure checks only. It stores nothing and sends nothing.
 */

export const REVIEW_CONTRACT_VERSION = '2026-12-11.review-workspace.v1'

/** Ordered from broad to narrow. Each is optional on a docket; a roll-up follows this order. */
export const SCOPE_ATTRIBUTES = Object.freeze(['term', 'school', 'campus', 'major'])

/** Stages in the only order a case may move. */
export const CASE_STAGES = Object.freeze(['intake', 'assignment', 'scoring', 'reveal', 'discussion', 'decision', 'notice'])
const stageIndex = (stage) => CASE_STAGES.indexOf(stage)

/** chair: leads and votes. member: scores and votes. advisory: scores and discusses but does not vote. */
export const PANEL_ROLES = Object.freeze(['chair', 'member', 'advisory'])
export const VOTING_ROLES = Object.freeze(['chair', 'member'])
export const QUORUM_KINDS = Object.freeze(['majority', 'count'])
export const DEFAULT_QUORUM = Object.freeze({ kind: 'majority' })

/** What a docket holds. A case holds nothing: there is no nesting of cases and no project. */
export const REVIEW_CONTAINMENT = Object.freeze({ docket: Object.freeze(['case']), case: Object.freeze([]) })
export const NOT_USED_TERMS = Object.freeze(['project'])

/** Field classes for G-006: restricted fields never reach a model context; only structural fields may. */
export const REVIEW_FIELD_CLASSES = Object.freeze({
  'docket.id': 'none', 'docket.scope': 'none', 'case.id': 'none', 'case.stage': 'none', 'case.docketId': 'none',
  'case.subject.ref': 'identity', 'case.subject.preparedBy': 'identity', 'panel.members': 'identity',
  'sheet.scores': 'restricted', 'sheet.comment': 'restricted', 'post.text': 'restricted', 'decision.reason': 'restricted',
  'artifact.content': 'restricted',
})
export const modelEligibleReviewFields = () => Object.entries(REVIEW_FIELD_CLASSES).filter(([, kind]) => kind === 'none').map(([field]) => field)

const text = (value) => typeof value === 'string' && value.trim().length > 0
const error = (code, message) => ({ code, message })

/* ---------- Scope ---------- */

/** The attributes a docket carries, broad to narrow, as an ordered path for a roll-up. */
export const scopeChain = (scope = {}) => SCOPE_ATTRIBUTES.filter((name) => text(scope[name])).map((name) => [name, scope[name]])

/** A person's authority covers a docket when every attribute the authority names matches the docket's. An empty authority covers none. */
export const scopeCovers = (authority = {}, docketScope = {}) => {
  const named = scopeChain(authority)
  return named.length > 0 && named.every(([name, value]) => docketScope[name] === value)
}

export const validateScope = (scope) => {
  if (scope === undefined) return []
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) return [error('SCOPE_INVALID', 'The scope must be an object.')]
  const problems = Object.keys(scope).filter((name) => !SCOPE_ATTRIBUTES.includes(name)).map((name) => error('SCOPE_ATTRIBUTE_UNKNOWN', `${name} is not a scope attribute. Use ${SCOPE_ATTRIBUTES.join(', ')}.`))
  for (const name of SCOPE_ATTRIBUTES) if (name in scope && !text(scope[name])) problems.push(error('SCOPE_VALUE_INVALID', `${name} must be a non-empty value or left out.`))
  return problems
}

/* ---------- Rubric, panel and docket ---------- */

export const validateRubric = (rubric) => {
  const problems = []
  if (!rubric || !text(rubric.id) || !Number.isInteger(rubric.version) || rubric.version < 1) return [error('RUBRIC_INVALID', 'A rubric needs an id and a whole version from 1.')]
  if (!Array.isArray(rubric.criteria) || rubric.criteria.length === 0) return [error('RUBRIC_EMPTY', 'A rubric needs at least one criterion.')]
  const seen = new Set()
  for (const criterion of rubric.criteria) {
    if (!text(criterion?.id) || !text(criterion?.label) || seen.has(criterion.id)) problems.push(error('CRITERION_INVALID', 'Each criterion needs a unique id and a label.'))
    seen.add(criterion?.id)
    if (!(criterion?.weight > 0)) problems.push(error('CRITERION_WEIGHT', `Criterion ${criterion?.id} needs a weight above zero.`))
    if (!Number.isInteger(criterion?.scale?.min) || !Number.isInteger(criterion?.scale?.max) || criterion.scale.min >= criterion.scale.max) problems.push(error('CRITERION_SCALE', `Criterion ${criterion?.id} needs a whole scale with min below max.`))
  }
  return problems
}

export const validatePanel = (panel) => {
  const problems = []
  if (!panel || !Array.isArray(panel.members) || panel.members.length === 0) return [error('PANEL_EMPTY', 'A panel needs members.')]
  const ids = new Set()
  for (const member of panel.members) {
    if (!text(member?.personId) || !PANEL_ROLES.includes(member?.role) || ids.has(member?.personId)) problems.push(error('PANEL_MEMBER_INVALID', 'Each member needs a unique person and a role: chair, member or advisory.'))
    ids.add(member?.personId)
  }
  if (panel.members.filter((member) => member?.role === 'chair').length !== 1) problems.push(error('PANEL_CHAIR', 'A panel has exactly one chair.'))
  const quorum = panel.quorum ?? DEFAULT_QUORUM
  if (!QUORUM_KINDS.includes(quorum.kind) || (quorum.kind === 'count' && !(Number.isInteger(quorum.n) && quorum.n >= 1))) problems.push(error('QUORUM_INVALID', 'The quorum is a majority, or a count of at least one.'))
  return problems
}

/**
 * G-006 and the assistant (4.8.14). Artifact content stays a restricted field: by default it never reaches a model context. A docket
 * may opt in, and only through the platform server, by carrying `assistant: { artifactsToModel: true, reason, approvedBy }` where the
 * reason says why this review may use a model and approvedBy names the person who allowed it. The opt-in is per docket, recorded in
 * the ledger when the docket opens, and never inferred. Nothing else in a case (scores, comments, discussion, decisions, who prepared
 * it) is ever sent: only the artifacts a viewer's own role may open.
 */
export const artifactsMayReachModel = (docket) => docket?.assistant?.artifactsToModel === true && text(docket.assistant.reason) && docket.assistant.reason.trim().length >= 10 && text(docket.assistant.approvedBy)
export const validateAssistantUse = (assistant) => {
  if (assistant === undefined) return []
  if (!assistant || typeof assistant !== 'object' || Array.isArray(assistant) || typeof assistant.artifactsToModel !== 'boolean') return [error('ASSISTANT_INVALID', 'The assistant setting is { artifactsToModel, reason, approvedBy }.')]
  if (assistant.artifactsToModel && !(text(assistant.reason) && assistant.reason.trim().length >= 10 && text(assistant.approvedBy))) return [error('ASSISTANT_REASON_REQUIRED', 'Allowing artifacts in a model context needs a reason of at least ten characters and the person who approved it.')]
  return []
}

/** A summary claim that reads as a score or a decision suggestion is not shown. A guard on the answer; the request also forbids it. */
export const REVIEW_ADVICE_PATTERN = /\b(recommend|i suggest|should (be )?(admit|admitted|approve|approved|accept|accepted|decline|declined|deny|denied|reject|rejected|waitlist)|(rate|score|grade)[sd]?\b[^.]{0,30}\b\d|\b\d+\s*(\/|out of)\s*\d+\b|(strong|weak) (candidate|admit)|(admit|approve|decline|deny|reject)\b[^.]{0,20}\b(this|the) (applicant|candidate|change|proposal))/i

export const validateDocket = (docket) => {
  if (!docket || !text(docket.id) || !text(docket.title)) return [error('DOCKET_INVALID', 'A docket needs an id and a title.')]
  const problems = [...validateScope(docket.scope), ...validateRubric(docket.rubric), ...validatePanel(docket.panel), ...validateAssistantUse(docket.assistant)]
  if (!Array.isArray(docket.outcomes) || docket.outcomes.length < 2 || docket.outcomes.some((outcome) => !text(outcome)) || new Set(docket.outcomes).size !== docket.outcomes.length) problems.push(error('OUTCOMES_INVALID', 'A docket lists at least two distinct outcomes.'))
  return problems
}

/* ---------- Eligibility, quorum and decisions ---------- */

/** The panel in force for a case: its own override, else the docket's. */
export const panelOf = (docket, caseRecord) => caseRecord.panelOverride ?? docket.panel

const recused = (caseRecord, personId) => (caseRecord.recusals ?? []).some((item) => item.personId === personId)
/** Eligible to score and discuss: on the panel, not the preparer, not recused. */
export const isEligibleReviewer = (docket, caseRecord, personId) => {
  if (!panelOf(docket, caseRecord).members.some((member) => member.personId === personId)) return false
  return personId !== caseRecord.subject?.preparedBy && !recused(caseRecord, personId)
}
export const eligibleVoters = (docket, caseRecord) => panelOf(docket, caseRecord).members.filter((member) => VOTING_ROLES.includes(member.role) && isEligibleReviewer(docket, caseRecord, member.personId)).map((member) => member.personId)

/** Votes needed. A majority is more than half of the eligible voters; a count never exceeds the eligible voters. */
export const requiredVotes = (docket, caseRecord) => {
  const eligible = eligibleVoters(docket, caseRecord).length
  const quorum = panelOf(docket, caseRecord).quorum ?? DEFAULT_QUORUM
  return quorum.kind === 'count' ? Math.min(quorum.n, eligible) : Math.floor(eligible / 2) + 1
}

/** Counts by outcome from the votes of eligible voters, one vote each. */
export const tally = (docket, caseRecord, votes = []) => {
  const eligible = new Set(eligibleVoters(docket, caseRecord))
  const counted = new Map()
  for (const vote of votes) if (eligible.has(vote.voterId) && !counted.has(vote.voterId)) counted.set(vote.voterId, vote.vote)
  const counts = Object.fromEntries(docket.outcomes.map((outcome) => [outcome, 0]))
  for (const outcome of counted.values()) if (outcome in counts) counts[outcome] += 1
  return { counts, cast: counted.size, byVoter: counted }
}

/** The outcome the votes give: the strict leader, or on a tie the outcome the chair voted for. Null when there is none. */
export const outcomeOf = (docket, caseRecord, votes = []) => {
  const { counts, byVoter } = tally(docket, caseRecord, votes)
  const top = Math.max(...Object.values(counts))
  const leaders = Object.keys(counts).filter((outcome) => counts[outcome] === top && top > 0)
  if (leaders.length === 1) return leaders[0]
  const chair = panelOf(docket, caseRecord).members.find((member) => member.role === 'chair')?.personId
  const chairVote = byVoter.get(chair)
  return leaders.includes(chairVote) ? chairVote : null
}

export const validateDecision = (docket, caseRecord) => {
  const decision = caseRecord.decision
  if (!decision) return []
  const problems = []
  if (!docket.outcomes.includes(decision.outcome)) problems.push(error('OUTCOME_UNKNOWN', 'The outcome is not one this docket lists.'))
  if (!text(decision.reason) || decision.reason.trim().length < 3) problems.push(error('DECISION_REASON_REQUIRED', 'A decision needs a written reason.'))
  const { cast } = tally(docket, caseRecord, decision.votes)
  if (cast < requiredVotes(docket, caseRecord)) problems.push(error('QUORUM_NOT_MET', 'The decision does not have the votes a quorum needs.'))
  else if (outcomeOf(docket, caseRecord, decision.votes) !== decision.outcome) problems.push(error('OUTCOME_NOT_VOTED', 'The outcome is not the one the votes gave.'))
  for (const vote of decision.votes ?? []) if (!eligibleVoters(docket, caseRecord).includes(vote.voterId)) problems.push(error('VOTER_NOT_ELIGIBLE', `${vote.voterId} may not vote on this case.`))
  return problems
}

/* ---------- Stages and score visibility ---------- */

/** A case moves one stage forward at a time. Leaving scoring needs a sheet from every eligible reviewer, or the chair's recorded override. */
export const canAdvance = (docket, caseRecord, to, { chairOverride = false } = {}) => {
  const from = stageIndex(caseRecord.stage), next = stageIndex(to)
  if (from < 0 || next !== from + 1) return error('STAGE_ORDER', 'A case moves one stage forward at a time.')
  if (caseRecord.stage === 'scoring') {
    const submitted = new Set((caseRecord.sheets ?? []).map((sheet) => sheet.reviewerId))
    const missing = panelOf(docket, caseRecord).members.filter((member) => isEligibleReviewer(docket, caseRecord, member.personId) && !submitted.has(member.personId))
    if (missing.length > 0 && !chairOverride) return error('SCORES_MISSING', 'Every eligible reviewer must submit a score sheet, or the chair records an override.')
  }
  return null
}

/** Hidden from everyone but its author until the reveal stage. */
export const canViewScoreSheet = (caseRecord, sheet, viewerId) => sheet.reviewerId === viewerId || stageIndex(caseRecord.stage) >= stageIndex('reveal')

/* ---------- Case ---------- */

/** All problems with a case against its docket. Empty when it follows the contract. */
export const validateCase = (docket, caseRecord) => {
  if (!caseRecord || !text(caseRecord.id) || caseRecord.docketId !== docket.id || !text(caseRecord.subject?.ref) || !text(caseRecord.subject?.preparedBy)) return [error('CASE_INVALID', 'A case needs an id, its docket, and a subject with a reference and the person who prepared it.')]
  const problems = []
  if (stageIndex(caseRecord.stage) < 0) problems.push(error('STAGE_UNKNOWN', 'The stage is not one of the case stages.'))
  if ('cases' in caseRecord || 'children' in caseRecord || 'project' in caseRecord) problems.push(error('NO_NESTING', 'A case holds no cases and a project is not used.'))
  const panel = panelOf(docket, caseRecord)
  if (caseRecord.panelOverride) problems.push(...validatePanel(caseRecord.panelOverride))
  if (panel.members.some((member) => member.personId === caseRecord.subject.preparedBy)) problems.push(error('PREPARER_ON_PANEL', 'The person who prepared the subject cannot be on its panel.'))
  for (const sheet of caseRecord.sheets ?? []) {
    if (!isEligibleReviewer(docket, caseRecord, sheet.reviewerId)) problems.push(error('SCORER_NOT_ELIGIBLE', `${sheet.reviewerId} may not score this case.`))
    if (sheet.rubricVersion !== docket.rubric.version) problems.push(error('RUBRIC_VERSION', 'A score sheet uses the docket rubric version.'))
    for (const criterion of docket.rubric.criteria) {
      const score = sheet.scores?.[criterion.id]
      if (!Number.isInteger(score) || score < criterion.scale.min || score > criterion.scale.max) problems.push(error('SCORE_OUT_OF_RANGE', `${criterion.id} needs a whole score from ${criterion.scale.min} to ${criterion.scale.max}.`))
    }
  }
  for (const view of caseRecord.scoreViews ?? []) {
    const sheet = (caseRecord.sheets ?? []).find((item) => item.reviewerId === view.sheetAuthorId)
    if (sheet && view.viewerId !== sheet.reviewerId && stageIndex(view.stage) < stageIndex('reveal')) problems.push(error('SCORES_SHOWN_EARLY', 'A score sheet was shown to someone else before the reveal.'))
  }
  if (stageIndex(caseRecord.stage) >= stageIndex('decision') && !caseRecord.decision) problems.push(error('DECISION_MISSING', 'A case at the decision stage or later needs its decision.'))
  if (caseRecord.decision && stageIndex(caseRecord.stage) < stageIndex('decision')) problems.push(error('DECISION_EARLY', 'A decision is recorded only at the decision stage.'))
  return [...problems, ...validateDecision(docket, caseRecord)]
}

/* ---------- Examples ---------- */

/** A valid docket and case, as a reference for adopters and as the base the validator and tests change. Invented people and ids. */
export const exampleDocket = () => ({
  id: 'docket-example', title: 'Example incoming class', scope: { term: '2027-fall', school: 'arts-sciences', campus: 'main', major: 'biology' },
  rubric: { id: 'rubric-example', version: 1, criteria: [
    { id: 'preparation', label: 'Academic preparation', weight: 2, scale: { min: 1, max: 5 } },
    { id: 'fit', label: 'Fit with the program', weight: 1, scale: { min: 1, max: 5 } },
  ] },
  panel: { members: [{ personId: 'p-chair', role: 'chair' }, { personId: 'p-one', role: 'member' }, { personId: 'p-two', role: 'member' }, { personId: 'p-adv', role: 'advisory' }], quorum: { kind: 'majority' } },
  outcomes: ['approve', 'decline', 'waitlist'],
})
export const exampleCase = () => ({
  id: 'case-example', docketId: 'docket-example', stage: 'scoring', subject: { type: 'applicant', ref: 'subject-1', preparedBy: 'p-prep' },
  recusals: [], sheets: [{ reviewerId: 'p-one', rubricVersion: 1, scores: { preparation: 4, fit: 3 } }], scoreViews: [], decision: null,
})
