/**
 * Findings of the FERPA and HIPAA review of the platform (plan step 3.5.1).
 *
 * The review is automated and read the code, not a running deployment. It is
 * not legal sign-off: the retention periods marked `policy` are institutional
 * decisions, and state schedules and legal holds override them.
 *
 * Every finding names a severity, an owner and at least one plan step that
 * carries the remedy. The test beside this file checks that those steps exist
 * in the plan and that the evidence paths exist in the repository.
 */

export const REVIEW_STEP = '3.5.1'
export const REVIEWED_ON = '2026-10-21'

export const SEVERITIES = Object.freeze(['critical', 'high', 'medium', 'low'])
export const REGULATIONS = Object.freeze(['FERPA', 'HIPAA', 'both', 'consent'])
export const OWNERS = Object.freeze(['platform engineering', 'registrar', 'compliance officer', 'security officer', 'institution IT', 'institutional counsel'])

const finding = (id, severity, regulation, owner, title, evidence, remedy, planSteps, { verified = true } = {}) => Object.freeze({
  id, severity, regulation, owner, title, evidence: Object.freeze(evidence), remedy, planSteps: Object.freeze(planSteps), verified, status: 'open',
})

export const FINDINGS = Object.freeze([
  finding('F-01', 'high', 'FERPA', 'registrar', 'No record of disclosures exists (34 CFR 99.32)',
    ['src/contracts/gw-mcp-work-units.js:172', 'packages/platform-server/src/test-harness.js:22', 'packages/student-records/src/service.js:18'],
    'Write a disclosure log entry for every release, and apply a production consent policy to the disclosure unit.', ['3.5.2']),
  finding('F-02', 'high', 'consent', 'compliance officer', 'Consent is a flat list of scopes with no recipient, purpose, expiry or proxy',
    ['packages/platform-server/src/consent-store.js:48', 'packages/platform-server/src/auth.js:53'],
    'Record consent as a signed authorization naming recipient, purpose, records covered and expiry, and add a proxy role that works only within it.', ['3.5.2', '3.5.7']),
  finding('F-03', 'high', 'both', 'platform engineering', 'Only one workspace is segregated',
    ['packages/platform-server/src/api.js:32', 'packages/platform-server/src/api.js:181', 'packages/platform-server/src/api.js:191'],
    'Segregate aid, support, records, dorms and safety the way student-health is, and show administrators and auditors counts, not subjects.', ['3.5.3']),
  finding('F-04', 'high', 'both', 'platform engineering', 'The audit ledger and event feed bypass the health segregation',
    ['packages/proposals/src/proposal-service.js:323', 'packages/proposals/src/proposal-service.js:452', 'packages/proposals/src/proposal-service.js:463', 'packages/platform-server/src/api.js:362'],
    'Keep identifiers and codes in ledger payloads and hide restricted-workspace content from the feeds.', ['3.5.4', '3.3.2']),
  finding('F-05', 'medium', 'FERPA', 'platform engineering', 'Personal text in the ledger cannot be corrected or removed',
    ['packages/platform-server/src/retention.js:8', 'packages/platform-server/src/retention.js:19'],
    'Keep free text in a separate redactable store and only its hash in the chain (amendment, 99.20).', ['3.5.4']),
  finding('F-06', 'high', 'FERPA', 'registrar', 'Cross-student access is role-only, with a typed reason',
    ['packages/platform-server/src/api.js:148', 'packages/platform-server/src/auth.js:109'],
    'Check an advisee or caseload assignment before a cross-student read (legitimate educational interest, 99.31(a)(1)).', ['3.5.3']),
  finding('F-07', 'medium', 'both', 'security officer', 'The administrator reaches most protected data, and health staff also hold support',
    ['packages/platform-server/src/auth.js:93', 'packages/platform-server/src/auth.js:103', 'packages/platform-server/src/api.js:195'],
    'Review the administrator role against each protected workspace and separate treatment access from counselling-adjacent access.', ['3.5.3']),
  finding('F-08', 'high', 'both', 'platform engineering', 'Free text sent to a model is redacted by pattern only',
    ['packages/platform-server/src/api.js:292', 'packages/model-gateway/src/understand.js:13'],
    'Gate free text on the student\u2019s consent and a sensitivity check; patterns cannot find names, diagnoses or aid detail.', ['3.5.8']),
  finding('F-09', 'medium', 'both', 'platform engineering', 'The AIRouter context builder does not inspect free text in history; the live call is not yet wired',
    ['src/contracts/ai-context.js:8', 'src/contracts/ai-context.js:33'],
    'Inspect history before the live call is connected, and prove it with canary values.', ['3.6.2', '3.5.8']),
  finding('F-10', 'high', 'both', 'institution IT', 'No school-official arrangement or business associate agreement is recorded for a model provider',
    ['packages/model-gateway/src/config.js:1'],
    'Record an agreement reference per provider in setup and send no student text to a provider without one.', ['3.5.8'], { verified: false }),
  finding('F-11', 'medium', 'both', 'platform engineering', 'A service can post an arbitrary event payload into the ledger',
    ['packages/platform-server/src/api.js:346'],
    'Validate event payload fields against an allowlist.', ['3.5.4', '3.3.2']),
  finding('F-12', 'high', 'both', 'registrar', 'Several stored record classes have no retention rule or disposal job',
    ['packages/platform-server/src/retention.js:16', 'packages/platform-server/src/retention.js:24', 'packages/platform-server/src/retention.js:35'],
    'Give every stored class a rule or an explicit keep rule, take the approved schedule from the records officer and add a reviewed disposal job.', ['3.5.5']),
  finding('F-13', 'medium', 'FERPA', 'registrar', 'Imported student, grade, aid and charge data stays indefinitely and has no per-person removal',
    ['packages/platform-server/src/data-import.js:1', 'packages/platform-server/src/api.js:415'],
    'Expire staged rows, allow removal of a person\u2019s imported rows and limit each entity to named roles.', ['3.5.5', '4.5.3']),
  finding('F-14', 'high', 'both', 'institution IT', 'No encryption at rest, no backup or erasure procedure; protected classes share one directory',
    ['packages/platform-server/src/file-storage.js:26', 'packages/platform-server/src/file-storage.js:110', 'packages/platform-server/src/api.js:136'],
    'Choose the durable store with encryption and backup in mind and separate the protected classes.', ['3.2.4', '3.2.5'], { verified: false }),
  finding('F-15', 'medium', 'FERPA', 'platform engineering', 'A person cannot delete their own server-held hand-off values',
    ['packages/platform-server/src/state-store.js:40', 'packages/platform-server/src/state-store.js:83', 'scripts/serve-platform.mjs:8'],
    'Allow deletion on request and at account closure.', ['3.5.5']),
  finding('F-16', 'medium', 'both', 'security officer', 'Sessions have no idle timeout and dev tokens are printed at start-up',
    ['scripts/serve-platform.mjs:212', 'packages/platform-server/src/auth.js:18', 'packages/platform-server/src/sign-in.js:103'],
    'Add an idle timeout and stop printing tokens outside local mode.', ['3.4.2', '3.5.10']),
  finding('F-17', 'medium', 'both', 'platform engineering', 'Browser storage holds protected data with no sensitivity class, lifetime or sign-out clearing',
    ['packages/demo-state/src/storage-registry.js:47', 'packages/demo-state/src/storage-registry.js:165', 'packages/file-ingestion-manager/src/main.js:792'],
    'Classify each key and clear protected keys at sign-out and after an idle period.', ['3.5.9', '3.3.1']),
  finding('F-18', 'medium', 'both', 'security officer', 'Audit signing is optional and the browser log loses writes silently',
    ['scripts/serve-platform.mjs:150', 'packages/demo-state/src/audit-log.js:168'],
    'Refuse to start in production without the signing key and surface a failed browser write.', ['3.5.10']),
  finding('F-19', 'medium', 'FERPA', 'registrar', 'No directory-information designation or opt-out was found (99.37)',
    ['src/contracts/gw-mcp-work-units.js:158'],
    'Define the designated fields, honour opt-outs and make the directory unit read only those fields.', ['3.5.6'], { verified: false }),
  finding('F-20', 'high', 'HIPAA', 'institutional counsel', 'Whether clinic records are FERPA treatment records or HIPAA records is undecided',
    ['packages/student-health/src/handlers.js:1'],
    'Decide the legal status before health handlers are built, then apply minimum-necessary and agreement evidence.', ['4.6.1'], { verified: false }),
  finding('F-21', 'medium', 'both', 'compliance officer', 'The compliance agent is a registry entry and its package is a read-only projection',
    ['src/contracts/agent.js:47', 'packages/compliance/src/index.js:1'],
    'Define the agent and its handlers over the disclosure log and consent store.', ['1.5.4', '3.5.2']),
  finding('F-22', 'medium', 'consent', 'compliance officer', 'Only one production consent policy exists',
    ['src/contracts/services-policies.js:14', 'packages/platform-server/src/api.js:396'],
    'Express records release, aid disclosure and health sharing as policies (G-006).', ['3.5.2']),
  finding('F-23', 'low', 'both', 'security officer', 'The auditor reads grade, aid and reason text from the platform feeds',
    ['packages/platform-server/src/api.js:362', 'packages/platform-server/src/api.js:377'],
    'Give compliance review a view without personal content.', ['3.5.3', '3.5.4']),
])

/**
 * Record classes, the window the code states today, and the window the review
 * recommends. `basis` is `law` where a regulation sets it and `policy` where
 * it is the institution's decision. Nothing here is an approved schedule.
 */
const record = (id, name, current, recommended, basis, rule, decidedBy) => Object.freeze({
  id, name, current: Object.freeze(current), recommended: Object.freeze(recommended), basis, rule, decidedBy,
})
const NONE = { window: 'none stated', years: null }

export const RECORD_CLASSES = Object.freeze([
  record('proposals.terminal', 'Proposals that have finished', { window: '3 years, then redact personal fields', years: 3 }, { window: '3 years after the last status change, then redact free text', years: 3 }, 'policy', 'Institutional records schedule', 'registrar'),
  record('proposals.open', 'Proposals approved, executed or still open', NONE, { window: '3 years after the last status change', years: 3 }, 'policy', 'Institutional records schedule', 'registrar'),
  record('audit', 'Audit ledger entries', { window: '7 years, archive only', years: 7 }, { window: '7 years minimum, longer for the disclosure part while the education record exists', years: 7 }, 'law', 'FERPA 34 CFR 99.32; HIPAA 45 CFR 164.316(b)(2) is 6 years where it applies', 'compliance officer'),
  record('events', 'Domain events', { window: '7 years, archive', years: 7 }, { window: '7 years; move payload text out so it can be redacted', years: 7 }, 'policy', 'Follows the audit ledger', 'registrar'),
  record('consent', 'Consent records', { window: '7 years, archive', years: 7 }, { window: 'life of the education record, and 6 years for a HIPAA authorization', years: null }, 'law', 'FERPA 99.32; HIPAA 45 CFR 164.508 and 164.316', 'compliance officer'),
  record('disclosure.log', 'Record of disclosures', { window: 'does not exist', years: null }, { window: 'as long as the education record is kept', years: null }, 'law', 'FERPA 34 CFR 99.32(a)(2)', 'registrar'),
  record('access.log', 'Access log entries shown to the student', { window: 'same as audit', years: 7 }, { window: 'same as audit', years: 7 }, 'law', 'FERPA 34 CFR 99.32', 'compliance officer'),
  record('policy.history', 'Published policy versions', { window: 'keep', years: null }, { window: 'keep', years: null }, 'policy', 'Needed to explain any past decision', 'compliance officer'),
  record('uploads', 'Uploaded files and import batches', { window: '365 days in the browser, manual purge', years: 1 }, { window: 'delete 90 days after publish; staged rows expire after 30 days', years: null }, 'policy', 'Institutional records schedule', 'institution IT'),
  record('sessions', 'Sign-in sessions', { window: '8 hours, in memory', years: null }, { window: '8 hours absolute with a 30 minute idle timeout for staff', years: null }, 'policy', 'Security practice', 'security officer'),
  record('health', 'Health and counselling records', NONE, { window: 'set by counsel: treatment record or HIPAA, with state medical-record law', years: null }, 'law', 'HIPAA 45 CFR 164.316(b)(2) covers documentation, not the record; state law unverified', 'institutional counsel'),
  record('aid', 'Financial aid records', NONE, { window: '3 years after the end of the award year', years: 3 }, 'law', '34 CFR 668.24', 'registrar'),
  record('education', 'Education records (grades, transcripts)', NONE, { window: 'transcripts permanent; others per the institution schedule', years: null }, 'policy', 'Institutional schedule with a state schedule (unverified)', 'registrar'),
  record('directory', 'Directory information', NONE, { window: 'per the annual FERPA notice and opt-outs', years: null }, 'law', 'FERPA 34 CFR 99.37', 'registrar'),
  record('handoffs', 'Per-person server state and hand-offs', NONE, { window: 'delete on request and at account closure', years: null }, 'policy', 'Institutional policy', 'platform engineering'),
  record('browser', 'Browser storage', NONE, { window: 'clear protected keys at sign-out', years: null }, 'policy', 'Security practice', 'platform engineering'),
])

/** Findings that name a given plan step. */
export const findingsForStep = (stepId) => FINDINGS.filter((item) => item.planSteps.includes(stepId))

/** Findings grouped by severity, most severe first. */
export const findingsBySeverity = () => SEVERITIES.map((severity) => ({ severity, findings: FINDINGS.filter((item) => item.severity === severity) })).filter((group) => group.findings.length)

/** Record classes that store data today and state no window. */
export const classesWithoutWindow = () => RECORD_CLASSES.filter((item) => item.current.window === 'none stated').map((item) => item.id)

/** Plan step ids that carry at least one finding. */
export const stepsCarryingFindings = () => [...new Set(FINDINGS.flatMap((item) => item.planSteps))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
