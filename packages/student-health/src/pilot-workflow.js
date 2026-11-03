import { createStudentHealthService } from './index.js'
import { createStudentHealthWorkUnitHandlers } from './handlers.js'
import { createHealthPilotDataset } from './pilot-data.js'
import { HEALTH_CONSENT_SCOPE, healthAccess } from './access.js'

/** An in-memory synthetic pilot. It stores no clinical text, tokens or browser records. */
export const createHealthPilotWorkflow = (dataset = createHealthPilotDataset()) => {
  const service = createStudentHealthService(dataset)
  const subject = dataset.tables.healthIntakes[0].studentId
  const handlers = createStudentHealthWorkUnitHandlers(service)
  let role = 'student'; let consent = false; let purpose = ''; let nextId = 0
  const requests = []
  const actor = () => ({ id:role === 'student' ? subject : 'demo-health-staff', roles:[role] })
  const context = () => ({ actor:actor(), subject, consentScopes:consent ? [HEALTH_CONSENT_SCOPE] : [], query:{ accessReason:purpose } })
  const canRead = () => !healthAccess(context())
  return {
    setRole(value) { if (!['student','health-staff'].includes(value)) return { ok:false }; role=value; purpose=''; return { ok:true } },
    setPurpose(value) { purpose=['student-request','record-review'].includes(value) ? value : ''; return { ok:true } },
    setConsent(value) { if (role !== 'student' || typeof value !== 'boolean') return { ok:false }; consent=value; return { ok:true } },
    request(suffix, payload={}) {
      if (!['appointment-request','secure-message','accommodation-note'].includes(suffix)) return { ok:false }
      const answer=handlers[`highered.student-health.${suffix}`]({ ...context(), payload })
      if (!answer.ok) return answer
      if (suffix === 'accommodation-note') {
        requests.push({ id:`demo-request-${++nextId}`, studentId:subject, kind:payload.kind, requestedBy:actor().id, status:'pending' })
        return { ok:true, message:'Synthetic request recorded for health staff review.' }
      }
      return answer
    },
    decide(id, decision, reason) {
      if (!canRead() || role !== 'health-staff' || !['approved','declined'].includes(decision) || !['requirements-reviewed','more-information-needed'].includes(reason)) return { ok:false }
      const request=requests.find((row) => row.id === id && row.studentId === subject && row.status === 'pending' && row.requestedBy !== actor().id)
      if (!request) return { ok:false }
      request.status=decision
      request.decisionReason=reason
      return { ok:true, message:'Synthetic decision recorded. No clinical note was created.' }
    },
    view() {
      const ctx=context(); const refused=healthAccess(ctx)
      return { role, consent, purpose, synthetic:true, ...(refused ? { blocked:refused, requests:[] } : {
        appointment:handlers['highered.student-health.appointment'](ctx),
        immunization:handlers['highered.student-health.immunization'](ctx),
        requests:requests.map(({ id,kind,status,decisionReason }) => ({ id,kind,status,decisionReason })),
      }) }
    },
  }
}
