import { THEME_IDS } from '@highered/shared-personalization'
import {
  ADVISOR, ALWAYS_WITHHELD, APPROVER_FOR, CONSENT_SCOPES, DEFAULT_CONSENT, ERRORS, FINANCE, ROLES, ROUTES,
  SCOPE_FIELDS, STUDENT, buildProgramChange, degreeFor, scheduleGroupFor, seedProposals, selectedOptionFor,
} from './data.js'
import {
  DEFAULT_SCENARIO, INTERVENTIONS, LEDGER_FILTERS, POLICIES, RETENTION, appendEntry, assessPolicyChange, buildIntervention, isValidValue,
  normaliseScenario, policyById, reviewersRequired, seedLedger, simulatePolicy, tamperLedger, verifyLedger,
} from './governance.js'
import { createLifecycleActions } from './lifecycle-store.js'
import { DEFAULT_PREFS, SEATS, seedApplications } from './lifecycle.js'

const MAX_UTTERANCE = 280
const RATE_LIMIT = { count: 8, windowMs: 10_000 }

const REQUIRED_SCOPES = Object.freeze({
  'program-change': ['ai-context:registration'],
  status: ['ai-context:registration'],
  left: ['ai-context:registration'],
  owe: ['ai-context:financial'],
  next: ['ai-context:guidance'],
})

/** Where each staff intent lives. */
const STAFF_ROUTE = Object.freeze({ queue: 'inbox', studio: 'studio', audit: 'audit', ops: 'ops', forecast: 'forecast', applications: 'applications', aid: 'aid', enrollment: 'enrollment' })

export const interpret = (text, role = 'student') => {
  const t = String(text || '').toLowerCase()
  if (role === 'admissions' && /applica|review|applicant|waitlist|admit|decision|queue|seat/.test(t)) return 'applications'
  if (role === 'aid' && /aid|package|award|loan|grant|scholarship|queue/.test(t)) return 'aid'
  if (role === 'registrar' && /enroll|hold|registration|matricul|pipeline/.test(t)) return 'enrollment'
  if (role !== 'student') {
    if (/ledger|audit|verify|integrity|retention|access log/.test(t)) return 'audit'
    if (/health|degrad|recover|outage|service|operations|system status/.test(t)) return 'ops'
    if (/forecast|enroll|yield|seat|deposit|admit|scenario/.test(t)) return 'forecast'
    if (/polic|draft|simulat|reviewer|publish|rule/.test(t)) return 'studio'
    if (/need|decision|queue|inbox|approve|pending|waiting/.test(t)) return 'queue'
    return 'unknown'
  }
  if (/switch|change (my )?(major|program)|computer science|transfer to/.test(t)) return 'program-change'
  if (/\b(owe|balance|bill|tuition due|pay)\b/.test(t)) return 'owe'
  if (/where.*request|request.*status|status of/.test(t)) return 'status'
  if (/left|remain|still need|graduat/.test(t)) return 'left'
  return 'next'
}

const scopeLabel = (id) => CONSENT_SCOPES.find((scope) => scope.id === id)?.label || id
const actorLabel = (role) => `${ROLES[role].person} (${ROLES[role].label})`

/** Fields sent to and withheld from the assistant for a set of scopes. */
export const minimizationFor = (scopes) => ({
  sent: [...new Set(scopes.flatMap((scope) => SCOPE_FIELDS[scope]?.sent || []))],
  withheld: [...new Set([...ALWAYS_WITHHELD, ...scopes.flatMap((scope) => SCOPE_FIELDS[scope]?.withheld || [])])],
})

export const nextMoveFor = (state) => {
  if (!state.consent['ai-context:guidance']) {
    return {
      personalised: false,
      title: 'Choose a question to get started',
      detail: 'Personalised ranking is off, so your tasks are not being ordered for you.',
      why: ['Guidance permission is off, so the assistant only sees a generic question.', 'Turn it on in Privacy to get a ranked next step.'],
      scopes: [], action: { label: 'Open Privacy', route: 'trust' },
    }
  }
  const scopes = ['ai-context:guidance', 'ai-context:registration'].filter((scope) => state.consent[scope])
  const pending = state.proposals.find((p) => p.subjectIsYou && p.status === 'pending')
  if (pending) {
    return {
      personalised: true, title: `Your request is with ${ADVISOR.name}`,
      detail: `${pending.title}. A decision is due within ${pending.due}.`,
      why: ['You have an open request that only your advisor can decide.', 'Nothing else is blocked on you until it is decided.'],
      scopes, action: { label: 'View request', route: 'requests' },
    }
  }
  if (!selectedOptionFor(state)) {
    if (scheduleGroupFor(state).generated) {
      return {
        personalised: true, title: 'Choose your Spring Computer Science schedule',
        detail: `${ADVISOR.name} approved your change. Three new options show your Computer Science classes.`,
        why: ['Your advisor approved the program change, so the schedule was generated again for Computer Science.', 'Your earlier Biology options no longer apply.', 'Registration closes in 12 days.'],
        scopes, action: { label: 'Compare options', route: 'schedule' },
      }
    }
    return {
      personalised: true, title: 'Choose your Fall schedule', detail: 'Registration closes Oct 30. Three options fit your rules.',
      why: ['Registration closes in 12 days.', 'Every other task waits on your schedule.', 'You have no holds blocking registration.'],
      scopes, action: { label: 'Compare options', route: 'schedule' },
    }
  }
  return {
    personalised: true, title: 'Check what you owe before Oct 30', detail: 'Your schedule is saved. The balance is the last open item this term.',
    why: ['Payment is due Oct 30.', 'A late balance can place a registration hold.'],
    scopes, action: { label: 'Ask what I owe', ask: 'What do I owe?' },
  }
}

const freshState = (clock, theme) => {
  const ago = (minutes) => new Date(clock().getTime() - minutes * 60_000).toISOString()
  return {
    role: 'student', route: 'home', drawer: null, theme,
    consent: { ...DEFAULT_CONSENT },
    consentHistory: [],
    accessLog: [
      { id: 'log-seed-2', at: ago(4300), actor: 'Financial aid office', what: 'Aid summary', reason: 'Annual aid review', outcome: 'allowed' },
      { id: 'log-seed-1', at: ago(9800), actor: 'Registrar office', what: 'Enrollment record', reason: 'Enrollment verification for spring term', outcome: 'allowed' },
    ],
    proposals: seedProposals(clock),
    answer: null, lastAI: null, selectedOption: null,
    selectedProposalId: null, access: null, flash: null,
    // application workflow
    applications: seedApplications(clock),
    notices: [],
    noticePrefs: { ...DEFAULT_PREFS },
    seatsLeft: SEATS,
    selectedApplicationId: null,
    // governance
    ledger: seedLedger(clock),
    ledgerBackup: null,
    platform: { mode: 'normal', brokenAt: null, recoveredAt: null },
    verification: null,
    auditFilter: 'all',
    retentionPreview: null,
    policies: POLICIES.map((policy) => ({ id: policy.id, value: policy.param.value, version: policy.version })),
    drafts: [],
    // executive
    scenario: { ...DEFAULT_SCENARIO },
  }
}

export const createPilotStore = ({ clock = () => new Date(), theme = 'daylight' } = {}) => {
  let seq = 0
  let state = freshState(clock, THEME_IDS.includes(theme) ? theme : 'daylight')
  let asks = []
  const listeners = new Set()

  const nowIso = () => clock().toISOString()
  const emit = () => listeners.forEach((listener) => listener(state))
  const set = (patch) => { state = { ...state, ...patch }; emit() }
  const fail = (code, patch = {}) => { set(patch); return { ok: false, code } }
  const newId = (prefix) => `${prefix}-${++seq}`
  const updateProposal = (id, change) => state.proposals.map((p) => (p.id === id ? { ...p, ...change(p) } : p))
  const flash = (text, tone = 'ok') => ({ flash: { text, tone, id: newId('flash') } })
  const logAccess = (entry) => ({ accessLog: [{ id: newId('log'), at: nowIso(), actor: `${ADVISOR.name} (${ADVISOR.role})`, ...entry }, ...state.accessLog] })
  const ledgerEntry = (action, subject, summary, extra = {}) => ({
    ledger: appendEntry(state.ledger, { at: nowIso(), actor: extra.actor || actorLabel(state.role), action, subject, summary, restricted: extra.restricted }),
  })

  const degraded = () => state.platform.mode === 'degraded'
  const denied = () => ({ ok: false, code: 'POLICY_DENIED' })
  const refuse = (code) => fail(code, flash(`${ERRORS[code].title}. ${ERRORS[code].message}`, 'warn'))
  const paused = () => refuse('LEDGER_INTEGRITY')
  const reasonOf = (value) => String(value ?? '').trim().slice(0, 500)

  const answerFor = (kind, utterance) => {
    const at = nowIso()
    const scopes = REQUIRED_SCOPES[kind] || []
    const missing = scopes.filter((scope) => !state.consent[scope])
    if (missing.length && kind !== 'next') {
      return { answer: { kind: 'blocked', utterance, code: 'CONSENT_REQUIRED', missing, scopesUsed: [], at }, lastAI: null }
    }
    if (kind === 'next' && missing.length) {
      return {
        answer: { kind: 'generic', utterance, title: 'A general starting point', lines: ['Check for registration holds.', 'Compare schedule options.', 'Review your balance and due dates.'], note: 'Not personalised: guidance permission is off.', scopesUsed: [], at },
        lastAI: { question: 'What should I do next?', ...minimizationFor([]) },
      }
    }
    if (kind === 'program-change') {
      const existing = state.proposals.find((p) => p.subjectIsYou && p.kind === 'program-change' && p.status === 'pending')
      if (!existing && degraded()) {
        return { answer: { kind: 'blocked', utterance, code: 'LEDGER_INTEGRITY', missing: [], scopesUsed: [], at }, lastAI: null }
      }
      const proposal = existing || buildProgramChange({ at, id: newId('prop') })
      return {
        proposal: existing ? null : proposal,
        answer: { kind: 'proposal', utterance, title: existing ? 'You already have this request open' : 'I drafted a request for your advisor', lines: ['I cannot change your program myself. Your advisor decides.', `Graduation: ${proposal.impact.graduation}.`], proposalId: proposal.id, scopesUsed: scopes, at },
        lastAI: { question: utterance, ...minimizationFor(scopes) },
      }
    }
    if (kind === 'status') {
      const mine = state.proposals.filter((p) => p.subjectIsYou)
      const latest = mine[mine.length - 1]
      return {
        answer: {
          kind: 'status', utterance, scopesUsed: scopes, at,
          title: latest ? latest.title : 'No open requests',
          lines: latest ? [statusLine(latest)] : ['You have not asked for anything that needs approval.'],
          proposalId: latest?.id,
        },
        lastAI: { question: utterance, ...minimizationFor(scopes) },
      }
    }
    if (kind === 'owe') {
      return {
        answer: { kind: 'info', utterance, title: `${FINANCE.balance} due ${FINANCE.due}`, lines: [FINANCE.aid], scopesUsed: scopes, at },
        lastAI: { question: utterance, ...minimizationFor(scopes) },
      }
    }
    if (kind === 'left') {
      return {
        answer: { kind: 'info', utterance, title: degreeFor(state).remainingLabel, lines: [degreeFor(state).program, `Finish: ${degreeFor(state).finish}.`], scopesUsed: scopes, at },
        lastAI: { question: utterance, ...minimizationFor(scopes) },
      }
    }
    const move = nextMoveFor(state)
    return {
      answer: { kind: 'info', utterance, title: move.title, lines: [move.detail], action: move.action, scopesUsed: move.scopes, at },
      lastAI: { question: utterance, ...minimizationFor(move.scopes) },
    }
  }

  const staffAnswer = (utterance) => {
    const kind = interpret(utterance, state.role)
    const at = nowIso()
    const base = { kind: 'info', utterance, scopesUsed: [], at }
    if (kind === 'unknown') {
      return { ...base, title: 'Try asking for a screen', lines: ['For example: what needs my decision, show the ledger, is the platform healthy, or show the forecast.'] }
    }
    const route = STAFF_ROUTE[kind]
    const item = ROUTES[state.role].find((entry) => entry.id === route)
    if (!item) return { ...base, title: 'That is not part of your role', lines: ['Your role cannot open that screen. Ask the person who owns it.'] }
    if (kind === 'queue') {
      const count = state.proposals.filter((p) => p.status === 'pending' && p.approverRole === state.role).length
      return { ...base, title: `${count} ${count === 1 ? 'request needs' : 'requests need'} your decision`, lines: ['Oldest due first.'], action: { label: 'Open Decisions', route } }
    }
    return { ...base, title: `Open ${item.label}`, lines: [`This question is answered on the ${item.label} screen.`], action: { label: `Open ${item.label}`, route } }
  }

  const draftById = (id) => state.drafts.find((draft) => draft.id === id)
  const updateDraft = (id, change) => state.drafts.map((draft) => (draft.id === id ? { ...draft, ...change(draft) } : draft))
  const stamp = (draft, label) => [...draft.timeline, { at: nowIso(), label }]
  const currentValue = (policyId) => state.policies.find((entry) => entry.id === policyId)

  const actions = {
    getState: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },

    setRole(role) {
      if (!ROLES[role]) return { ok: false, code: 'UNKNOWN_ROLE' }
      set({ role, route: ROLES[role].landing, drawer: null, answer: null, selectedProposalId: null, selectedApplicationId: null, access: null, flash: null })
      return { ok: true }
    },

    navigate(route) {
      if (!ROUTES[state.role].some((item) => item.id === route)) return { ok: false, code: 'UNKNOWN_ROUTE' }
      set({ route, drawer: null })
      return { ok: true }
    },

    setTheme(theme) {
      if (!THEME_IDS.includes(theme)) return { ok: false, code: 'UNKNOWN_THEME' }
      set({ theme })
      return { ok: true }
    },

    openDrawer(topic, ref = null) { set({ drawer: { topic, ref } }) },
    closeDrawer() { set({ drawer: null }) },
    dismissAnswer() { set({ answer: null }) },
    dismissFlash() { set({ flash: null }) },

    ask(text) {
      const utterance = String(text ?? '').trim().slice(0, MAX_UTTERANCE)
      if (!utterance) return { ok: false, code: 'EMPTY' }
      const nowMs = clock().getTime()
      asks = asks.filter((at) => nowMs - at < RATE_LIMIT.windowMs)
      if (asks.length >= RATE_LIMIT.count) {
        return fail('RATE_LIMITED', { answer: { kind: 'blocked', utterance, code: 'RATE_LIMITED', missing: [], scopesUsed: [], at: nowIso() } })
      }
      asks.push(nowMs)

      if (state.role === 'applicant') {
        set({ answer: lifecycle.applicantAnswer(utterance) })
        return { ok: true }
      }

      if (state.role !== 'student') {
        set({ answer: staffAnswer(utterance) })
        return { ok: true }
      }

      const result = answerFor(interpret(utterance), utterance)
      const patch = { answer: result.answer, lastAI: result.lastAI ?? state.lastAI }
      if (result.proposal) {
        patch.proposals = [...state.proposals, result.proposal]
        Object.assign(patch, ledgerEntry('proposal.created', result.proposal.id, result.proposal.title), flash('Request sent to your advisor'))
      }
      set(patch)
      return { ok: result.answer.kind !== 'blocked', code: result.answer.code }
    },

    toggleConsent(scope) {
      if (!CONSENT_SCOPES.some((item) => item.id === scope)) return { ok: false, code: 'UNKNOWN_SCOPE' }
      const enabled = !state.consent[scope]
      // Turning a permission off only reduces access, so it stays possible while changes are paused.
      if (enabled && degraded()) return paused()
      const answer = !enabled && state.answer?.scopesUsed?.includes(scope) ? null : state.answer
      set({
        consent: { ...state.consent, [scope]: enabled },
        consentHistory: [{ id: newId('consent'), at: nowIso(), scope, enabled }, ...state.consentHistory],
        answer,
        ...(degraded() ? {} : ledgerEntry(enabled ? 'consent.granted' : 'consent.withdrawn', scope, `${scopeLabel(scope)} turned ${enabled ? 'on' : 'off'}`)),
        ...flash(`${scopeLabel(scope)} ${enabled ? 'turned on' : 'turned off'}`, enabled ? 'ok' : 'warn'),
      })
      return { ok: true, enabled }
    },

    chooseOption(id) {
      const option = scheduleGroupFor(state).options.find((item) => item.id === id)
      if (!option) return { ok: false, code: 'UNKNOWN_OPTION' }
      set({ selectedOption: id, ...flash(`Option ${id} saved. You confirm it when registration opens.`) })
      return { ok: true }
    },

    withdrawRequest(id) {
      const target = state.proposals.find((p) => p.id === id && p.subjectIsYou && p.status === 'pending')
      if (!target) return { ok: false, code: 'NOT_PENDING' }
      if (degraded()) return paused()
      set({
        proposals: updateProposal(id, (p) => ({ status: 'withdrawn', timeline: [...p.timeline, { at: nowIso(), label: 'You withdrew this request' }] })),
        ...ledgerEntry('proposal.withdrawn', id, target.title),
        ...flash('Request withdrawn', 'warn'),
      })
      return { ok: true }
    },

    selectProposal(id) {
      const proposal = state.proposals.find((p) => p.id === id)
      if (!proposal) return { ok: false, code: 'NOT_FOUND' }
      if (proposal.approverRole !== state.role) return denied()
      if (degraded()) {
        set({ selectedProposalId: id, access: { proposalId: id, outcome: 'denied', code: 'LEDGER_INTEGRITY' } })
        return { ok: false, code: 'LEDGER_INTEGRITY' }
      }
      if (proposal.subjectIsYou && !state.consent['records-release']) {
        set({
          selectedProposalId: id, access: { proposalId: id, outcome: 'denied', code: 'CONSENT_REQUIRED' },
          ...logAccess({ what: 'Academic plan', reason: 'Reviewing the plan change you requested', outcome: 'denied: no consent' }),
          ...ledgerEntry('access.denied', id, 'Student has not allowed staff record access'),
        })
        return { ok: false, code: 'CONSENT_REQUIRED' }
      }
      set({
        selectedProposalId: id, access: { proposalId: id, outcome: 'allowed', code: null },
        ...(proposal.subjectIsYou ? logAccess({ what: 'Academic plan', reason: 'Reviewing the plan change you requested', outcome: 'allowed' }) : {}),
        ...ledgerEntry('access.granted', id, `Opened: ${proposal.title}`),
      })
      return { ok: true }
    },

    decide(id, decision, reason) {
      const proposal = state.proposals.find((p) => p.id === id)
      if (!proposal || proposal.approverRole !== state.role) return denied()
      if (!['approve', 'reject'].includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
      if (proposal.status !== 'pending') return { ok: false, code: 'NOT_PENDING' }
      if (degraded()) return paused()
      const why = reasonOf(reason)
      if (why.length < 3) return fail('ACCESS_REASON_REQUIRED', { flash: flash('A reason is required to decide.', 'warn').flash })
      const decider = ROLES[state.role].person
      if (proposal.subjectIsYou && !state.consent['records-release']) {
        set({
          proposals: updateProposal(id, (p) => ({ status: 'closed', closedReason: 'CONSENT_WITHDRAWN', timeline: [...p.timeline, { at: nowIso(), label: 'Closed: the student withdrew staff record access' }] })),
          ...logAccess({ what: 'Academic plan', reason: why, outcome: 'denied: no consent' }),
          ...ledgerEntry('proposal.closed', id, 'Closed: student withdrew staff record access'),
          ...flash('Closed: the student withdrew consent.', 'warn'),
        })
        return { ok: false, code: 'CONSENT_WITHDRAWN' }
      }
      const approved = decision === 'approve'
      set({
        proposals: updateProposal(id, (p) => ({
          status: approved ? 'approved' : 'rejected',
          decision: { by: decider, decision, reason: why, at: nowIso() },
          timeline: [
            ...p.timeline,
            { at: nowIso(), label: `${decider} ${approved ? 'approved' : 'declined'} this request` },
            ...(approved && p.kind === 'program-change' ? [{ at: nowIso(), label: 'Schedule options generated for Computer Science B.S.' }] : []),
          ],
        })),
        ...(proposal.subjectIsYou ? logAccess({ what: `Decision recorded: ${approved ? 'approved' : 'declined'}`, reason: why, outcome: 'allowed' }) : {}),
        ...ledgerEntry(approved ? 'proposal.approved' : 'proposal.declined', id, `${proposal.title}: ${why}`),
        ...flash(approved
          ? (proposal.kind === 'program-change' ? 'Approved. New Computer Science schedule options were generated for the student.' : 'Approved. The requester is notified.')
          : 'Declined. The requester sees your reason.'),
      })
      return { ok: true }
    },

    /* ---------- Policy studio ---------- */

    createDraft(policyId, value) {
      if (state.role !== 'policy') return denied()
      const policy = policyById(policyId)
      if (!policy) return { ok: false, code: 'NOT_FOUND' }
      if (degraded()) return paused()
      const next = Number(value)
      const current = currentValue(policyId)
      if (!isValidValue(policy, next)) return refuse('OUT_OF_RANGE')
      if (next === current.value) return refuse('NO_CHANGE')
      if (state.drafts.some((draft) => draft.policyId === policyId && ['draft', 'simulated', 'in-review', 'approved'].includes(draft.status))) return refuse('DRAFT_EXISTS')
      const draft = {
        id: newId('draft'), policyId, baseVersion: current.version, currentValue: current.value, newValue: next,
        authorRole: 'policy', status: 'draft', simulation: null, assessment: null, required: null, approvals: [], rejection: null,
        timeline: [{ at: nowIso(), label: `${ROLES.policy.person} started a draft: ${policy.param.label} ${current.value} to ${next}` }],
      }
      set({ drafts: [...state.drafts, draft], ...ledgerEntry('policy.draft', policyId, `${policy.name}: ${current.value} to ${next} ${policy.param.unit}`), ...flash('Draft started. Simulate it next.') })
      return { ok: true, id: draft.id }
    },

    setDraftValue(id, value) {
      if (state.role !== 'policy') return denied()
      const draft = draftById(id)
      if (!draft) return { ok: false, code: 'NOT_FOUND' }
      if (!['draft', 'simulated'].includes(draft.status)) return refuse('NOT_READY')
      if (degraded()) return paused()
      const policy = policyById(draft.policyId)
      const next = Number(value)
      if (!isValidValue(policy, next)) return refuse('OUT_OF_RANGE')
      if (next === draft.currentValue) return refuse('NO_CHANGE')
      set({
        drafts: updateDraft(id, (d) => ({ newValue: next, status: 'draft', simulation: null, assessment: null, required: null, timeline: stamp(d, `Value changed to ${next}. The simulation must be run again.`) })),
        ...flash('Value saved. Run the simulation again.', 'warn'),
      })
      return { ok: true }
    },

    simulateDraft(id) {
      if (state.role !== 'policy') return denied()
      const draft = draftById(id)
      if (!draft) return { ok: false, code: 'NOT_FOUND' }
      if (!['draft', 'simulated'].includes(draft.status)) return refuse('NOT_READY')
      if (degraded()) return paused()
      const policy = policyById(draft.policyId)
      const simulation = simulatePolicy(policy, draft.currentValue, draft.newValue)
      const required = reviewersRequired(policy, simulation)
      const assessment = assessPolicyChange(policy, draft.currentValue, draft.newValue)
      set({
        drafts: updateDraft(id, (d) => ({ status: 'simulated', simulation, assessment, required, timeline: stamp(d, `Simulated on ${simulation.total} past cases: ${simulation.changed} would change${assessment.blocking ? '. A safeguard check failed.' : ''}`) })),
        ...ledgerEntry('policy.simulated', draft.policyId, `${simulation.direction} change, ${simulation.changed} of ${simulation.total} past cases differ${assessment.blocking ? '; safeguard check failed' : ''}`),
        ...flash(assessment.blocking ? 'Simulation done. A safeguard check failed, so this cannot go to review.' : `Simulation done. ${required} ${required === 1 ? 'reviewer' : 'reviewers'} needed.`, assessment.blocking ? 'warn' : undefined),
      })
      return { ok: true }
    },

    submitDraft(id) {
      if (state.role !== 'policy') return denied()
      const draft = draftById(id)
      if (!draft) return { ok: false, code: 'NOT_FOUND' }
      if (draft.status !== 'simulated' || draft.simulation?.newValue !== draft.newValue) return refuse(draft.status === 'draft' ? 'NOT_SIMULATED' : 'NOT_READY')
      if (draft.assessment?.blocking) return refuse('INVARIANT_VIOLATION')
      if (degraded()) return paused()
      set({
        drafts: updateDraft(id, (d) => ({ status: 'in-review', timeline: stamp(d, 'Submitted for review') })),
        ...ledgerEntry('policy.submitted', draft.policyId, `Submitted: needs ${draft.required} ${draft.required === 1 ? 'reviewer' : 'reviewers'}`),
        ...flash('Submitted for review'),
      })
      return { ok: true }
    },

    reviewDraft(id, decision, note) {
      if (!['registrar', 'admin'].includes(state.role)) return refuse('SEPARATION_OF_DUTIES')
      if (!['approve', 'reject'].includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
      const draft = draftById(id)
      if (!draft) return { ok: false, code: 'NOT_FOUND' }
      if (draft.status !== 'in-review') return refuse('NOT_READY')
      if (degraded()) return paused()
      if (draft.approvals.some((entry) => entry.role === state.role)) return refuse('ALREADY_REVIEWED')
      const why = reasonOf(note)
      if (why.length < 3) return fail('ACCESS_REASON_REQUIRED', { flash: flash('A reason is required to review.', 'warn').flash })
      const reviewer = ROLES[state.role].person
      const policy = policyById(draft.policyId)
      if (decision === 'reject') {
        set({
          drafts: updateDraft(id, (d) => ({ status: 'rejected', rejection: { role: state.role, by: reviewer, note: why }, timeline: stamp(d, `${reviewer} rejected: ${why}`) })),
          ...ledgerEntry('policy.rejected', draft.policyId, `${policy.name}: ${why}`),
          ...flash('Rejected. The author sees your reason.', 'warn'),
        })
        return { ok: true }
      }
      const approvals = [...draft.approvals, { role: state.role, by: reviewer, note: why, at: nowIso() }]
      const complete = approvals.length >= draft.required
      set({
        drafts: updateDraft(id, (d) => ({
          approvals, status: complete ? 'approved' : 'in-review',
          timeline: stamp(d, `${reviewer} approved (${approvals.length} of ${draft.required}): ${why}`),
        })),
        ...ledgerEntry('policy.reviewed', draft.policyId, `${policy.name}: approval ${approvals.length} of ${draft.required}`),
        ...flash(complete ? 'All reviews are in. The author can publish.' : `Approval recorded. ${draft.required - approvals.length} more needed.`),
      })
      return { ok: true }
    },

    publishDraft(id) {
      if (state.role !== 'policy') return denied()
      const draft = draftById(id)
      if (!draft) return { ok: false, code: 'NOT_FOUND' }
      if (draft.status !== 'approved') return refuse('NOT_READY')
      if (degraded()) return paused()
      const current = currentValue(draft.policyId)
      if (current.version !== draft.baseVersion) return refuse('STALE_DRAFT')
      const policy = policyById(draft.policyId)
      set({
        policies: state.policies.map((entry) => (entry.id === draft.policyId ? { ...entry, value: draft.newValue, version: entry.version + 1 } : entry)),
        drafts: updateDraft(id, (d) => ({ status: 'published', timeline: stamp(d, `Published as version ${current.version + 1}`) })),
        ...ledgerEntry('policy.published', draft.policyId, `${policy.name} set to ${draft.newValue} ${policy.param.unit} (version ${current.version + 1})`),
        ...flash(`Published. ${policy.name} is now version ${current.version + 1}.`),
      })
      return { ok: true }
    },

    /* ---------- Audit ---------- */

    verifyLedger() {
      if (!['auditor', 'admin'].includes(state.role)) return denied()
      const result = verifyLedger(state.ledger)
      const patch = { verification: { ...result, at: nowIso() } }
      if (!result.ok && !degraded()) {
        patch.platform = { ...state.platform, mode: 'degraded', brokenAt: result.brokenAt }
        Object.assign(patch, flash(`Integrity check failed at entry ${result.brokenAt}. Changes are paused.`, 'warn'))
      } else {
        Object.assign(patch, flash(result.ok ? `Chain verified: ${result.length} entries.` : `Still failing at entry ${result.brokenAt}.`, result.ok ? 'ok' : 'warn'))
      }
      set(patch)
      return { ok: result.ok, code: result.ok ? undefined : 'LEDGER_INTEGRITY', brokenAt: result.brokenAt }
    },

    setAuditFilter(filter) {
      if (!LEDGER_FILTERS.includes(filter)) return { ok: false, code: 'UNKNOWN_FILTER' }
      set({ auditFilter: filter })
      return { ok: true }
    },

    previewRetention() {
      if (state.role !== 'auditor') return denied()
      set({
        retentionPreview: { at: nowIso(), items: RETENTION.map((item) => ({ id: item.id, restricted: Boolean(item.restricted), expiring: item.expiring })) },
        ...flash('Preview only. Nothing was deleted.'),
      })
      return { ok: true }
    },

    /* ---------- Operations ---------- */

    injectFault() {
      if (state.role !== 'admin') return denied()
      if (degraded()) return { ok: false, code: 'NOT_READY' }
      const tampered = tamperLedger(state.ledger)
      const result = verifyLedger(tampered)
      set({
        ledgerBackup: state.ledger, ledger: tampered,
        platform: { ...state.platform, mode: 'degraded', brokenAt: result.brokenAt },
        verification: { ...result, at: nowIso() },
        ...flash(`Demo fault injected. The integrity check failed at entry ${result.brokenAt}.`, 'warn'),
      })
      return { ok: true }
    },

    recover(reason) {
      if (state.role !== 'admin') return denied()
      if (!degraded()) return { ok: false, code: 'NOT_READY' }
      const why = reasonOf(reason)
      if (why.length < 3) return fail('ACCESS_REASON_REQUIRED', { flash: flash('A reason is required to recover.', 'warn').flash })
      const restored = state.ledgerBackup || state.ledger
      const ledger = appendEntry(restored, { at: nowIso(), actor: actorLabel('admin'), action: 'platform.recovered', subject: 'ledger', summary: `Recovered from backup: ${why}` })
      const result = verifyLedger(ledger)
      set({
        ledger, ledgerBackup: null,
        platform: { mode: result.ok ? 'normal' : 'degraded', brokenAt: result.brokenAt, recoveredAt: nowIso() },
        verification: { ...result, at: nowIso() },
        ...flash(result.ok ? 'Recovered. Changes are allowed again.' : 'Recovery failed. The chain is still broken.', result.ok ? 'ok' : 'warn'),
      })
      return { ok: result.ok }
    },

    /* ---------- Executive ---------- */

    setScenario(field, value) {
      if (state.role !== 'executive') return denied()
      if (!['aidPct', 'outreach', 'sections'].includes(field)) return { ok: false, code: 'UNKNOWN_FIELD' }
      set({ scenario: normaliseScenario({ ...state.scenario, [field]: Number(value) }) })
      return { ok: true }
    },

    proposeIntervention(id) {
      if (state.role !== 'executive') return denied()
      const intervention = INTERVENTIONS.find((item) => item.id === id)
      if (!intervention) return { ok: false, code: 'NOT_FOUND' }
      if (degraded()) return paused()
      if (state.proposals.some((p) => p.interventionId === id && p.status === 'pending')) return refuse('ALREADY_PROPOSED')
      const proposal = buildIntervention(intervention, { at: nowIso(), id: newId('prop') })
      set({
        proposals: [...state.proposals, proposal],
        ...ledgerEntry('proposal.created', proposal.id, proposal.title),
        ...flash(`Sent to the ${ROLES[APPROVER_FOR.capacity].label.toLowerCase()} for a decision`),
      })
      return { ok: true, id: proposal.id }
    },

    reset() {
      asks = []
      state = freshState(clock, state.theme)
      emit()
    },
  }
  const lifecycle = createLifecycleActions({
    get: () => state, set, flash, fail, refuse, paused, degraded, denied, nowIso, newId, reasonOf, actor: () => actorLabel(state.role),
  })
  Object.assign(actions, lifecycle)
  return actions
}

export const statusLine = (proposal) => {
  const approver = ROLES[proposal.approverRole]?.person || ADVISOR.name
  switch (proposal.status) {
    case 'pending': return `With ${approver}. A decision is due within ${proposal.due}.`
    case 'approved': return `Approved by ${proposal.decision?.by || approver}.`
    case 'rejected': return `Declined by ${proposal.decision?.by || approver}: ${proposal.decision?.reason || 'no reason recorded'}`
    case 'withdrawn': return 'You withdrew this request.'
    case 'closed': return 'Closed because staff record access was turned off.'
    default: return proposal.status
  }
}

export { STUDENT }
