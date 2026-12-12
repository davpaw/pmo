import {
  CASE_STAGES, artifactsMayReachModel, canAdvance, canViewScoreSheet, eligibleVoters, isEligibleReviewer, outcomeOf, panelOf, requiredVotes, validateCase, validateDecision,
  validateDocket, validatePanel,
} from '../../../src/contracts/review-workspace.js'

/** Counts below this are shown as "fewer than 5", so a handful of people cannot be picked out. */
export const SMALL_COUNT = 5
export const POST_LIMIT = 2000
const REASON_MIN = 3

const copy = (value) => structuredClone(value)
const text = (value) => typeof value === 'string' && value.trim().length > 0
const no = (code, extra = {}) => ({ ok: false, code, ...extra })
const masked = (count) => (count > 0 && count < SMALL_COUNT ? `fewer than ${SMALL_COUNT}` : count)

/**
 * The review workspace service. It applies the contract's rules and keeps the dockets, cases and ledger; it does not know who
 * a person is or what role they hold. Who may open a docket or add a case is the platform's decision (step 4.8.4); here every
 * change names the person making it, and the panel decides what that person may do on a case. Every change is checked
 * against the contract before it is kept, and written to the ledger. A refused change leaves nothing behind.
 */
export const createReviewWorkspace = ({ now = () => new Date().toISOString(), newId, record = () => {} } = {}) => {
  let counter = 0
  const nextId = newId ?? ((prefix) => `${prefix}-${++counter}`)
  const dockets = new Map()
  const cases = new Map()
  const ledger = []

  const log = (action, subject, actorId, summary) => {
    const entry = Object.freeze({ at: now(), actorId, action, subject, summary })
    ledger.push(entry)
    record(entry)
  }
  const docketOf = (record_) => dockets.get(record_.docketId)
  /** Keeps the next version of a case only when it follows the contract. */
  const commit = (next) => {
    const problems = validateCase(docketOf(next), next)
    if (problems.length > 0) return no('CONTRACT_VIOLATION', { problems })
    cases.set(next.id, next)
    return null
  }
  const find = (caseId) => cases.get(caseId) ?? null
  const chairOf = (case_) => panelOf(docketOf(case_), case_).members.find((member) => member.role === 'chair')?.personId

  const api = Object.freeze({
    /** Opens a docket: a title, a scope, a rubric, a panel with its quorum and the outcomes a decision may take. */
    openDocket({ id = nextId('docket'), title, scope = {}, rubric, panel, outcomes, assistant, actorId }) {
      if (!text(actorId)) return no('ACTOR_REQUIRED')
      if (dockets.has(id)) return no('DOCKET_EXISTS')
      const docket = { id, title, scope, rubric, panel, outcomes, ...(assistant === undefined ? {} : { assistant }) }
      const problems = validateDocket(docket)
      if (problems.length > 0) return no('CONTRACT_VIOLATION', { problems })
      dockets.set(id, copy(docket))
      log('review.docket-opened', id, actorId, title)
      if (artifactsMayReachModel(docket)) log('review.assistant-artifacts-allowed', id, actorId, `approved by ${docket.assistant.approvedBy}`)
      return { ok: true, docketId: id }
    },

    /** Adds a case at intake. A panel override replaces the docket's panel for this case only. The preparer of the subject cannot be on the panel. */
    addCase({ docketId, subject, panelOverride, artifacts = [], actorId }) {
      if (!text(actorId)) return no('ACTOR_REQUIRED')
      if (!dockets.has(docketId)) return no('NOT_FOUND')
      const id = nextId('case')
      const next = { id, docketId, stage: 'intake', subject: copy(subject), recusals: [], sheets: [], scoreViews: [], posts: [], votes: [], artifacts: [], decision: null, ...(panelOverride ? { panelOverride: copy(panelOverride) } : {}) }
      next.artifacts = artifacts.map((artifact) => ({ id: nextId('artifact'), label: artifact.label, visibleTo: [...artifact.visibleTo], content: artifact.content }))
      const refused = commit(next)
      if (refused) return refused
      log('review.case-opened', id, actorId, `${docketId}: ${subject?.type ?? 'subject'}`)
      return { ok: true, caseId: id }
    },

    /** The chair moves a case one stage forward. Leaving scoring needs every eligible sheet or the chair's override. A decision is recorded by decide, not here. */
    advance(caseId, to, { actorId, chairOverride = false } = {}) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      if (actorId !== chairOf(case_)) return no('CHAIR_ONLY')
      if (to === 'decision') return no('USE_DECIDE')
      if (to === 'notice' && !case_.decision) return no('DECISION_MISSING')
      const blocked = canAdvance(docketOf(case_), case_, to, { chairOverride })
      if (blocked) return no(blocked.code)
      const refused = commit({ ...case_, stage: to })
      if (refused) return refused
      log(chairOverride ? 'review.stage-advanced-override' : 'review.stage-advanced', caseId, actorId, `${case_.stage} to ${to}`)
      return { ok: true, stage: to }
    },

    /** A reviewer steps aside, or the chair recuses someone, with a reason. Their sheet and vote are withdrawn and no longer count. */
    recuse(caseId, { personId, reason, actorId }) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      if (actorId !== personId && actorId !== chairOf(case_)) return no('NOT_ALLOWED')
      if (!panelOf(docketOf(case_), case_).members.some((member) => member.personId === personId)) return no('NOT_ON_PANEL')
      if (CASE_STAGES.indexOf(case_.stage) >= CASE_STAGES.indexOf('decision')) return no('TOO_LATE')
      if (!text(reason) || reason.trim().length < REASON_MIN) return no('REASON_REQUIRED')
      if (case_.recusals.some((item) => item.personId === personId)) return no('ALREADY_RECUSED')
      const refused = commit({
        ...case_, recusals: [...case_.recusals, { personId, reason: reason.trim(), at: now() }],
        sheets: case_.sheets.filter((sheet) => sheet.reviewerId !== personId), votes: case_.votes.filter((vote) => vote.voterId !== personId),
      })
      if (refused) return refused
      log('review.recused', caseId, actorId, `${personId} recused`)
      return { ok: true }
    },

    /** An eligible reviewer's score sheet. It can be replaced until the reveal and is hidden from everyone else until then. */
    submitScore(caseId, { reviewerId, scores, comment = '' }) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      if (case_.stage !== 'scoring') return no('NOT_SCORING')
      const docket = docketOf(case_)
      if (!isEligibleReviewer(docket, case_, reviewerId)) return no('NOT_ELIGIBLE')
      const sheet = { reviewerId, rubricVersion: docket.rubric.version, scores: copy(scores), comment: String(comment).slice(0, POST_LIMIT), submittedAt: now() }
      const refused = commit({ ...case_, sheets: [...case_.sheets.filter((item) => item.reviewerId !== reviewerId), sheet] })
      if (refused) return refused
      log('review.score-submitted', caseId, reviewerId, 'Score sheet submitted')
      return { ok: true }
    },

    /** The sheets a person may see. Before the reveal that is their own; each sheet of someone else's they read is logged. */
    readScoreSheets(caseId, viewerId) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      if (!isEligibleReviewer(docketOf(case_), case_, viewerId)) return no('NOT_ELIGIBLE')
      const visible = case_.sheets.filter((sheet) => canViewScoreSheet(case_, sheet, viewerId))
      const others = visible.filter((sheet) => sheet.reviewerId !== viewerId)
      if (others.length > 0) {
        const views = others.map((sheet) => ({ viewerId, sheetAuthorId: sheet.reviewerId, stage: case_.stage }))
        cases.set(caseId, { ...case_, scoreViews: [...case_.scoreViews, ...views] })
        log('review.scores-read', caseId, viewerId, `${others.length} score sheets read`)
      }
      return { ok: true, sheets: copy(visible), hidden: case_.sheets.length - visible.length }
    },

    /** A discussion message. Discussion opens at the reveal, so nobody sees another's scores through it earlier. */
    post(caseId, { authorId, text: message }) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      if (case_.stage !== 'discussion') return no('NOT_DISCUSSING')
      if (!isEligibleReviewer(docketOf(case_), case_, authorId)) return no('NOT_ELIGIBLE')
      if (!text(message) || message.length > POST_LIMIT) return no('POST_INVALID')
      cases.set(caseId, { ...case_, posts: [...case_.posts, { id: nextId('post'), authorId, text: message.trim(), at: now() }] })
      log('review.posted', caseId, authorId, 'Discussion message')
      return { ok: true }
    },

    /** A vote during the discussion. One vote each from an eligible voter, replaceable until the decision. */
    castVote(caseId, { voterId, vote }) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      const docket = docketOf(case_)
      if (case_.stage !== 'discussion') return no('NOT_DISCUSSING')
      if (!eligibleVoters(docket, case_).includes(voterId)) return no('NOT_ELIGIBLE')
      if (!docket.outcomes.includes(vote)) return no('OUTCOME_UNKNOWN')
      cases.set(caseId, { ...case_, votes: [...case_.votes.filter((item) => item.voterId !== voterId), { voterId, vote, at: now() }] })
      log('review.voted', caseId, voterId, 'Vote cast')
      return { ok: true }
    },

    /** The chair records the decision from the votes, with a reason. It needs a quorum, and moves the case to the decision stage. */
    decide(caseId, { actorId, outcome, reason }) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      const docket = docketOf(case_)
      if (actorId !== chairOf(case_) || !isEligibleReviewer(docket, case_, actorId)) return no('CHAIR_ONLY')
      if (case_.stage !== 'discussion') return no('NOT_DISCUSSING')
      const decision = { outcome, reason: typeof reason === 'string' ? reason.trim() : '', votes: copy(case_.votes), by: actorId, at: now() }
      const problems = validateDecision(docket, { ...case_, decision })
      if (problems.length > 0) return no(problems[0].code, { problems, needed: requiredVotes(docket, case_), outcomeFromVotes: outcomeOf(docket, case_, case_.votes) })
      const refused = commit({ ...case_, stage: 'decision', decision })
      if (refused) return refused
      // The reason is evaluation text and stays in the case; the ledger names only the outcome.
      log('review.decided', caseId, actorId, outcome)
      return { ok: true, outcome }
    },

    /** Opens an artifact for a panel member whose panel role may see it. Every open, and every refusal, is logged. */
    openArtifact(caseId, artifactId, personId) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      const artifact = case_.artifacts.find((item) => item.id === artifactId)
      if (!artifact) return no('NOT_FOUND')
      const docket = docketOf(case_)
      const member = panelOf(docket, case_).members.find((item) => item.personId === personId)
      if (!member || !isEligibleReviewer(docket, case_, personId) || !artifact.visibleTo.includes(member.role)) {
        log('review.artifact-refused', caseId, personId, artifact.label)
        return no('NOT_ALLOWED')
      }
      log('review.artifact-opened', caseId, personId, artifact.label)
      return { ok: true, artifact: { id: artifact.id, label: artifact.label, content: artifact.content } }
    },

    getDocket: (id) => (dockets.has(id) ? copy(dockets.get(id)) : null),
    getCase: (id) => (find(id) ? copy(find(id)) : null),
    listDockets: () => [...dockets.values()].map(copy),
    listCases: (docketId) => [...cases.values()].filter((item) => item.docketId === docketId).map(copy),

    /** Cases per stage for a docket, as counts only; any count under five is shown as a floor. */
    progress(docketId) {
      if (!dockets.has(docketId)) return no('NOT_FOUND')
      const mine = [...cases.values()].filter((item) => item.docketId === docketId)
      return { ok: true, total: masked(mine.length), byStage: Object.fromEntries(CASE_STAGES.map((stage) => [stage, masked(mine.filter((item) => item.stage === stage).length)])) }
    },

    /**
     * One case as one person may read it, for the platform: stage, panel, artifact labels (never content), the person's own
     * sheet, the other sheets only after the reveal (each read is logged), the discussion, the vote counts and the decision.
     * Someone off the panel is refused and the refusal is logged. A recused reviewer or the preparer sees the stage and the
     * panel and nothing of the evaluation. No evaluation text is ever written to the ledger.
     */
    readCase(caseId, viewerId) {
      const case_ = find(caseId)
      if (!case_) return no('NOT_FOUND')
      const docket = docketOf(case_)
      const panel = panelOf(docket, case_)
      const member = panel.members.find((item) => item.personId === viewerId)
      if (!member) { log('review.case-refused', caseId, viewerId, 'Not on the panel'); return no('NOT_ALLOWED') }
      const eligible = isEligibleReviewer(docket, case_, viewerId)
      const revealed = CASE_STAGES.indexOf(case_.stage) >= CASE_STAGES.indexOf('reveal')
      const mine = case_.sheets.find((sheet) => sheet.reviewerId === viewerId) ?? null
      const read = eligible && revealed ? api.readScoreSheets(caseId, viewerId) : { ok: true, sheets: mine ? [mine] : [], hidden: eligible ? case_.sheets.length - (mine ? 1 : 0) : 0 }
      const counts = Object.fromEntries(docket.outcomes.map((outcome) => [outcome, 0]))
      for (const vote of case_.votes) if (vote.vote in counts) counts[vote.vote] += 1
      log('review.case-read', caseId, viewerId, case_.stage)
      return {
        ok: true,
        case: copy({
          id: case_.id, docketId: case_.docketId, stage: case_.stage, subject: { type: case_.subject?.type ?? '' }, role: member.role, eligible,
          panel: panel.members.map((item) => ({ personId: item.personId, role: item.role, recused: case_.recusals.some((recusal) => recusal.personId === item.personId) })),
          artifacts: case_.artifacts.map((artifact) => ({ id: artifact.id, label: artifact.label, canOpen: eligible && artifact.visibleTo.includes(member.role) })),
          // What a screen needs to draw the forms: the docket's title and scope, the rubric, the outcomes and the quorum. The reader is on the panel.
          preparer: case_.subject?.preparedBy === viewerId,
          docket: {
            id: docket.id, title: docket.title, scope: docket.scope ?? {},
            rubric: { id: docket.rubric.id, version: docket.rubric.version, criteria: docket.rubric.criteria.map((criterion) => ({ id: criterion.id, label: criterion.label, weight: criterion.weight, scale: { min: criterion.scale.min, max: criterion.scale.max } })) },
            outcomes: [...docket.outcomes],
            quorum: { required: requiredVotes(docket, case_), eligible: eligibleVoters(docket, case_).length },
            artifactsToModel: artifactsMayReachModel(docket),
          },
          myScoreSheet: eligible ? mine : null,
          scoreSheets: eligible ? read.sheets.filter((sheet) => sheet.reviewerId !== viewerId) : [],
          hiddenScoreSheets: eligible ? read.hidden ?? 0 : 0,
          discussion: eligible ? case_.posts : [],
          votes: { counts, mine: eligible ? case_.votes.find((vote) => vote.voterId === viewerId)?.vote ?? null : null },
          decision: eligible || revealed ? case_.decision : null,
        }),
      }
    },

    entries: () => ledger.map(copy),
    validatePanel,
  })
  return api
}
