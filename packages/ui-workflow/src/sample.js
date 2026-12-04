import { createFlowDesignerWorkspace } from '@highered/flow-designer'

/**
 * The demonstration workflow used when no platform API is configured: a late
 * course add. The registrar approval is a required gate, so no edit, change
 * request or activation may route around it.
 */
export const SAMPLE_ELEMENTS = Object.freeze([
  Object.freeze({ logical_id: 'check-prerequisites', name: 'Check prerequisites', kind: 'task', execution_type: 'task' }),
  Object.freeze({ logical_id: 'chair-approves', name: 'Department chair approves', kind: 'approval', execution_type: 'approval' }),
  Object.freeze({ logical_id: 'notify-advisor', name: 'Notify the advisor', kind: 'notify', execution_type: 'notify' }),
  Object.freeze({ logical_id: 'wait-documents', name: 'Wait for documents', kind: 'task', execution_type: 'task' }),
  Object.freeze({ logical_id: 'update-record', name: 'Update the student record', kind: 'action', execution_type: 'action' }),
])

export const sampleWorkflow = () => createFlowDesignerWorkspace({
  id: 'late-course-add',
  title: 'Late course add',
  nodes: [
    { id: 'request', label: 'Student asks to add a course late', kind: 'start', owner: 'Student' },
    { id: 'seats', label: 'Check seats', kind: 'task', owner: 'Registrar office' },
    { id: 'advisor', label: 'Advisor approves', kind: 'approval', owner: 'Advisor' },
    { id: 'registrar', label: 'Registrar approves', kind: 'approval', owner: 'Registrar' },
    { id: 'enroll', label: 'Add the course to the schedule', kind: 'action', owner: 'Registrar office' },
    { id: 'tell', label: 'Tell the student', kind: 'notify', owner: 'Registrar office' },
    { id: 'declined', label: 'Tell the student the advisor declined', kind: 'notify', owner: 'Advisor' },
    { id: 'registrar-declined', label: 'Tell the student the registrar declined', kind: 'notify', owner: 'Registrar office' },
    { id: 'done', label: 'Done', kind: 'end' },
  ],
  edges: [
    { id: 'e-request-seats', source: 'request', target: 'seats', label: 'then' },
    { id: 'e-seats-advisor', source: 'seats', target: 'advisor', label: 'then' },
    { id: 'e-advisor-registrar', source: 'advisor', target: 'registrar', label: 'approved' },
    { id: 'e-advisor-declined', source: 'advisor', target: 'declined', label: 'declined' },
    { id: 'e-registrar-enroll', source: 'registrar', target: 'enroll', label: 'approved' },
    { id: 'e-registrar-declined', source: 'registrar', target: 'registrar-declined', label: 'declined' },
    { id: 'e-enroll-tell', source: 'enroll', target: 'tell', label: 'then' },
    { id: 'e-tell-done', source: 'tell', target: 'done', label: 'then' },
  ],
  repositoryElements: SAMPLE_ELEMENTS,
  policies: [{ kind: 'approval-gate', nodeId: 'registrar' }],
}).workspace
