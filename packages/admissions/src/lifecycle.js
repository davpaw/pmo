import { LIFECYCLE_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
const refuse = code => { throw Object.assign(new Error(code), { code }) }
const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200
// The office sees evidence references; everyone else (the applicant, a registrar, an advisor) gets the facts without them.
const OFFICE_ROLES = ['admissions-reader', 'admissions-director']
const inOffice = actor => (actor?.roles || []).some(role => OFFICE_ROLES.includes(role))
const stage = row => row.decision === 'admit' ? 'admitted' : row.decision === 'deny' ? 'denied' : row.decision === 'waitlist' ? 'waitlisted' : 'in-review'

/** The office owns these records; imported snapshots are never edited in place. */
export const createAdmissionsLifecycleOwner = ({ createStore, criteria = {}, ...options }) => {
  const units = LIFECYCLE_DECISION_UNITS.filter(unit => unit.moduleId === 'admissions')
  const store = createStore({ ...options, owner: 'admissions-lifecycle', workspace: 'admissions', units })
  const application = (tables, subject) => (tables.applications || []).find(row => row.prospectId === subject)
  const officeView = row => ({ found: true, applicationId: row.id, term: row.term, intendedMajor: row.intendedMajor, stage: stage(row), submittedAt: row.submittedAt, documents: row.documents || [], decision: row.decision || null, interview: row.interview || null, appeal: row.appeal || null, revision: store.revision(row) })
  const publicView = row => { const { documents, interview, appeal, ...rest } = officeView(row); return { ...rest, documentCount: documents.length, interview: interview ? { scheduledAt: interview.scheduledAt, status: interview.status } : null, appeal: appeal ? { status: appeal.status, at: appeal.at } : null } }
  const view = (row, actor) => inOffice(actor) ? officeView(row) : publicView(row)
  const actionHandlers = Object.fromEntries(units.map(unit => [unit.id, call => store.execute(call, ({ tables, payload, subject, at }) => {
    let row = application(tables, subject)
    if (unit.id.endsWith('.application-submit')) {
      if (row) refuse('APPLICATION_EXISTS')
      if (payload.expectedRevision !== 'absent') refuse('STALE_LIFECYCLE_RECORD')
      if (![payload.term, payload.intendedMajor, payload.evidenceRef].every(text)) refuse('APPLICATION_INPUT_REQUIRED')
      if (!(tables.terms || []).some(term => term.id === payload.term || term.term_code === payload.term)) refuse('TERM_NOT_LOADED')
      row = { id: `application-${store.revision({ subject, term: payload.term }).slice(0, 24)}`, prospectId: subject, term: payload.term, intendedMajor: payload.intendedMajor, submittedAt: at, evidenceRef: payload.evidenceRef, documents: [], decision: null }
    } else {
      if (!row || (payload.applicationId && payload.applicationId !== row.id)) refuse('APPLICATION_NOT_FOUND')
      if (payload.expectedRevision !== store.revision(row)) refuse('STALE_LIFECYCLE_RECORD')
      row = structuredClone(row)
      if (unit.id.endsWith('.document-submission')) {
        if (!text(payload.evidenceRef)) refuse('EVIDENCE_REQUIRED')
        row.documents = [...new Set([...(row.documents || []), payload.evidenceRef])]
      } else if (unit.id.endsWith('.decision')) {
        if (!['admit', 'deny', 'waitlist', 'request-info'].includes(payload.decision)) refuse('DECISION_INVALID')
        row.decision = payload.decision; row.decidedAt = at
      } else if (unit.id.endsWith('.interview')) {
        if (!text(payload.evidenceRef) || !(Date.parse(payload.scheduledAt) > Date.parse(at))) refuse('INTERVIEW_INVALID')
        row.interview = { scheduledAt: payload.scheduledAt, evidenceRef: payload.evidenceRef, status: 'requested' }
      } else if (unit.id.endsWith('.decision-appeal')) {
        if (!row.decision || !text(payload.evidenceRef)) refuse('APPEAL_INVALID')
        row.appeal = { status: 'requested', at, evidenceRef: payload.evidenceRef }
      }
    }
    return { tables: { applications: [...(tables.applications || []).filter(item => item.id !== row.id), row] }, result: { ok: true, applicationId: row.id, stage: stage(row) } }
  })]))
  return { ...store, actionHandlers, readHandlers: {
    'highered.admissions.application-status': ({ subject, actor }) => { const row = application(store.tables(), subject); return row ? view(row, actor) : { found: false, revision: 'absent', message: 'No application has been submitted.' } },
    'highered.admissions.requirements': () => ({ criteria, terms: (store.tables().terms || []).map(row => ({ id: row.id || row.term_code })), message: 'The office reviews application evidence. Submission does not certify eligibility or completeness.' }),
    'highered.admissions.queue': { roles: ['admissions-reader', 'admissions-director', 'institution-admin'], run: () => ({ rows: (store.tables().applications || []).slice(0, 50).map(row => ({ applicationId: row.id, term: row.term, stage: stage(row), revision: store.revision(row) })), total: (store.tables().applications || []).length }) },
  } }
}
