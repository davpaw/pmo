import { definePart } from '@highered/pilot-kernel'
import { createHealthPilotWorkflow } from '@highered/student-health'
export { renderHealthPilot } from './views.js'

/** Reusable synthetic workflow; each host receives isolated, consent-closed state. */
export const healthPart = definePart({
  id: 'health',
  state: () => ({}),
  service: () => ({ workflow: createHealthPilotWorkflow() }),
})
