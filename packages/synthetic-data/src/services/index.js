import { createContext, result } from './helpers.js'
import { academics, admissions, catalog, enrollment, programs, records, recruiting, registration, reports, scheduleOptimizer } from './academic-services.js'
import { aidEligibility, dorms, finances, foodPlans, parking, studentAid, studentCredential, studentHealth, support } from './student-services.js'
import { campusLife, compliance, operations, people, safety } from './campus-services.js'

const SERVICES = Object.freeze({
  admissions, recruiting, enrollment, registration, academics, people, programs, records, finances,
  'student-aid': studentAid, 'aid-eligibility': aidEligibility, support, 'student-health': studentHealth, dorms,
  'food-plans': foodPlans, 'student-id': studentCredential, parking, safety, operations, catalog,
  'schedule-optimizer': scheduleOptimizer, 'campus-life': campusLife, compliance, reports,
})

export const SERVICE_IDS = Object.freeze(Object.keys(SERVICES))

/**
 * One read-only service per GW MCP workspace, computed from the dataset.
 * `query` takes optional `studentId` or `applicationId`; without them the answer is an aggregate with no names.
 */
export const createServices = (dataset) => {
  const ctx = createContext(dataset)
  const query = (workspaceId, params = {}) => {
    const service = SERVICES[workspaceId]
    if (!service) return null
    if (params.studentId && !ctx.students.has(params.studentId)) {
      return result({ answer: `No synthetic student has the id ${params.studentId}.`, nextAction: 'Check the student id.', records: ['No matching record'], citations: ['synthetic dataset index'] })
    }
    return service(ctx, params)
  }
  return { ids: SERVICE_IDS, query, dataset }
}
