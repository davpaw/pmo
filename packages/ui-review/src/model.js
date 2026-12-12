import { SMALL_COUNT } from '@highered/review-workspace'
import { CASE_STAGES, eligibleVoters, isEligibleReviewer, outcomeOf, panelOf, requiredVotes, scopeChain, tally } from '../../../src/contracts/review-workspace.js'

/**
 * What the screens show, as plain data. Everything a person may see comes from the domain: the workspace's own reads
 * (progress, readScoreSheets, openArtifact) and the contract's rules (panel, eligibility, quorum, tally). Nothing here
 * decides a role's visibility; it asks. No function reads the DOM or the clock.
 */
const CASE_ERRORS = new Set(['NO_SCOPE', 'PATH_INVALID', 'CONTRACT_VIOLATION', 'NOT_FOUND', 'NOT_ELIGIBLE', 'NOT_ALLOWED', 'CHAIR_ONLY', 'NOT_SCORING', 'NOT_DISCUSSING', 'REASON_REQUIRED', 'DECISION_REASON_REQUIRED', 'QUORUM_NOT_MET', 'OUTCOME_NOT_VOTED', 'OUTCOME_UNKNOWN', 'POST_INVALID', 'SCORES_MISSING', 'STAGE_ORDER', 'USE_DECIDE', 'DECISION_MISSING'])
/** The catalog key for a domain refusal code; a code the catalog does not know falls back to the general message. */
export const errorKey = (code) => (CASE_ERRORS.has(code) ? `error.${code}` : 'error.generic')

/** The domain masks a count under five as a string; the screen turns that into a floor it can translate. */
export const countOf = (value) => (typeof value === 'number' ? { count: value, few: false } : { count: 0, few: true })

/** One row per docket: its title, scope chain and case counts by stage. */
export const docketListModel = (workspace, docketIds = []) => docketIds.flatMap((id) => {
  const docket = workspace.getDocket(id)
  const progress = workspace.progress(id)
  if (!docket || !progress.ok) return []
  return [{
    id, title: docket.title, scope: scopeChain(docket.scope), limit: SMALL_COUNT,
    total: countOf(progress.total),
    stages: CASE_STAGES.map((stage) => ({ stage, ...countOf(progress.byStage[stage]) })),
  }]
})

const personName = (people, id) => people?.[id] ?? id

/** The case as one viewer may see it: a score sheet only when they may score, others' sheets only after the reveal, artifacts as labels. */
export const caseModel = (workspace, caseId, viewerId, { people = {} } = {}) => {
  const record = workspace.getCase(caseId)
  if (!record) return null
  const docket = workspace.getDocket(record.docketId)
  const panel = panelOf(docket, record)
  const member = panel.members.find((item) => item.personId === viewerId) ?? null
  const eligible = isEligibleReviewer(docket, record, viewerId)
  const recused = (record.recusals ?? []).some((item) => item.personId === viewerId)
  const preparer = record.subject?.preparedBy === viewerId
  const chair = panel.members.find((item) => item.role === 'chair')?.personId
  const stageIndex = CASE_STAGES.indexOf(record.stage)
  const revealed = stageIndex >= CASE_STAGES.indexOf('reveal')
  const eligibleVoterIds = eligibleVoters(docket, record)
  const votes = tally(docket, record, record.votes)
  const needed = requiredVotes(docket, record)
  const suggested = outcomeOf(docket, record, record.votes)
  const mine = record.sheets.find((sheet) => sheet.reviewerId === viewerId) ?? null
  // Reading another reviewer's sheet is logged by the domain, so ask only when the reveal has happened and the viewer may read.
  const read = eligible && revealed ? workspace.readScoreSheets(caseId, viewerId) : { ok: true, sheets: mine ? [mine] : [], hidden: 0 }
  const others = (read.ok ? read.sheets : []).filter((sheet) => sheet.reviewerId !== viewerId)
  const isChair = viewerId === chair && eligible
  const canDecide = isChair && record.stage === 'discussion'
  const next = CASE_STAGES[stageIndex + 1] ?? null
  return {
    id: record.id, docketId: docket.id, docketTitle: docket.title, stage: record.stage, stageIndex,
    stages: CASE_STAGES.map((stage, index) => ({ stage, state: index < stageIndex ? 'done' : index === stageIndex ? 'current' : 'todo' })),
    subject: { type: record.subject?.type ?? '' },
    viewer: { id: viewerId, role: member?.role ?? null, onPanel: Boolean(member), eligible, recused, preparer, chair: isChair },
    panel: {
      members: panel.members.map((item) => ({
        personId: item.personId, name: personName(people, item.personId), role: item.role,
        recused: (record.recusals ?? []).some((recusal) => recusal.personId === item.personId),
        preparer: record.subject?.preparedBy === item.personId,
      })),
    },
    quorum: { required: needed, cast: votes.cast, eligible: eligibleVoterIds.length, met: votes.cast >= needed },
    // Labels for every artifact, openable only where the viewer's panel role is on its visibility list; content is never in the model.
    artifacts: record.artifacts.map((artifact) => ({ id: artifact.id, label: artifact.label, canOpen: Boolean(member && eligible && artifact.visibleTo.includes(member.role)) })),
    score: {
      canSubmit: eligible && record.stage === 'scoring',
      criteria: docket.rubric.criteria.map((criterion) => ({ id: criterion.id, label: criterion.label, weight: criterion.weight, min: criterion.scale.min, max: criterion.scale.max })),
      mine: mine ? { scores: { ...mine.scores }, comment: mine.comment ?? '' } : null,
      revealed,
      others: others.map((sheet) => ({ reviewerId: sheet.reviewerId, name: personName(people, sheet.reviewerId), scores: { ...sheet.scores }, comment: sheet.comment ?? '' })),
      hidden: read.ok ? read.hidden : 0,
    },
    discussion: {
      open: record.stage === 'discussion', canPost: eligible && record.stage === 'discussion',
      posts: record.posts.map((post) => ({ id: post.id, authorId: post.authorId, name: personName(people, post.authorId), text: post.text, at: post.at })),
    },
    votes: {
      outcomes: [...docket.outcomes], counts: votes.counts, cast: votes.cast,
      canVote: record.stage === 'discussion' && eligibleVoterIds.includes(viewerId),
      mine: record.votes.find((vote) => vote.voterId === viewerId)?.vote ?? null,
    },
    decision: {
      recorded: record.decision ? { outcome: record.decision.outcome, reason: record.decision.reason, at: record.decision.at } : null,
      // The form is for the chair alone, in the discussion stage, and never for a recused or preparing reviewer: `eligible` already excludes both.
      canDecide, outcomes: [...docket.outcomes], suggested,
    },
    advance: { chair: isChair, next: next && next !== 'decision' ? next : null },
  }
}

/** Open one artifact through the domain, which logs the open or the refusal. A refused artifact returns no content. */
export const artifactModel = (workspace, caseId, artifactId, viewerId) => {
  const result = workspace.openArtifact(caseId, artifactId, viewerId)
  return result.ok ? { ok: true, id: result.artifact.id, label: result.artifact.label, content: result.artifact.content } : { ok: false, code: result.code }
}

/** The numbers of a score sheet form, checked against the rubric before the domain sees them; the domain still has the last word. */
export const scoresFromForm = (criteria, values = {}) => {
  const scores = {}, errors = {}
  for (const criterion of criteria) {
    const raw = values[`score-${criterion.id}`]
    const number = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : Number.NaN
    if (!Number.isInteger(number) || number < criterion.min || number > criterion.max) errors[criterion.id] = 'error.score'
    else scores[criterion.id] = number
  }
  return { scores, errors, ok: Object.keys(errors).length === 0 }
}
