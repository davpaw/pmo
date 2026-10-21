import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { policyCitation, recordCitation, unique } from './evidence.js'

const POLICY = 'highered.compliance.policy'
const OBLIGATION = 'highered.compliance.obligation'
const CONSENT = 'highered.compliance.consent'
const INCIDENT = 'highered.compliance.incident'
const EVIDENCE_EXPORT = 'highered.compliance.evidence-export'

/** Who may ask for organisation-wide totals or an evidence export. The compliance service checks again. */
const OVERSIGHT_ROLES = Object.freeze(['institution-admin', 'auditor'])

// These mirror the vocabularies in packages/compliance/src/records.js, which the executor enforces.
const CONSENT_ACTIONS = Object.freeze(['grant', 'withdraw'])
const DISCLOSURE_BASES = Object.freeze(['student-consent', 'directory-information', 'school-official', 'health-or-safety-emergency', 'legal-order', 'other'])
const INCIDENT_CATEGORIES = Object.freeze(['privacy', 'security', 'records', 'accessibility', 'other'])
const INCIDENT_SEVERITIES = Object.freeze(['low', 'medium', 'high'])
const HOLD_REASONS = Object.freeze(['litigation', 'audit', 'investigation', 'regulatory', 'other'])
const HOLD_ACTIONS = Object.freeze(['place', 'release'])
const SCOPE = /^[a-z][a-z0-9-]*(:[a-z0-9-]+){0,3}$/
const CLASS = /^[a-z][a-z0-9-]{0,63}$/

const onlyFields = (payload, allowed) => Object.keys(payload).filter((field) => !allowed.includes(field)).map((field) => `${field} is not an allowed field`)
const words = (value, label, max) => {
  const given = typeof value === 'string' ? value.trim() : ''
  if (!given) return [`${label} is required`]
  return given.length > max ? [`${label} must be ${max} characters or fewer`] : []
}
const oneOf = (value, allowed, label) => (allowed.includes(value) ? [] : [`${label} must be one of ${allowed.join(', ')}`])
const listOf = (value, label, { min = 0, max = 20, pattern }) => {
  if (!Array.isArray(value) || value.length < min || value.length > max) return [`${label} must be a list of ${min} to ${max} items`]
  return value.every((item) => typeof item === 'string' && pattern.test(item)) ? [] : [`${label} holds an invalid entry`]
}

/** The steps this agent may prepare. The executor in packages/compliance checks the same shapes again before it acts. */
const consentPayload = (payload) => {
  if (payload.action === 'disclose') {
    return [
      ...onlyFields(payload, ['action', 'studentId', 'recipient', 'purpose', 'records', 'basis', 'consentScope']),
      ...(payload.studentId ? [] : ['studentId is required']),
      ...words(payload.recipient, 'recipient', 200), ...words(payload.purpose, 'purpose', 300),
      ...listOf(payload.records, 'records', { min: 1, pattern: CLASS }),
      ...oneOf(payload.basis, DISCLOSURE_BASES, 'basis'),
      ...(payload.basis === 'student-consent' && !SCOPE.test(String(payload.consentScope ?? '')) ? ['consentScope is required when the basis is student-consent'] : []),
    ]
  }
  return [
    ...onlyFields(payload, ['action', 'scopes']),
    ...oneOf(payload.action, [...CONSENT_ACTIONS, 'disclose'], 'action'),
    ...listOf(payload.scopes, 'scopes', { min: 1, pattern: SCOPE }),
  ]
}

const incidentPayload = (payload) => {
  if (payload.action === 'report') {
    return [
      ...onlyFields(payload, ['action', 'category', 'severity', 'summary', 'studentIds']),
      ...oneOf(payload.category, INCIDENT_CATEGORIES, 'category'), ...oneOf(payload.severity, INCIDENT_SEVERITIES, 'severity'),
      ...words(payload.summary, 'summary', 2000),
      ...listOf(payload.studentIds ?? [], 'studentIds', { max: 200, pattern: /^[A-Za-z0-9][A-Za-z0-9._:@+-]{0,127}$/ }),
    ]
  }
  if (payload.action === 'place_hold') {
    return [
      ...onlyFields(payload, ['action', 'recordClass', 'studentId', 'reason']),
      ...(payload.recordClass || payload.studentId ? [] : ['a hold names a recordClass, a studentId, or both']),
      ...(payload.recordClass && !CLASS.test(payload.recordClass) ? ['recordClass must be a short lower-case name'] : []),
      ...oneOf(payload.reason, HOLD_REASONS, 'reason'),
    ]
  }
  if (payload.action === 'release_hold') return [...onlyFields(payload, ['action', 'holdId']), ...words(payload.holdId, 'holdId', 128)]
  return ['action must be one of report, place_hold, release_hold']
}

const exportPayload = (payload) => [
  ...onlyFields(payload, ['kind', 'range']),
  ...words(payload.kind, 'kind', 80),
  ...words(payload.range?.from, 'range.from', 40), ...words(payload.range?.to, 'range.to', 40),
]

const isOversight = (ctx) => (ctx.intent.subject.roles || []).some((role) => OVERSIGHT_ROLES.includes(role))
const assertOversight = (ctx) => {
  if (!isOversight(ctx)) throw new AgentRuntimeError('ROLE_REQUIRED', `Organisation-wide totals and evidence exports are for ${OVERSIGHT_ROLES.join(' or ')}.`)
}
/** A record changes only inside a proposal about its own person; the executor requires the same. */
const assertSubject = (ctx, studentId) => {
  if (!studentId) throw new AgentRuntimeError('STUDENT_REQUIRED', 'studentId is required.')
  if (ctx.intent.subject.id !== studentId) throw new AgentRuntimeError('SUBJECT_MISMATCH', 'The proposal must be about the person whose record it would change.')
}

/** Read the policies that govern a work unit. Their citations travel with the fragment, so every output names what it relied on. */
const rely = async (ctx, workUnitId) => {
  const { policies } = await ctx.read(POLICY, { workUnitId })
  return {
    policyIds: policies.map((item) => item.id),
    approvers: unique(policies.filter((item) => item.effect === 'require_approval' && item.approverRole).map((item) => item.approverRole)),
  }
}

const prepared = (relied, extra) => ({ proposed: true, policyIds: relied.policyIds, approvers: relied.approvers, ...extra })

/**
 * Compliance. The agent explains policy, reads a person's own obligations, and
 * prepares consent, disclosure, incident, retention-hold and evidence-export
 * requests. It decides nothing: a compliance officer or administrator approves,
 * and the compliance service executes. It cites the policy ids it relied on in
 * every answer, never repeats the free text of an incident, and a disclosure
 * carries the recipient and purpose the log needs and nothing else.
 */
export const complianceAgent = defineAgent({
  id: 'compliance-agent',
  tools: [
    readTool(POLICY, ({ q = '', workUnitId = null } = {}, ctx) => {
      const found = ctx.services.compliance.policies({ q: String(q).slice(0, 100), workUnitId })
      return {
        data: { policies: found.map(({ id, title, effect, approverRole, explanation }) => ({ id, title, effect, approverRole: approverRole || null, explanation })) },
        citations: found.map((item) => policyCitation(item.id, item.title)),
      }
    }),

    // A person reads their own obligations; the subject comes from the intent, never from the request.
    readTool(OBLIGATION, ({ view = 'mine' } = {}, ctx) => {
      if (view === 'completion') {
        assertOversight(ctx)
        const rows = ctx.services.compliance.completion().map(({ obligationId, name, assigned, complete, outstanding, dueAt }) => ({ obligationId, name, assigned, complete, outstanding, dueAt }))
        return { data: { view, obligations: rows }, citations: [recordCitation('compliance:completion', 'Obligation completion totals, no staff named')] }
      }
      if (view !== 'mine') throw new AgentRuntimeError('VIEW_UNKNOWN', 'view must be mine or completion.')
      const subjectId = ctx.intent.subject.id
      const rows = ctx.services.compliance.obligations(subjectId).map(({ obligationId, name, regulation, dueAt, status }) => ({ obligationId, name, regulation, dueAt, status }))
      return { data: { view, obligations: rows }, citations: [recordCitation(`compliance-obligations:${subjectId}`, 'Compliance obligations assigned to this person')] }
    }),

    stepTool(CONSENT, consentPayload),
    stepTool(INCIDENT, incidentPayload),
    stepTool(EVIDENCE_EXPORT, exportPayload),
  ],

  capabilities: {
    /** Explain which policies bear on a question. Proposes nothing. */
    'policy-answer': async (ctx, { q = '', workUnitId = null } = {}) => {
      const matches = await ctx.read(POLICY, { q, workUnitId })
      const relied = await rely(ctx, POLICY)
      const matched = matches.policies.map((item) => item.id)
      return {
        findings: { proposed: false, found: matched.length > 0, matched, policies: matches.policies, policyIds: unique([...matched, ...relied.policyIds]) },
        rationale: matched.length
          ? `${matched.length} polic${matched.length === 1 ? 'y' : 'ies'} bear${matched.length === 1 ? 's' : ''} on this. This explains them; it does not decide anything.`
          : 'No policy on file matches that. This is not a finding that none exists; ask the compliance office.',
      }
    },

    /** A person's own obligations, or, for oversight roles, the organisation's completion totals. Proposes nothing. */
    'obligation-review': async (ctx, { view = 'mine' } = {}) => {
      const relied = await rely(ctx, OBLIGATION)
      const { obligations } = await ctx.read(OBLIGATION, { view })
      if (view === 'completion') {
        const outstanding = obligations.reduce((total, row) => total + row.outstanding, 0)
        return {
          findings: { proposed: false, view, obligations: obligations.length, outstanding, policyIds: relied.policyIds },
          rationale: `${obligations.length} obligations are tracked, with ${outstanding} completions outstanding in total. No individual is named.`,
        }
      }
      const open = obligations.filter((row) => row.status !== 'complete')
      return {
        findings: { proposed: false, view, assigned: obligations.length, outstanding: open.length, outstandingIds: open.map((row) => row.obligationId), policyIds: relied.policyIds },
        rationale: obligations.length ? `${open.length} of ${obligations.length} assigned obligations are not yet complete.` : 'No compliance obligations are assigned.',
      }
    },

    /** Grant or withdraw the requester's own consent. */
    'consent-change': async (ctx, { action, scopes } = {}) => {
      if (!CONSENT_ACTIONS.includes(action)) throw new AgentRuntimeError('ACTION_UNKNOWN', `action must be one of ${CONSENT_ACTIONS.join(', ')}; a disclosure is requested with disclosure-request.`)
      const relied = await rely(ctx, CONSENT)
      ctx.step(CONSENT, { action, scopes }, { summary: `${action === 'withdraw' ? 'Withdraw' : 'Grant'} consent for ${(scopes || []).length} scope${(scopes || []).length === 1 ? '' : 's'}` })
      return { findings: prepared(relied, { action, scopes: [...scopes] }), rationale: `A request to ${action} consent is prepared for a compliance officer to approve. Nothing changes until then.` }
    },

    /** An accounting of a disclosure of the subject's records, for approval before anything is released. */
    'disclosure-request': async (ctx, { studentId, recipient, purpose, records, basis, consentScope = null } = {}) => {
      assertSubject(ctx, studentId)
      const relied = await rely(ctx, CONSENT)
      const payload = { action: 'disclose', studentId, recipient, purpose, records, basis, ...(consentScope ? { consentScope } : {}) }
      ctx.step(CONSENT, payload, { summary: `Disclose ${(records || []).length} record class${(records || []).length === 1 ? '' : 'es'} for ${studentId}` })
      return {
        findings: prepared(relied, { basis, records: [...records] }),
        rationale: `A disclosure of ${(records || []).length} record class${(records || []).length === 1 ? '' : 'es'} on the basis of ${basis} is prepared for approval. It is logged only if it is approved.`,
      }
    },

    /** Report a compliance concern. The summary goes into the step; this answer never repeats it. */
    'report-concern': async (ctx, { category, severity, summary, studentIds = [] } = {}) => {
      const relied = await rely(ctx, INCIDENT)
      ctx.step(INCIDENT, { action: 'report', category, severity, summary, studentIds }, { summary: `Report a ${severity} ${category} concern` })
      return {
        findings: prepared(relied, { category, severity, students: studentIds.length }),
        rationale: `A ${severity} ${category} concern is prepared for a compliance officer to review.`,
      }
    },

    /** Place or release a retention hold, which suspends or resumes disposal of the records it covers. */
    'retention-hold': async (ctx, { action, recordClass = null, studentId = null, reason, holdId } = {}) => {
      if (!HOLD_ACTIONS.includes(action)) throw new AgentRuntimeError('ACTION_UNKNOWN', `action must be one of ${HOLD_ACTIONS.join(', ')}.`)
      if (studentId) assertSubject(ctx, studentId)
      const relied = await rely(ctx, INCIDENT)
      if (action === 'place') {
        ctx.step(INCIDENT, { action: 'place_hold', ...(recordClass ? { recordClass } : {}), ...(studentId ? { studentId } : {}), reason }, { summary: `Place a ${reason} retention hold` })
        return { findings: prepared(relied, { action, reason }), rationale: `A ${reason} retention hold is prepared. Disposal is suspended only once it is approved and placed.` }
      }
      ctx.step(INCIDENT, { action: 'release_hold', holdId }, { summary: `Release retention hold ${holdId}` })
      return { findings: prepared(relied, { action, holdId }), rationale: `Release of hold ${holdId} is prepared. Disposal resumes only once it is approved and released.` }
    },

    /** A reviewer's evidence package: the completion totals it would cover, and the export request for approval. */
    'evidence-package': async (ctx, { kind, range } = {}) => {
      assertOversight(ctx)
      const relied = await rely(ctx, EVIDENCE_EXPORT)
      const { obligations } = await ctx.read(OBLIGATION, { view: 'completion' })
      const outstanding = obligations.reduce((total, row) => total + row.outstanding, 0)
      ctx.step(EVIDENCE_EXPORT, { kind, range: { from: range?.from, to: range?.to } }, { summary: `Export ${kind} audit evidence` })
      return {
        findings: prepared(relied, { kind, range, obligations: obligations.length, outstanding }),
        rationale: `An export of ${kind} evidence is prepared for administrator approval. It holds counts and totals only: no names and no free text.`,
      }
    },
  },
})
