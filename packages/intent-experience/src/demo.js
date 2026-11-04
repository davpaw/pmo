import { MODULE_WORKSPACE_OPENED, createAuditLog, createEventBackbone, createEventLog, createMemoryStorage, getEventLog } from '@highered/demo-state'
import { buildDemoTwinSeed, connectTwin, createInstitutionTwin } from '@highered/institution-twin'
import { createProposalService } from '@highered/proposals'
import { createSimulator } from '@highered/simulation'
import {
  PROGRAM_CHANGE_POLICIES, createDemoAgentRuntime, createDemoServices, programChangeExecutor, sectionsOpenedExecutor,
} from '@highered/agent-runtime'
import { createChannelGateway } from './channels.js'
import { createIntentDesk } from './desk.js'
import { createScreensMetric } from './metrics.js'
import { APPROVER_ACTORS } from './personas.js'
import { createStepUp } from './step-up.js'

/**
 * A complete, seeded, in-memory experience for the demo and the tests: the
 * twin, agents, proposal service, simulator, desk, SMS/voice gateway, and
 * metric wired together. Nothing here talks to a server; pass a `storage`
 * (localStorage) to share proposals and the metric between surfaces on one
 * origin.
 */
export const DEMO_NOW = '2026-10-17T12:00:00.000Z'
export const PROPOSALS_KEY = 'highered-intent-proposals-v1'

export const DEMO_DIRECTORY = Object.freeze({
  '+15550100': APPROVER_ACTORS.advisor,
  '+15550101': APPROVER_ACTORS.registrar,
  '+15550102': APPROVER_ACTORS.financial_aid_reviewer,
  '+15550103': APPROVER_ACTORS['institution-admin'],
})

/** A clock the demo can move, so overdue and escalation can be shown without waiting. */
export const createDemoClock = (start = DEMO_NOW) => {
  let at = Date.parse(start)
  return { now: () => new Date(at).toISOString(), advance: (ms) => { at += ms } }
}

export const DEMO_SEEDS = Object.freeze([
  { utterance: 'Switch me to computer science and graduate by May 2029', subject: { id: 'student-full', roles: ['student'] } },
  { utterance: 'Switch me to computer science and graduate by May 2027', subject: { id: 'enrollee', roles: ['student'] } },
  { utterance: 'Which students are at risk of not graduating on time?', subject: { id: APPROVER_ACTORS.registrar.id, role: 'registrar', roles: ['registrar'] } },
])

export const createDemoExperience = async ({
  clock = createDemoClock(), storage = null, audit = createAuditLog({ storage: createMemoryStorage() }), seed = true, deliverCode = () => {},
  // where module workspaces record that they were opened; the shared event log by default
  moduleEvents = () => getEventLog({ type: MODULE_WORKSPACE_OPENED }),
  // what approving a proposal does, as a sentence; the host supplies it from the platform's effect table
  effectNotice = () => null,
} = {}) => {
  const { now } = clock
  const backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  const twin = connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone }).twin
  const proposals = createProposalService({ policies: PROGRAM_CHANGE_POLICIES, audit, now })
  const services = createDemoServices({ twin, now })
  const runtime = createDemoAgentRuntime({ twin, now, services })
  const simulator = createSimulator({ now })
  const simulationContext = { twin, services }
  const metrics = createScreensMetric({ storage, now, events: moduleEvents })
  const stepUp = createStepUp({ now, deliver: deliverCode, audit })

  const programExecutor = programChangeExecutor({ publish: (event) => backbone.publish(event), now })
  const sectionsExecutor = sectionsOpenedExecutor({ publish: (event) => backbone.publish(event), now })
  const executor = (context) => (context.proposal.steps.some((step) => step.workUnitId === 'highered.academics.academic-plan') ? programExecutor(context) : sectionsExecutor(context))

  let lastRaw = null
  const persist = () => {
    if (!storage) return
    try { lastRaw = JSON.stringify(proposals.snapshot()); storage.setItem(PROPOSALS_KEY, lastRaw) } catch { /* presentational */ }
  }
  /** Pull in proposals another surface saved. Cheap; call before rendering. */
  const sync = () => {
    if (!storage) return
    try {
      const raw = storage.getItem(PROPOSALS_KEY)
      if (raw && raw !== lastRaw) { proposals.restore(JSON.parse(raw)); lastRaw = raw }
    } catch { /* keep what we have */ }
  }

  const common = { runtime, proposals, simulator, simulationContext, stepUp, executor, now, effectNotice }
  const desk = createIntentDesk({ ...common, metrics, onChange: persist })

  let stored = null
  try { stored = storage?.getItem(PROPOSALS_KEY) } catch { stored = null }
  if (stored) sync()
  else if (seed) {
    // Seed without the metric: preparing demo data is not anyone completing a task.
    const seeding = createIntentDesk({ ...common, onChange: persist })
    for (const request of DEMO_SEEDS) await seeding.submit(request)
    persist()
  }

  const gateway = createChannelGateway({ desk, proposals, stepUp, directory: DEMO_DIRECTORY, effectNotice })
  return { clock, backbone, twin, audit, proposals, services, runtime, simulator, metrics, stepUp, desk, gateway, actors: APPROVER_ACTORS, directory: DEMO_DIRECTORY, sync, persist }
}
